import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Send, X } from 'lucide-react';
import { toUserErrorMessage } from '../../api/errors';
import {
  getTelegramSetupStatus,
  saveTelegramCredentials,
  toggleMcpServer,
  updateTelegramPermissions,
  type TelegramInstallJob,
  type TelegramSetupStatus,
} from '../../api/integrations';
import { Switch } from '../../components/ui/Switch';
import { TelegramAppFormGuide } from './TelegramAppFormGuide';
import { TelegramAutoSetupWizard } from './TelegramAutoSetupWizard';
import { TelegramInstallProgress } from './TelegramInstallProgress';
import { TelegramLoginFlow } from './TelegramLoginFlow';
import { useTelegramInstallJob } from './useTelegramInstallJob';

interface TelegramSetupDialogProps {
  open: boolean;
  onClose: () => void;
  onConnected: () => void | Promise<void>;
}

type SetupMode = 'choose' | 'auto' | 'manual';

export const TelegramSetupDialog: React.FC<TelegramSetupDialogProps> = ({
  open,
  onClose,
  onConnected,
}) => {
  const [mode, setMode] = useState<SetupMode>('choose');
  const [status, setStatus] = useState<TelegramSetupStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualNotice, setManualNotice] = useState<string | null>(null);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);
  const [manualChecking, setManualChecking] = useState(false);
  const [manualBusy, setManualBusy] = useState<string | null>(null);
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [showLoginFlow, setShowLoginFlow] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [allowSend, setAllowSend] = useState(false);
  const [allowMarkRead, setAllowMarkRead] = useState(false);
  const [permissionsSaving, setPermissionsSaving] = useState(false);
  const [permissionsNotice, setPermissionsNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode('choose');
    setStatus(null);
    setError(null);
    setManualNotice(null);
    setManualSuccess(null);
    setManualBusy(null);
    setApiId('');
    setApiHash('');
    setShowLoginFlow(false);
    setCopiedKey(null);
    setAllowSend(false);
    setAllowMarkRead(false);
    setPermissionsSaving(false);
    setPermissionsNotice(null);
    setLoading(true);
    let cancelled = false;
    getTelegramSetupStatus()
      .then((next) => {
        if (cancelled) return;
        setStatus(next);
        setAllowSend(next.can_send);
        setAllowMarkRead(next.can_mark_read);
      })
      .catch((err) => {
        if (!cancelled) setError(toUserErrorMessage(err, 'Failed to load Telegram Personal status'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  const manualInstall = useTelegramInstallJob(async (job: TelegramInstallJob) => {
    if (job.error) return;
    if (job.phase === 'cancelled') {
      setManualNotice('Installation cancelled.');
      return;
    }
    try {
      const next = await getTelegramSetupStatus();
      setStatus(next);
      setManualSuccess('Clone and uv sync completed.');
    } catch (err) {
      setError(toUserErrorMessage(err, 'Failed to refresh setup status'));
    }
  });

  if (!open) return null;

  const repoPath = status?.repo_path || '<workspace>/integrations/telegram-mcp';
  const repoParent = repoPath.replace(/\/[^/]+$/, '') || '<workspace>/integrations';
  const configured = Boolean(
    status?.installed &&
      status?.synced &&
      status?.credentials_configured &&
      status?.session_configured
  );

  const copyText = (key: string, text: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
      })
      .catch(() => setError('Could not copy to clipboard. Select and copy the text manually.'));
  };

  const handleManualSaveCredentials = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanId = apiId.trim();
    const cleanHash = apiHash.trim();
    if (!/^\d{1,12}$/.test(cleanId)) {
      setError('API ID must be the numeric ID from my.telegram.org/apps.');
      return;
    }
    if (!/^[0-9a-fA-F]{16,64}$/.test(cleanHash)) {
      setError('API Hash must be the hexadecimal hash from my.telegram.org/apps.');
      return;
    }
    setManualBusy('credentials');
    setError(null);
    setManualNotice(null);
    setManualSuccess(null);
    saveTelegramCredentials(cleanId, cleanHash)
      .then((next) => {
        setStatus(next);
        setApiId('');
        setApiHash('');
        setManualSuccess('API credentials saved to config/.env.');
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Failed to save API credentials')))
      .finally(() => setManualBusy(null));
  };

  const handleSavePermissions = () => {
    setPermissionsSaving(true);
    setError(null);
    setPermissionsNotice(null);
    updateTelegramPermissions(allowSend, allowMarkRead)
      .then(async (next) => {
        setStatus(next);
        setAllowSend(next.can_send);
        setAllowMarkRead(next.can_mark_read);
        setPermissionsNotice('Permissions saved. Telegram Personal tools reloaded.');
        await onConnected();
      })
      .catch((err) =>
        setError(toUserErrorMessage(err, 'Failed to save Telegram permissions'))
      )
      .finally(() => setPermissionsSaving(false));
  };

  const permissionsDirty = Boolean(
    status && (allowSend !== status.can_send || allowMarkRead !== status.can_mark_read)
  );

  const handleManualLoginSuccess = (next: TelegramSetupStatus) => {
    setStatus(next);
    setShowLoginFlow(false);
    void onConnected();
    onClose();
  };

  const handleManualCheck = () => {
    setManualChecking(true);
    setError(null);
    setManualNotice(null);
    setManualSuccess(null);
    getTelegramSetupStatus()
      .then(async (latest) => {
        setStatus(latest);
        const readyToEnable = Boolean(
          latest.installed &&
            latest.synced &&
            latest.credentials_configured &&
            latest.session_configured
        );
        if (!readyToEnable) {
          setManualNotice('Some steps are still missing. Complete them and try again.');
          return;
        }
        if (!latest.mcp_enabled) {
          await toggleMcpServer('telegram', true);
        }
        await onConnected();
        onClose();
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Connection check failed')))
      .finally(() => setManualChecking(false));
  };

  const cloneCommand = [
    `mkdir -p "${repoParent}"`,
    `git clone --depth 1 https://github.com/chigwell/telegram-mcp.git "${repoPath}"`,
    `cd "${repoPath}" && uv sync`,
  ].join('\n');
  const envSnippet = [
    `TELEGRAM_MCP_DIR=${repoPath}`,
    'TELEGRAM_API_ID=<api id from my.telegram.org/apps>',
    'TELEGRAM_API_HASH=<api hash from my.telegram.org/apps>',
    'TELEGRAM_SESSION_STRING=<generated session string>',
    'TELEGRAM_EXPOSED_TOOLS=read-only+save_draft',
  ].join('\n');
  const sessionCommand = [
    `cd "${repoPath}"`,
    'uv run telegram-mcp-generate-session',
  ].join('\n');

  return (
    <div
      className="me2-telegram-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="me2-telegram-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="telegram-setup-dialog-title"
      >
        <div className="me2-telegram-dialog__head">
          <div>
            <h2 id="telegram-setup-dialog-title" className="me2-telegram-dialog__title">
              Connect Telegram Personal Account
            </h2>
            <p className="me2-telegram-dialog__subtitle">
              Chatty needs a one-time setup before the Telegram plugin can be enabled.
            </p>
          </div>
          <button
            type="button"
            className="me2-telegram-dialog__close"
            aria-label="Close Telegram setup"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && !status ? (
          <p className="me2-telegram-hint">Checking current setup…</p>
        ) : mode === 'choose' ? (
          <div className="me2-telegram-choose">
            <div className="me2-telegram-status-row">
              <span className="me2-telegram-checks">
                <span className="me2-telegram-check" data-ok={Boolean(status?.installed && status?.synced)}>
                  {status?.installed && status?.synced ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  Server
                </span>
                <span className="me2-telegram-check" data-ok={Boolean(status?.credentials_configured)}>
                  {status?.credentials_configured ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  API credentials
                </span>
                <span className="me2-telegram-check" data-ok={Boolean(status?.session_configured)}>
                  {status?.session_configured ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  Session
                </span>
              </span>
            </div>

            {status && (
              <div className="me2-telegram-permissions">
                <div className="me2-telegram-permissions__head">
                  <div className="min-w-0">
                    <h3 className="me2-telegram-title">Permissions</h3>
                    <p className="me2-telegram-desc">
                      Reading and saving drafts are always enabled. Turn on extra Telegram write
                      tools only if you want Chatty to send messages or clear unread state.
                    </p>
                  </div>
                  <span className="me2-tools-tag me2-tools-tag--iris">Configurable</span>
                </div>
                <div className="me2-telegram-toggle-row">
                  <div className="min-w-0">
                    <div className="me2-telegram-toggle-row__label">Allow sending messages</div>
                    <p className="me2-telegram-desc">
                      Enables <code>telegram__send_message</code> and{' '}
                      <code>telegram__reply_to_message</code>. Sending still requires user
                      approval under the current safety mode.
                    </p>
                  </div>
                  <Switch
                    checked={allowSend}
                    onChange={setAllowSend}
                    disabled={permissionsSaving}
                    label="Allow sending Telegram messages"
                  />
                </div>
                <div className="me2-telegram-toggle-row">
                  <div className="min-w-0">
                    <div className="me2-telegram-toggle-row__label">
                      Allow marking chats as read
                    </div>
                    <p className="me2-telegram-desc">
                      Enables <code>telegram__mark_as_read</code> and{' '}
                      <code>telegram__mark_messages_read</code>. The agent will still only mark
                      chats read when you explicitly ask.
                    </p>
                  </div>
                  <Switch
                    checked={allowMarkRead}
                    onChange={setAllowMarkRead}
                    disabled={permissionsSaving}
                    label="Allow marking Telegram chats read"
                  />
                </div>
                <div className="me2-telegram-actions">
                  <span className="me2-connection-card__hint">
                    Saving reloads the Telegram Personal tools immediately.
                  </span>
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                    onClick={handleSavePermissions}
                    disabled={permissionsSaving || !permissionsDirty}
                  >
                    {permissionsSaving ? 'Saving…' : 'Save permissions'}
                  </button>
                </div>
                {permissionsNotice && (
                  <p className="me2-telegram-feedback me2-telegram-feedback--ok" role="status">
                    {permissionsNotice}
                  </p>
                )}
              </div>
            )}

            <div className="me2-telegram-choice-grid">
              <button
                type="button"
                className="me2-telegram-choice"
                onClick={() => setMode('auto')}
                disabled={!status}
              >
                <span className="me2-telegram-choice__icon" aria-hidden="true">
                  <Send className="h-4 w-4" />
                </span>
                <span className="me2-telegram-choice__title">
                  Automated setup <span className="me2-tools-tag me2-tools-tag--iris">Recommended</span>
                </span>
                <span className="me2-telegram-choice__desc">
                  Me2 clones the server into your workspace, installs dependencies, saves your API
                  credentials, and walks you through Telegram phone login.
                </span>
              </button>
              <button
                type="button"
                className="me2-telegram-choice"
                onClick={() => setMode('manual')}
                disabled={!status}
              >
                <span className="me2-telegram-choice__icon" aria-hidden="true">
                  <KeyRound className="h-4 w-4" />
                </span>
                <span className="me2-telegram-choice__title">Manual setup</span>
                <span className="me2-telegram-choice__desc">
                  I&apos;ll run the commands myself. Show me where to clone the repo, which env
                  values to add, and how to generate a session.
                </span>
              </button>
            </div>

            {configured && (
              <p className="me2-telegram-feedback me2-telegram-feedback--ok" role="status">
                Everything is already configured. Click the Telegram plugin switch again to enable
                it, or use manual setup to check and enable it now.
              </p>
            )}
          </div>
        ) : mode === 'auto' && status ? (
          <TelegramAutoSetupWizard
            initialStatus={status}
            onStatusChange={setStatus}
            onConnected={onConnected}
            onFinish={onClose}
            onBack={() => setMode('choose')}
          />
        ) : mode === 'manual' ? (
          <div className="me2-telegram-manual">
            <div className="me2-telegram-checks">
              <span className="me2-telegram-check" data-ok={Boolean(status?.installed && status?.synced)}>
                {status?.installed && status?.synced ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                Server synced
              </span>
              <span className="me2-telegram-check" data-ok={Boolean(status?.credentials_configured)}>
                {status?.credentials_configured ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                API credentials
              </span>
              <span className="me2-telegram-check" data-ok={Boolean(status?.session_configured)}>
                {status?.session_configured ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                Session
              </span>
            </div>

            <div className="me2-telegram-manual-step">
              <div className="me2-telegram-manual-step__head">
                <h3 className="me2-telegram-title">1. Clone &amp; sync in your workspace</h3>
                <button
                  type="button"
                  className="me2-telegram-link"
                  onClick={() => copyText('clone', cloneCommand)}
                >
                  <Copy className="h-3 w-3" /> {copiedKey === 'clone' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="me2-telegram-code">{cloneCommand}</pre>
              <div className="me2-telegram-actions">
                <span className="me2-connection-card__hint">
                  Or run these commands for you in the workspace.
                </span>
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                  onClick={() => {
                    setError(null);
                    setManualNotice(null);
                    setManualSuccess(null);
                    void manualInstall.start();
                  }}
                  disabled={manualInstall.busy || manualBusy !== null}
                >
                  {manualInstall.busy
                    ? 'Running…'
                    : status?.installed && status?.synced
                      ? 'Re-run clone & sync'
                      : 'Run clone & sync'}
                </button>
              </div>
              <TelegramInstallProgress
                job={manualInstall.job}
                onCancel={() => void manualInstall.cancel()}
              />
            </div>

            <form className="me2-telegram-manual-step" onSubmit={handleManualSaveCredentials}>
              <div className="me2-telegram-manual-step__head">
                <h3 className="me2-telegram-title">2. Add credentials to config/.env</h3>
                <button
                  type="button"
                  className="me2-telegram-link"
                  onClick={() => copyText('env', envSnippet)}
                >
                  <Copy className="h-3 w-3" /> {copiedKey === 'env' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="me2-telegram-desc">
                Get the API ID and hash from{' '}
                <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer">
                  my.telegram.org/apps
                </a>
                , then enter them below or add the values to <code>config/.env</code> yourself.
              </p>
              <TelegramAppFormGuide
                disabled={manualBusy !== null || manualInstall.busy}
                onSaved={(next) => {
                  setStatus(next);
                  setManualSuccess('API credentials saved automatically.');
                }}
              />
              <div className="me2-telegram-fields">
                <div>
                  <label htmlFor="telegram-manual-api-id" className="me2-tools-label">
                    API ID
                  </label>
                  <input
                    id="telegram-manual-api-id"
                    className="me2-tools-input"
                    inputMode="numeric"
                    autoComplete="off"
                    value={apiId}
                    onChange={(e) => setApiId(e.target.value)}
                    placeholder={
                      status?.credentials_configured ? 'Saved — enter to replace' : '1234567'
                    }
                  />
                </div>
                <div>
                  <label htmlFor="telegram-manual-api-hash" className="me2-tools-label">
                    API Hash
                  </label>
                  <input
                    id="telegram-manual-api-hash"
                    className="me2-tools-input"
                    type="password"
                    autoComplete="off"
                    value={apiHash}
                    onChange={(e) => setApiHash(e.target.value)}
                    placeholder={
                      status?.credentials_configured ? 'Saved — enter to replace' : '32-character hex hash'
                    }
                  />
                </div>
              </div>
              <div className="me2-telegram-actions">
                <span className="me2-connection-card__hint">
                  Click to save both values to <code>config/.env</code>.
                </span>
                <button
                  type="submit"
                  className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                  disabled={manualBusy !== null || !apiId.trim() || !apiHash.trim()}
                >
                  {manualBusy === 'credentials' ? 'Saving…' : 'Save credentials'}
                </button>
              </div>
              <pre className="me2-telegram-code">{envSnippet}</pre>
            </form>

            <div className="me2-telegram-manual-step">
              <div className="me2-telegram-manual-step__head">
                <h3 className="me2-telegram-title">3. Generate a session string</h3>
                <button
                  type="button"
                  className="me2-telegram-link"
                  onClick={() => copyText('session', sessionCommand)}
                >
                  <Copy className="h-3 w-3" /> {copiedKey === 'session' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="me2-telegram-code">{sessionCommand}</pre>
              <p className="me2-telegram-desc">
                Follow the prompts, then paste the printed value into <code>config/.env</code> as{' '}
                <code>TELEGRAM_SESSION_STRING</code>. You can also run the login flow with clicks
                instead.
              </p>
              {!showLoginFlow ? (
                <div className="me2-telegram-actions">
                  <span className="me2-connection-card__hint">
                    {status?.installed && status?.synced && status?.credentials_configured
                      ? 'Opens phone login and saves the session automatically.'
                      : 'Complete steps 1 and 2 first.'}
                  </span>
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                    onClick={() => setShowLoginFlow(true)}
                    disabled={
                      manualBusy !== null ||
                      !status?.installed ||
                      !status?.synced ||
                      !status?.credentials_configured
                    }
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Run login flow
                  </button>
                </div>
              ) : (
                <>
                  <div className="me2-telegram-actions">
                    <span className="me2-connection-card__hint">
                      Phone login or paste an existing session string.
                    </span>
                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                      onClick={() => setShowLoginFlow(false)}
                      disabled={manualBusy !== null}
                    >
                      Hide
                    </button>
                  </div>
                  <TelegramLoginFlow onSuccess={handleManualLoginSuccess} />
                </>
              )}
            </div>

            <div className="me2-telegram-actions">
              <button
                type="button"
                className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                onClick={() => setMode('choose')}
                disabled={manualChecking}
              >
                Back
              </button>
              <button
                type="button"
                className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                onClick={handleManualCheck}
                disabled={manualChecking}
              >
                {manualChecking ? 'Checking…' : 'Check connection & enable'}
              </button>
            </div>
          </div>
        ) : null}

        {(error || manualInstall.error) && (
          <p className="me2-telegram-feedback me2-telegram-feedback--error" role="alert">
            {error || manualInstall.error}
          </p>
        )}
        {manualNotice && (
          <p className="me2-telegram-feedback me2-telegram-feedback--error" role="status">
            {manualNotice}
          </p>
        )}
        {manualSuccess && (
          <p className="me2-telegram-feedback me2-telegram-feedback--ok" role="status">
            {manualSuccess}
          </p>
        )}
      </div>
    </div>
  );
};
