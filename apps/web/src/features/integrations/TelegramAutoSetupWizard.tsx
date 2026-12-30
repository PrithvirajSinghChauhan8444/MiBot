import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, KeyRound, X } from 'lucide-react';
import { toUserErrorMessage } from '../../api/errors';
import {
  getTelegramSetupStatus,
  saveTelegramCredentials,
  toggleMcpServer,
  type TelegramInstallJob,
  type TelegramSetupStatus,
} from '../../api/integrations';
import { TelegramAppFormGuide } from './TelegramAppFormGuide';
import { TelegramInstallProgress } from './TelegramInstallProgress';
import { TelegramLoginFlow } from './TelegramLoginFlow';
import { useTelegramInstallJob } from './useTelegramInstallJob';

interface TelegramAutoSetupWizardProps {
  initialStatus: TelegramSetupStatus;
  onStatusChange: (status: TelegramSetupStatus) => void;
  onConnected: () => void | Promise<void>;
  onFinish: () => void;
  onBack: () => void;
}

type AutoStage = 'install' | 'credentials' | 'login' | 'done';

const STAGE_LABELS: Array<{ id: Exclude<AutoStage, 'done'>; label: string }> = [
  { id: 'install', label: 'Server' },
  { id: 'credentials', label: 'Credentials' },
  { id: 'login', label: 'Sign in' },
];

function stageForStatus(status: TelegramSetupStatus): AutoStage {
  if (!status.installed || !status.synced) return 'install';
  if (!status.credentials_configured) return 'credentials';
  if (!status.session_configured) return 'login';
  return 'done';
}

