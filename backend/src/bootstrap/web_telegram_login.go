package bootstrap

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"assistant/src/adapters/web"
)

const (
	telegramLoginTTL     = 10 * time.Minute
	telegramLoginTimeout = 2 * time.Minute
)

type telegramLoginState struct {
	ID            string
	Phone         string
	PhoneCodeHash string
	Session       string
	NeedsPassword bool
	ExpiresAt     time.Time
}

func (s *webConfigService) StartTelegramLogin(ctx context.Context, phone string) (*web.TelegramLoginStartResponse, error) {
	phone = strings.TrimSpace(phone)
	if !telegramPhonePattern.MatchString(phone) {
		return nil, fmt.Errorf("%w: enter a phone number with country code, e.g. +91 98765 43210", web.ErrInvalidConfigValue)
	}
	repoDir := s.telegramMCPDir()
	if !telegramFileExists(filepath.Join(repoDir, "main.py")) || !telegramDirExists(filepath.Join(repoDir, ".venv")) {
		return nil, fmt.Errorf("%w: install and sync the Telegram MCP server first", web.ErrInvalidConfigValue)
	}
	envVals := s.effectiveTelegramEnv()
	if envVals["TELEGRAM_API_ID"] == "" || envVals["TELEGRAM_API_HASH"] == "" {
		return nil, fmt.Errorf("%w: save Telegram API credentials first", web.ErrInvalidConfigValue)
	}

	result, err := s.runTelegramDriver(ctx, map[string]any{"action": "send-code", "phone": phone})
	if err != nil {
		return nil, err
	}
	if ok, _ := result["ok"].(bool); !ok {
		return nil, fmt.Errorf("%w: %s", web.ErrTelegramLoginFailed, telegramDriverError(result))
	}
	phoneCodeHash, _ := result["phone_code_hash"].(string)
	session, _ := result["session"].(string)
	if phoneCodeHash == "" || session == "" {
		return nil, fmt.Errorf("%w: Telegram did not return a login handle", web.ErrTelegramLoginFailed)
	}

	loginID, err := randomLoginID()
	if err != nil {
		return nil, err
	}
	state := &telegramLoginState{
		ID:            loginID,
		Phone:         phone,
		PhoneCodeHash: phoneCodeHash,
		Session:       session,
		ExpiresAt:     time.Now().Add(telegramLoginTTL),
	}
	s.storeTelegramLogin(state)
	hint, _ := result["hint"].(string)
	if hint == "" {
		hint = "Telegram sent the login code to your Telegram app."
	}
	return &web.TelegramLoginStartResponse{LoginID: loginID, Hint: hint}, nil
}

func (s *webConfigService) VerifyTelegramLogin(ctx context.Context, loginID, code, password string) (*web.TelegramLoginVerifyResponse, error) {
	loginID = strings.TrimSpace(loginID)
	if loginID == "" {
		return nil, fmt.Errorf("%w: login_id is required", web.ErrInvalidConfigValue)
	}
	s.telegramLoginMu.Lock()
	defer s.telegramLoginMu.Unlock()
	state, ok := s.telegramLogins[loginID]
	if !ok || state == nil || time.Now().After(state.ExpiresAt) {
		delete(s.telegramLogins, loginID)
		return nil, fmt.Errorf("%w: request a new login code", web.ErrTelegramLoginExpired)
	}

	var result map[string]any
	if state.NeedsPassword {
		if strings.TrimSpace(password) == "" {
			return &web.TelegramLoginVerifyResponse{
				NeedsPassword: true,
				LoginID:       loginID,
				Message:       "Enter your Telegram two-factor password.",
			}, nil
		}
		var err error
		result, err = s.runTelegramDriver(ctx, map[string]any{
			"action":   "sign-in-password",
			"session":  state.Session,
			"password": password,
		})
		if err != nil {
			return nil, err
		}
		if needsPassword, _ := result["needs_password"].(bool); needsPassword {
			return &web.TelegramLoginVerifyResponse{
				NeedsPassword: true,
				LoginID:       loginID,
				Message:       "Password not accepted. Try again.",
			}, nil
		}
		if ok, _ := result["ok"].(bool); !ok {
			return nil, fmt.Errorf("%w: %s", web.ErrTelegramLoginFailed, telegramDriverError(result))
		}
	} else {
		code = strings.TrimSpace(code)
		if code == "" {
			return nil, fmt.Errorf("%w: login code is required", web.ErrInvalidConfigValue)
		}
		var err error
		result, err = s.runTelegramDriver(ctx, map[string]any{
			"action":          "sign-in",
			"session":         state.Session,
			"phone":           state.Phone,
			"phone_code_hash": state.PhoneCodeHash,
			"code":            code,
		})
		if err != nil {
			return nil, err
		}
		if needsPassword, _ := result["needs_password"].(bool); needsPassword {
			if session, _ := result["session"].(string); session != "" {
				state.Session = session
			}
			state.NeedsPassword = true
			if strings.TrimSpace(password) == "" {
				return &web.TelegramLoginVerifyResponse{
					NeedsPassword: true,
					LoginID:       loginID,
					Message:       "Enter your Telegram two-factor password.",
				}, nil
			}
			passwordResult, err := s.runTelegramDriver(ctx, map[string]any{
				"action":   "sign-in-password",
				"session":  state.Session,
				"password": password,
			})
			if err != nil {
				return nil, err
			}
			if resultNeedsPassword, _ := passwordResult["needs_password"].(bool); resultNeedsPassword {
				return &web.TelegramLoginVerifyResponse{
					NeedsPassword: true,
					LoginID:       loginID,
					Message:       "Password not accepted. Try again.",
				}, nil
			}
			result = passwordResult
		}
		if ok, _ := result["ok"].(bool); !ok {
			if errorCode, _ := result["error"].(string); errorCode == "code_invalid" {
				return nil, fmt.Errorf("%w: Telegram rejected that login code", web.ErrTelegramLoginFailed)
			}
			return nil, fmt.Errorf("%w: %s", web.ErrTelegramLoginFailed, telegramDriverError(result))
		}
	}
	sessionString, _ := result["session_string"].(string)
	if err := validateTelegramSessionString(sessionString); err != nil {
		return nil, fmt.Errorf("%w: Telegram returned an invalid session string", web.ErrTelegramLoginFailed)
	}
	delete(s.telegramLogins, loginID)
	status, err := s.completeTelegramSession(ctx, sessionString)
	if err != nil {
		return nil, err
	}
	return &web.TelegramLoginVerifyResponse{Status: status}, nil
}

