package auth

import (
	"assistant/src/connectors/google_connector"
	"bufio"
	"context"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// GoogleLoginRequest defines parameters for the Google OAuth login flow.
type GoogleLoginRequest struct {
	Account     string `json:"account,omitempty"`
	Port        int    `json:"port,omitempty"`
	ForceVerify bool   `json:"force_verify,omitempty"`
	ScriptPath  string `json:"-"`
}

// resolveNotificationEmail maps a requested account email or alias to the
// concrete email address shown to the user during OAuth verification.
func (s *Service) resolveNotificationEmail(account string) string {
	clean := strings.TrimSpace(strings.ToLower(account))
	if clean == "" || clean == "auto" || clean == "default" || clean == "any" || clean == "none" {
		return ""
	}
	if strings.Contains(clean, "@") {
		return clean
	}
	for _, acct := range s.client.ListAuthenticatedAccounts() {
		if strings.EqualFold(acct.Alias, clean) || strings.EqualFold(acct.Email, clean) {
			return strings.ToLower(strings.TrimSpace(acct.Email))
		}
	}
	return ""
}

// Login verifies an existing Google token or runs the OAuth flow via the
// auth script, notifying the session handlers registered in auth_notifications.go.
func (s *Service) Login(ctx context.Context, sessionID string, args GoogleLoginRequest) (string, error) {
	account := strings.TrimSpace(strings.ToLower(args.Account))
	if account == "" {
		account = "auto"
	}

	port := args.Port
	if port <= 0 {
		port = 9915
	}

	// Check if the account already has a valid, verified token before re-verification.
	if !args.ForceVerify {

		if info, err := s.client.VerifyAccount(ctx, account); err == nil && info != nil {
			fmt.Fprintf(os.Stderr, "\n✅ Google Workspace account %q (%s) is already verified (token: %s). Skipping re-verification.\n\n",
				account, info.Email, info.TokenPath)

			output := fmt.Sprintf(
				"Google Workspace account %q (%s) is already verified and active!\n"+
					"Verified OAuth token found at: %s\n"+
					"Skipped OAuth re-verification because force_verify is false.\n\n"+
					"INSTRUCTIONS:\n"+
					"- You MUST now immediately proceed in this turn to execute the pending user workspace request using this verified account.\n"+
					"- If a workspace API call still fails (for example due to missing OAuth scopes) or the user explicitly wants to re-authenticate/switch accounts, call google_auth_login again with force_verify=true.",
				account, info.Email, info.TokenPath,
			)
			return output, nil
		}
	}

	// Locate python binary (.venv/bin/python3 preferred)
	pythonBin := ".venv/bin/python3"
	if _, err := os.Stat(pythonBin); err != nil {
		if path, err := exec.LookPath("python3"); err == nil {
			pythonBin = path
		} else {
			pythonBin = "python"
		}
	}

	scriptPath := args.ScriptPath
	if scriptPath == "" {
		scriptPath = "scripts/auth_google.py"
	}
	if _, err := os.Stat(scriptPath); err != nil {
		return "", fmt.Errorf("auth script not found at %s", scriptPath)
	}

	// Spawn python script detached in its own process group.
	// Pass --force-verify because Go has either already failed pre-verification or force_verify=true was requested.
	cmd := exec.Command(pythonBin, scriptPath,
		"--account", account,
		"--config-dir", s.client.ConfigDir(),
		"--port", fmt.Sprintf("%d", port),
		"--force-verify",
	)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}

	stdoutPipe, err := cmd.StdoutPipe()
	if err != nil {
		return "", fmt.Errorf("failed to attach stdout pipe: %v", err)
	}
	cmd.Stderr = os.Stderr

	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("failed to launch auth process: %v", err)
	}

	// Read stdout line-by-line until the authorization link is captured (max 10s deadline)
	authURLChan := make(chan string, 1)
	errChan := make(chan error, 1)
	scanDone := make(chan struct{})

	go func() {
		defer close(scanDone)
		scanner := bufio.NewScanner(stdoutPipe)
		captured := false
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if (strings.HasPrefix(line, "https://accounts.google.com/") || strings.Contains(line, "accounts.google.com/o/oauth2")) && !captured {
				captured = true
				authURLChan <- line
			}
		}
		if err := scanner.Err(); err != nil && !captured {
			errChan <- err
		}
	}()

	var authURL string
	select {
	case url := <-authURLChan:
		authURL = url
	case err := <-errChan:
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		return "", fmt.Errorf("failed to retrieve authorization link: %v", err)
	case <-time.After(10 * time.Second):
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		return "", fmt.Errorf("timed out waiting for authorization link from auth_google.py")
	case <-ctx.Done():
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		return "", fmt.Errorf("authentication process cancelled before link generation")
	}

	// Print prominent terminal banner so the user can immediately click/open the auth link
	actualPort := port
	if u, err := url.Parse(authURL); err == nil {
		if redirectURI := u.Query().Get("redirect_uri"); redirectURI != "" {
			if ru, err := url.Parse(redirectURI); err == nil && ru.Port() != "" {
				if p, err := strconv.Atoi(ru.Port()); err == nil && p > 0 {
					actualPort = p
				}
			}
		}
	}

	tokenDest := filepath.Join(s.client.ConfigDir(), fmt.Sprintf("token_%s.json", account))
	fmt.Fprintf(os.Stderr, "\n"+
		"================================================================================\n"+
		"🔐 GOOGLE WORKSPACE AUTHENTICATION REQUIRED\n"+
		"Account: %s\n"+
		"Target Token: %s\n\n"+
		"👉 AUTHORIZATION LINK (open in browser):\n%s\n\n"+
		"Local callback server listening on port %d...\n"+
		"Waiting for authorization to complete in your browser (up to 3 minutes)...\n"+
		"================================================================================\n\n",
		account, tokenDest, authURL, actualPort)

	// Dispatch notification to active chat session (e.g. Telegram) with the direct link and button
	googleconnector.NotifyAuthRequired(ctx, sessionID, googleconnector.AuthNotification{
		Account:       account,
		ResolvedEmail: s.resolveNotificationEmail(account),
		AuthURL:       authURL,
		Port:          actualPort,
		TokenDest:     tokenDest,
	})

	// Wait for the OAuth local redirect receiver to complete and persist tokens
	waitCh := make(chan error, 1)
	go func() {
		waitCh <- cmd.Wait()
	}()

	select {
	case err := <-waitCh:
		<-scanDone
		if err != nil {
			googleconnector.NotifyAuthFailed(ctx, sessionID, account, err)
			return "", fmt.Errorf("authentication process failed or was interrupted: %v", err)
		}

		googleconnector.NotifyAuthSuccess(ctx, sessionID, account)
		fmt.Fprintf(os.Stderr, "\n✅ Google Workspace account %q authenticated successfully! Resuming task...\n\n", account)

		output := fmt.Sprintf(
			"Successfully authenticated Google Workspace account %q!\n"+
				"OAuth token has been saved and verified at: %s\n\n"+
				"CRITICAL INSTRUCTION: You MUST now immediately proceed in this turn to execute the pending user workspace request (such as gmail_check_unread, gmail_list, or calendar) using this authenticated account. Do not ask the user to repeat their prompt.",
			account, tokenDest,
		)

		return output, nil

	case <-time.After(180 * time.Second):
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		timeoutErr := fmt.Errorf("authentication timed out waiting for approval in browser (180s deadline exceeded)")
		googleconnector.NotifyAuthFailed(ctx, sessionID, account, timeoutErr)
		return "", timeoutErr

	case <-ctx.Done():
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
		cancelErr := fmt.Errorf("authentication cancelled: turn context cancelled")
		googleconnector.NotifyAuthFailed(ctx, sessionID, account, cancelErr)
		return "", cancelErr
	}
}
