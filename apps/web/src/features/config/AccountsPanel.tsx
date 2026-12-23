import React, { useMemo, useState } from 'react';
import { Calendar, FolderOpen, KeyRound, Mail, RefreshCw, Send } from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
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
    <div className="space-y-5">
      <ProfileEmailsCard
        emails={profileData.emails}
        liveEmails={liveEmailSet}
        onChange={(nextEmails) => saveProfileData({ ...profileData, emails: nextEmails })}
      />

      <Card className="bg-[#181818]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F5F5F5]">
              Live Backend Connections
            </h3>
            <p className="mt-1 text-xs text-[#C4C4C4]">
              {USE_MOCKS
                ? 'Accounts and local folders Me2 can check when helping with your day (preview state).'
                : 'Detected from your local OAuth tokens, Gmail watcher, Telegram env, and workspace directory.'}
            </p>
          </div>
          {!USE_MOCKS && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefreshStatus}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh status
            </Button>
          )}
        </div>

        {pendingGoogleAuth && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#5A4620] bg-[#302810] px-3 py-2.5 text-xs text-[#F0B860]">
            <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold">
                Google verification pending · {formatAuthAccountLabel(pendingGoogleAuth)}
              </div>
              <p className="mt-0.5 text-[#D8C69D]">
                Open the sign-in card in chat to approve access for this account.
              </p>
            </div>
          </div>
        )}

        <div className="mt-4 divide-y divide-[#222222]">
          {config.connectedAccounts.map((acc) => {
            const pendingMatch = pendingGoogleAuth
              ? matchesPendingGoogleAuth(acc, pendingGoogleAuth)
              : false;
            const Icon = PROVIDER_ICON[acc.provider] ?? Mail;
            const badgeTone =
              acc.status === 'connected'
                ? 'emerald'
                : acc.status === 'setup_needed'
                  ? 'amber'
                  : 'neutral';
            const badgeLabel =
              acc.status === 'connected'
                ? 'Connected'
                : acc.status === 'setup_needed'
                  ? 'Setup needed'
                  : 'Paused';
            return (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#222222] text-[#F5F5F5]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#F5F5F5]">
                        {acc.label}
                      </span>
                      <Badge tone={badgeTone}>{badgeLabel}</Badge>
                      {pendingMatch && <Badge tone="amber">Verify pending</Badge>}
                    </div>
                    <div className="truncate text-xs text-[#A2A2A2]">
                      {acc.identifier} · {acc.lastSync}
                    </div>
                  </div>
                </div>

                {USE_MOCKS && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggleAccountStatus(acc.id)}
                  >
                    {acc.status === 'connected' ? 'Pause' : 'Enable'}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