func (s *webConfigService) storeTelegramLogin(state *telegramLoginState) {
	s.telegramLoginMu.Lock()
	defer s.telegramLoginMu.Unlock()
	if s.telegramLogins == nil {
		s.telegramLogins = map[string]*telegramLoginState{}
	}
	now := time.Now()
	for id, entry := range s.telegramLogins {
		if entry == nil || now.After(entry.ExpiresAt) {
			delete(s.telegramLogins, id)
		}
	}
	s.telegramLogins[state.ID] = state
}

func (s *webConfigService) runTelegramDriver(ctx context.Context, payload map[string]any) (map[string]any, error) {
	repoDir := s.telegramMCPDir()
	if !telegramFileExists(filepath.Join(repoDir, "main.py")) || !telegramDirExists(filepath.Join(repoDir, ".venv")) {
		return nil, fmt.Errorf("%w: install and sync the Telegram MCP server first", web.ErrInvalidConfigValue)
	}
	envVals := s.effectiveTelegramEnv()
	apiID := envVals["TELEGRAM_API_ID"]
	apiHash := envVals["TELEGRAM_API_HASH"]
	if apiID == "" || apiHash == "" {
		return nil, fmt.Errorf("%w: save Telegram API credentials first", web.ErrInvalidConfigValue)
	}
	driverPath := filepath.Join(filepath.Dir(repoDir), ".telegram_login_driver.py")
	if err := os.MkdirAll(filepath.Dir(driverPath), 0755); err != nil {
		return nil, fmt.Errorf("failed to prepare telegram login workspace: %w", err)
	}
	if err := os.WriteFile(driverPath, []byte(telegramLoginDriverScript), 0600); err != nil {
		return nil, fmt.Errorf("failed to write telegram login driver: %w", err)
	}
	input, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	env := withEnvOverrides(os.Environ(), map[string]string{
		"TELEGRAM_API_ID":   apiID,
		"TELEGRAM_API_HASH": apiHash,
	})
	uvPath, err := s.findTelegramBinary("uv")
	if err != nil {
		return nil, fmt.Errorf("%w: uv was not found", web.ErrInvalidConfigValue)
	}
	stdout, stderr, runErr := s.runTelegramCommand(ctx, telegramCommandRequest{
		Name:    uvPath,
		Args:    []string{"--directory", repoDir, "run", "python", driverPath},
		Dir:     repoDir,
		Env:     env,
		Stdin:   string(input),
		Timeout: telegramLoginTimeout,
	})
	var result map[string]any
	if parseErr := json.Unmarshal([]byte(strings.TrimSpace(stdout)), &result); parseErr != nil {
		if runErr != nil {
			return nil, fmt.Errorf("%w: %v: %s", web.ErrTelegramLoginFailed, runErr, tailTelegramOutput(stdout, stderr, 500))
		}
		return nil, fmt.Errorf("%w: invalid response from Telegram login driver: %s", web.ErrTelegramLoginFailed, tailTelegramOutput(stdout, stderr, 500))
	}
	if ok, _ := result["ok"].(bool); !ok && runErr != nil {
		return nil, fmt.Errorf("%w: %s", web.ErrTelegramLoginFailed, telegramDriverError(result))
	}
	return result, nil
}