export const TelegramAutoSetupWizard: React.FC<TelegramAutoSetupWizardProps> = ({
  initialStatus,
  onStatusChange,
  onConnected,
  onFinish,
  onBack,
}) => {
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const attemptedInstall = useRef(false);
  const enablingServer = useRef(false);
  const finishedNotified = useRef(false);

  const stage = stageForStatus(status);

  const applyStatus = useCallback(
    (next: TelegramSetupStatus) => {
      setStatus(next);
      onStatusChange(next);
    },
    [onStatusChange]
  );

  const handleInstallFinished = useCallback(
    async (job: TelegramInstallJob) => {
      if (job.error) return;
      if (job.phase === 'cancelled') {
        setNotice('Installation cancelled.');
        return;
      }
      try {
        const next = await getTelegramSetupStatus();
        applyStatus(next);
        setNotice('Server cloned and synced inside your workspace.');
      } catch (err) {
        setError(toUserErrorMessage(err, 'Failed to refresh setup status'));
      }
    },
    [applyStatus]
  );

  const {
    job: installJob,
    busy: installBusy,
    error: installError,
    start: startInstall,
    cancel: cancelInstall,
  } = useTelegramInstallJob(handleInstallFinished);

  const handleStartInstall = useCallback(() => {
    setError(null);
    setNotice(null);
    void startInstall();
  }, [startInstall]);

  useEffect(() => {
    if (stage !== 'install' || attemptedInstall.current) return;
    attemptedInstall.current = true;
    handleStartInstall();
  }, [stage, handleStartInstall]);

  useEffect(() => {
    if (stage !== 'done' || status.mcp_enabled || enablingServer.current) return;
    enablingServer.current = true;
    toggleMcpServer('telegram', true)
      .then(() => getTelegramSetupStatus())
      .then((next) => applyStatus(next))
      .catch((err) => setError(toUserErrorMessage(err, 'Failed to enable Telegram Personal')))
      .finally(() => {
        enablingServer.current = false;
      });
  }, [stage, status.mcp_enabled, applyStatus]);

  useEffect(() => {
    if (stage !== 'done' || !status.mcp_enabled || finishedNotified.current) return;
    finishedNotified.current = true;
    void onConnected();
  }, [stage, status.mcp_enabled, onConnected]);

  const handleSaveCredentials = (event: React.FormEvent) => {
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
    setBusy('credentials');
    setError(null);
    setNotice(null);
    saveTelegramCredentials(cleanId, cleanHash)
      .then((next) => {
        applyStatus(next);
        setApiId('');
        setApiHash('');
        setNotice('API credentials saved locally.');
      })
      .catch((err) => setError(toUserErrorMessage(err, 'Failed to save API credentials')))
      .finally(() => setBusy(null));
  };

  const doneReady = Boolean(status.ready);

  return (
    <div className="me2-telegram-auto">
      <div className="me2-telegram-stages" aria-label="Automated setup progress">
        {STAGE_LABELS.map((item) => {
          const done =
            item.id === 'install'
              ? status.installed && status.synced
              : item.id === 'credentials'
                ? status.credentials_configured
                : status.session_configured;
          const active = stage === item.id;
          return (
            <span
              key={item.id}
              className="me2-telegram-stage"
              data-state={active ? 'active' : done ? 'done' : 'todo'}
            >
              <span className="me2-telegram-stage__dot" aria-hidden="true">
                {done ? <Check className="h-3 w-3" /> : item.label[0]}
              </span>
              {item.label}
            </span>
          );
        })}
      </div>

      {stage === 'install' && (
        <div className="me2-telegram-pane">
          <h3 className="me2-telegram-title">Cloning &amp; syncing telegram-mcp</h3>
          <p className="me2-telegram-desc">
            Installing into <code>{status.repo_path}</code> inside your workspace, then running{' '}
            <code>uv sync</code>.
          </p>
          <div className="me2-telegram-status-row">
            <span className="me2-telegram-checks">
              <span className="me2-telegram-check" data-ok={status.git_available}>
                {status.git_available ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                git
              </span>
              <span className="me2-telegram-check" data-ok={status.uv_available}>
                {status.uv_available ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                uv
              </span>
            </span>
            {installBusy && !installJob && (
              <span className="me2-connection-card__hint">Starting installation…</span>
            )}
          </div>
          <TelegramInstallProgress job={installJob} onCancel={() => void cancelInstall()} />
          <div className="me2-telegram-actions">
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={onBack}
              disabled={installBusy || busy !== null}
            >
              Back
            </button>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              onClick={handleStartInstall}
              disabled={installBusy || busy !== null}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {installBusy ? 'Installing…' : 'Retry install'}
            </button>
          </div>
        </div>
      )}

      {stage === 'credentials' && (
        <form className="me2-telegram-pane" onSubmit={handleSaveCredentials}>
          <div className="me2-telegram-done-line">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Server synced in workspace
          </div>
          <h3 className="me2-telegram-title">Enter API credentials</h3>
          <p className="me2-telegram-desc">
            Create an app at{' '}
            <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer">
              my.telegram.org/apps
            </a>{' '}
            and paste its API ID and API Hash. They are stored only in <code>config/.env</code>.
          </p>
          <TelegramAppFormGuide
            disabled={busy !== null}
            onSaved={(next) => {
              applyStatus(next);
              setNotice('API credentials saved automatically.');
            }}
          />
          <div className="me2-telegram-fields">
            <div>
              <label htmlFor="telegram-auto-api-id" className="me2-tools-label">
                API ID
              </label>
              <input
                id="telegram-auto-api-id"
                className="me2-tools-input"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={apiId}
                onChange={(e) => setApiId(e.target.value)}
                placeholder="1234567"
              />
            </div>
            <div>
              <label htmlFor="telegram-auto-api-hash" className="me2-tools-label">
                API Hash
              </label>
              <input
                id="telegram-auto-api-hash"
                className="me2-tools-input"
                type="password"
                autoComplete="off"
                value={apiHash}
                onChange={(e) => setApiHash(e.target.value)}
                placeholder="32-character hex hash"
              />
            </div>
          </div>
          <div className="me2-telegram-actions">
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={onBack}
              disabled={busy !== null}
            >
              Back
            </button>
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              disabled={busy !== null || !apiId.trim() || !apiHash.trim()}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {busy === 'credentials' ? 'Saving…' : 'Save & continue'}
            </button>
          </div>
        </form>
      )}

      {stage === 'login' && (
        <div className="me2-telegram-pane">
          <div className="me2-telegram-done-line">
            <Check className="h-3.5 w-3.5" aria-hidden="true" /> Server synced · API credentials
            saved
          </div>
          <h3 className="me2-telegram-title">Sign in to Telegram</h3>
          <p className="me2-telegram-desc">
            Verify your phone with a Telegram login code. The session stays local in{' '}
            <code>config/.env</code> and the MCP server is enabled automatically.
          </p>
          <TelegramLoginFlow
            onSuccess={(next) => {
              applyStatus(next);
              setNotice('Telegram signed in — MCP server enabled.');
            }}
          />
          <div className="me2-telegram-actions">
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
              onClick={onBack}
              disabled={busy !== null}
            >
              Back
            </button>
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="me2-telegram-pane me2-telegram-done">
          <div className="me2-telegram-done__head">
            <span className="me2-telegram-done__icon" aria-hidden="true">
              <Check className="h-4 w-4" />
            </span>
            <div>
              <h3 className="me2-telegram-title">
                {doneReady ? 'Telegram Personal is connected' : 'Connection saved — finalizing'}
              </h3>
              <p className="me2-telegram-desc">
                {doneReady
                  ? 'Chatty can now read your Telegram chats and save reply drafts. Sending and deleting stay disabled.'
                  : 'The session is saved. MCP tools are starting up.'}
              </p>
            </div>
          </div>
          <div className="me2-telegram-checks me2-telegram-checks--column">
            <span className="me2-telegram-check" data-ok={status.installed && status.synced}>
              <Check className="h-3 w-3" /> Server synced in workspace
            </span>
            <span className="me2-telegram-check" data-ok={status.credentials_configured}>
              <Check className="h-3 w-3" /> API credentials saved locally
            </span>
            <span className="me2-telegram-check" data-ok={status.session_configured}>
              <Check className="h-3 w-3" /> Telegram session signed in
            </span>
            <span className="me2-telegram-check" data-ok={status.mcp_tools_registered}>
              {status.mcp_tools_registered ? (
                <Check className="h-3 w-3" />
              ) : (
                <X className="h-3 w-3" />
              )}{' '}
              MCP tools loaded (read-only + save draft)
            </span>
          </div>
          <div className="me2-telegram-actions">
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              onClick={onFinish}
              disabled={busy !== null}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {(error || installError) && (
        <p className="me2-telegram-feedback me2-telegram-feedback--error" role="alert">
          {error || installError}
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
