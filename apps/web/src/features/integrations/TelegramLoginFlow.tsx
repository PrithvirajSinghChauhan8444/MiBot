import React, { useState } from 'react';
import { toUserErrorMessage } from '../../api/errors';
import {
  saveTelegramSessionString,
  startTelegramLogin,
  verifyTelegramLogin,
  type TelegramSetupStatus,
} from '../../api/integrations';

interface TelegramLoginFlowProps {
  onSuccess: (status: TelegramSetupStatus) => void;
}

const PHONE_PATTERN = /^\+?[0-9][0-9 ()\-]{5,24}$/;

export const TelegramLoginFlow: React.FC<TelegramLoginFlowProps> = ({ onSuccess }) => {
  const [phone, setPhone] = useState('');
  const [loginId, setLoginId] = useState<string | null>(null);
  const [loginHint, setLoginHint] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [showManualSession, setShowManualSession] = useState(false);
  const [sessionInput, setSessionInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resetLogin = () => {
    setLoginId(null);
    setLoginHint('');
    setCode('');
    setPassword('');
    setNeedsPassword(false);
    setNotice(null);
  };

  const handleStartLogin = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPhone = phone.trim();
    if (!PHONE_PATTERN.test(cleanPhone)) {
      setError('Enter a phone number with country code, e.g. +91 98765 43210.');
      return;
    }
    setBusy('login');
    setError(null);
    setNotice(null);
    startTelegramLogin(cleanPhone)
      .then((res) => {
        setLoginId(res.login_id);
        setLoginHint(res.hint);
        setCode('');
        setPassword('');
        setNeedsPassword(false);
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Telegram could not send the login code')))
      .finally(() => setBusy(null));
  };

  const handleVerifyLogin = (event: React.FormEvent) => {
    event.preventDefault();
    if (!loginId) return;
    if (!needsPassword && !code.trim()) {
      setError('Enter the login code Telegram sent you.');
      return;
    }
    if (needsPassword && !password.trim()) {
      setError('Enter your Telegram two-factor password.');
      return;
    }
    setBusy('verify');
    setError(null);
    setNotice(null);
    verifyTelegramLogin(loginId, needsPassword ? '' : code.trim(), password)
      .then((res) => {
        if (res.needs_password) {
          setNeedsPassword(true);
          if (res.login_id) setLoginId(res.login_id);
          setNotice(res.message || 'Enter your Telegram two-factor password.');
          return;
        }
        resetLogin();
        if (res.status) onSuccess(res.status);
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Telegram login failed')))
      .finally(() => setBusy(null));
  };

  const handleSaveSession = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanSession = sessionInput.trim();
    if (!cleanSession) {
      setError('Paste a Telegram session string first.');
      return;
    }
    setBusy('session');
    setError(null);
    setNotice(null);
    saveTelegramSessionString(cleanSession)
      .then((next) => {
        setSessionInput('');
        setShowManualSession(false);
        resetLogin();
        onSuccess(next);
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Failed to save session string')))
      .finally(() => setBusy(null));
  };

  return (
    <div className="me2-telegram-login-flow">
      {!loginId ? (
        <form className="me2-telegram-form" onSubmit={handleStartLogin}>
          <div>
            <label htmlFor="telegram-login-phone" className="me2-tools-label">
              Phone number
            </label>
            <input
              id="telegram-login-phone"
              className="me2-tools-input"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>
          <div className="me2-telegram-actions">
            <span className="me2-connection-card__hint">
              Telegram sends a one-time code to your app.
            </span>
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              disabled={busy !== null || !phone.trim()}
            >
              {busy === 'login' ? 'Sending code…' : 'Send login code'}
            </button>
          </div>
        </form>
      ) : (
        <form className="me2-telegram-form" onSubmit={handleVerifyLogin}>
          <p className="me2-telegram-hint">{loginHint}</p>
          {!needsPassword ? (
            <div>
              <label htmlFor="telegram-login-code" className="me2-tools-label">
                Login code
              </label>
              <input
                id="telegram-login-code"
                className="me2-tools-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="12345"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="telegram-login-2fa" className="me2-tools-label">
                Two-factor password
              </label>
              <input
                id="telegram-login-2fa"
                className="me2-tools-input"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Telegram cloud password"
              />
            </div>
          )}
          <div className="me2-telegram-actions">
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={() => {
                resetLogin();
                setError(null);
              }}
              disabled={busy !== null}
            >
              Start over
            </button>
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              disabled={busy !== null}
            >
              {busy === 'verify'
                ? 'Verifying…'
                : needsPassword
                  ? 'Verify password'
                  : 'Verify code'}
            </button>
          </div>
        </form>
      )}

      {!loginId && (
        <div className="me2-telegram-manual-session">
          <button
            type="button"
            className="me2-telegram-link"
            onClick={() => setShowManualSession((value) => !value)}
            disabled={busy !== null}
          >
            {showManualSession
              ? 'Hide existing session option'
              : 'Use an existing session string instead'}
          </button>
          {showManualSession && (
            <form className="me2-telegram-form" onSubmit={handleSaveSession}>
              <div>
                <label htmlFor="telegram-login-session" className="me2-tools-label">
                  Session string
                </label>
                <input
                  id="telegram-login-session"
                  className="me2-tools-input"
                  type="password"
                  autoComplete="off"
                  value={sessionInput}
                  onChange={(e) => setSessionInput(e.target.value)}
                  placeholder="Paste TELEGRAM_SESSION_STRING"
                />
              </div>
              <div className="me2-telegram-actions">
                <span className="me2-connection-card__hint">
                  Skips phone login and enables the server.
                </span>
                <button
                  type="submit"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  disabled={busy !== null || !sessionInput.trim()}
                >
                  {busy === 'session' ? 'Saving…' : 'Save session'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {error && (
        <p className="me2-telegram-feedback me2-telegram-feedback--error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="me2-telegram-feedback me2-telegram-feedback--ok" role="status">
          {notice}
        </p>
      )}
    </div>
  );
};