func telegramDriverError(result map[string]any) string {
	if errMsg, _ := result["error"].(string); errMsg != "" {
		return errMsg
	}
	if msg, _ := result["message"].(string); msg != "" {
		return msg
	}
	return "Telegram did not complete the login request"
}

func randomLoginID() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("failed to generate login id: %w", err)
	}
	return hex.EncodeToString(buf), nil
}

func withEnvOverrides(base []string, overrides map[string]string) []string {
	if len(overrides) == 0 {
		return append([]string(nil), base...)
	}
	out := make([]string, 0, len(base)+len(overrides))
	for _, item := range base {
		key, _, found := strings.Cut(item, "=")
		if found {
			if _, overridden := overrides[key]; overridden {
				continue
			}
		}
		out = append(out, item)
	}
	for key, value := range overrides {
		out = append(out, key+"="+value)
	}
	return out
}

const telegramLoginDriverScript = `import asyncio
import json
import os
import sys

from telethon import TelegramClient, errors
from telethon.sessions import StringSession

_CODE_HINTS = {
    "SentCodeTypeApp": "inside the Telegram app",
    "SentCodeTypeSms": "by SMS",
    "SentCodeTypeCall": "by phone call",
    "SentCodeTypeFlashCall": "by flash call",
    "SentCodeTypeMissedCall": "by missed call",
    "SentCodeTypeEmailCode": "by email",
    "SentCodeTypeFragmentSms": "by SMS (Fragment)",
}


def emit(payload):
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def load_payload():
    raw = sys.stdin.read()
    return json.loads(raw) if raw.strip() else {}


def credentials():
    return int(os.environ["TELEGRAM_API_ID"]), os.environ["TELEGRAM_API_HASH"]


def emit_session(client, me=None):
    payload = {"ok": True, "session_string": StringSession.save(client.session)}
    if me is not None:
        payload["user_id"] = me.id
        payload["username"] = me.username or ""
    emit(payload)


async def send_code(payload):
    api_id, api_hash = credentials()
    client = TelegramClient(StringSession(), api_id, api_hash)
    await client.connect()
    try:
        sent = await client.send_code_request(payload.get("phone", "").strip())
        hint = _CODE_HINTS.get(type(getattr(sent, "type", None)).__name__, "in your Telegram app")
        emit({
            "ok": True,
            "phone_code_hash": sent.phone_code_hash,
            "session": StringSession.save(client.session),
            "hint": "Telegram sent the login code " + hint + ".",
        })
    except errors.FloodWaitError as exc:
        emit({"ok": False, "error": "flood_wait:" + str(exc.seconds)})
    except errors.PhoneNumberInvalidError:
        emit({"ok": False, "error": "phone_invalid"})
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
    finally:
        await client.disconnect()


async def sign_in(payload):
    api_id, api_hash = credentials()
    client = TelegramClient(StringSession(payload.get("session", "")), api_id, api_hash)
    await client.connect()
    try:
        try:
            await client.sign_in(
                phone=payload.get("phone", ""),
                code=payload.get("code", ""),
                phone_code_hash=payload.get("phone_code_hash", ""),
            )
        except errors.SessionPasswordNeededError:
            emit({"ok": False, "needs_password": True, "session": StringSession.save(client.session)})
            return
        except errors.PhoneCodeInvalidError:
            emit({"ok": False, "error": "code_invalid"})
            return
        except errors.PhoneCodeExpiredError:
            emit({"ok": False, "error": "code_expired"})
            return
        except errors.FloodWaitError as exc:
            emit({"ok": False, "error": "flood_wait:" + str(exc.seconds)})
            return
        me = await client.get_me()
        if me is None:
            emit({"ok": False, "error": "not_authorized"})
            return
        emit_session(client, me)
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
    finally:
        await client.disconnect()


async def sign_in_password(payload):
    api_id, api_hash = credentials()
    client = TelegramClient(StringSession(payload.get("session", "")), api_id, api_hash)
    await client.connect()
    try:
        try:
            await client.sign_in(password=payload.get("password", ""))
        except errors.PasswordHashInvalidError:
            emit({"ok": False, "needs_password": True, "error": "password_invalid"})
            return
        except errors.SessionPasswordNeededError:
            emit({"ok": False, "needs_password": True, "error": "password_required"})
            return
        except errors.FloodWaitError as exc:
            emit({"ok": False, "error": "flood_wait:" + str(exc.seconds)})
            return
        me = await client.get_me()
        if me is None:
            emit({"ok": False, "error": "not_authorized"})
            return
        emit_session(client, me)
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
    finally:
        await client.disconnect()


async def main():
    payload = load_payload()
    action = payload.get("action")
    if action == "send-code":
        await send_code(payload)
    elif action == "sign-in":
        await sign_in(payload)
    elif action == "sign-in-password":
        await sign_in_password(payload)
    else:
        emit({"ok": False, "error": "unknown_action:" + str(action)})


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
`
