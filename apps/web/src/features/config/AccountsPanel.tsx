import React, { useMemo, useState } from 'react';
import {
  Calendar,
  FolderOpen,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
} from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { formatAuthAccountLabel, isAutoGoogleAccount } from '../../lib/auth';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { AuthRequirement } from '../../types/chat';
import type { ConnectedAccount } from '../../types/config';
import { ProfileEmailsCard } from './ProfileEmailsCard';
import { useProfileVault } from './useProfileVault';

const PROVIDER_ICON: Record<
  ConnectedAccount['provider'],
  React.ComponentType<{ className?: string }>
> = {
  Gmail: Mail,
  'Google Calendar': Calendar,
  'Google Classroom': Calendar,
  Telegram: Send,
  'Local Workspace': FolderOpen,
};

function isGoogleProvider(provider: ConnectedAccount['provider']): boolean {
  return (
    provider === 'Gmail' ||
    provider === 'Google Calendar' ||
    provider === 'Google Classroom'
  );
}

function matchesPendingGoogleAuth(
  account: ConnectedAccount,
  pending: AuthRequirement
): boolean {
  if (!isGoogleProvider(account.provider)) return false;
  const resolved = (pending.resolvedEmail ?? '').trim().toLowerCase();
  const requested = (pending.account ?? '').trim().toLowerCase();
  if (!resolved && isAutoGoogleAccount(requested)) return true;
  const identifier = account.identifier.trim().toLowerCase();
  return (
    identifier === resolved ||
    identifier === requested ||
    account.label.trim().toLowerCase() === requested
  );
}

export const AccountsPanel: React.FC = () => {
  const { config, updateConfig, refreshConfig, sessions } = useWorkspace();
  const { profileData, saveProfileData } = useProfileVault();
  const [refreshing, setRefreshing] = useState(false);

  const pendingGoogleAuth = sessions
    .flatMap((session) => session.messages)
    .map((message) => message.auth)
    .find((auth): auth is AuthRequirement => auth?.status === 'pending');

  const liveEmailSet = useMemo(() => {
    const set = new Set<string>();
    for (const acc of config.connectedAccounts) {
      if (acc.status === 'connected' && acc.identifier.includes('@')) {
        set.add(acc.identifier.trim().toLowerCase());
      }
    }
    return set;
  }, [config.connectedAccounts]);

  const connectedCount = config.connectedAccounts.filter(
    (acc) => acc.status === 'connected'
  ).length;

  const handleRefreshStatus = async () => {
    if (USE_MOCKS) return;
    setRefreshing(true);
    try {
      await refreshConfig();
    } finally {
      setRefreshing(false);
    }
  };

  const toggleAccountStatus = (id: string) => {
    if (!USE_MOCKS) return;
    updateConfig({
      connectedAccounts: config.connectedAccounts.map((acc) =>
        acc.id === id
          ? {
              ...acc,
              status: acc.status === 'connected' ? 'paused' : 'connected',
              lastSync: acc.status === 'connected' ? 'Paused' : 'Ready (mock)',
            }
          : acc
      ),
    });
  };

  return (
    <div className="me2-config-accounts-grid">
      <ProfileEmailsCard
        emails={profileData.emails}
        liveEmails={liveEmailSet}
        onChange={(nextEmails) =>
          saveProfileData({ ...profileData, emails: nextEmails })
        }
      />

      <section className="me2-tools-panel me2-config-connections">
        <div className="me2-config-panel-head">
          <div>
            <div className="me2-config-title-row">
              <h2 className="me2-config-panel-title">
                Live backend connections
              </h2>
              <span className="me2-tools-tag me2-tools-tag--neutral tabular-nums">
                {connectedCount} connected
              </span>
            </div>
            <p className="me2-config-panel-desc">
              {USE_MOCKS
                ? 'Accounts and folders Me2 can check (preview state).'
                : 'Detected from OAuth tokens, watcher, Telegram bot gateway, and workspace.'}
            </p>
          </div>
          {!USE_MOCKS && (
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
              onClick={handleRefreshStatus}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh status
            </button>
          )}
        </div>

        {pendingGoogleAuth && (
          <div className="me2-config-banner">
            <KeyRound
              className="me2-config-banner__icon"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="me2-config-banner__title">
                Google verification pending ·{' '}
                {formatAuthAccountLabel(pendingGoogleAuth)}
              </div>
              <p>
                Open the sign-in card in chat to approve access for this
                account.
              </p>
            </div>
          </div>
        )}

        <div className="me2-config-list me2-scroll">
          {config.connectedAccounts.map((acc) => {
            const pendingMatch = pendingGoogleAuth
              ? matchesPendingGoogleAuth(acc, pendingGoogleAuth)
              : false;
            const Icon = PROVIDER_ICON[acc.provider] ?? Mail;
            const badgeClass =
              acc.status === 'connected'
                ? 'me2-tools-tag--emerald'
                : acc.status === 'setup_needed'
                  ? 'me2-tools-tag--amber'
                  : 'me2-tools-tag--neutral';
            const badgeLabel =
              acc.status === 'connected'
                ? 'Connected'
                : acc.status === 'setup_needed'
                  ? 'Setup needed'
                  : 'Paused';
            return (
              <div
                key={acc.id}
                className="me2-config-item me2-config-account-row"
              >
                <div className="me2-config-row__lead">
                  <span
                    className="me2-config-icon-tile"
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="me2-config-row__title-row">
                      <span className="me2-config-row__title">
                        {acc.label}
                      </span>
                      <span className={`me2-tools-tag ${badgeClass}`}>
                        {badgeLabel}
                      </span>
                      {pendingMatch && (
                        <span className="me2-tools-tag me2-tools-tag--amber">
                          Verify pending
                        </span>
                      )}
                    </div>
                    <div className="me2-config-row__meta">
                      {acc.identifier} · {acc.lastSync}
                    </div>
                  </div>
                </div>

                {USE_MOCKS && (
                  <button
                    type="button"
                    className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                    onClick={() => toggleAccountStatus(acc.id)}
                  >
                    {acc.status === 'connected' ? 'Pause' : 'Enable'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
