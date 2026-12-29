import React, { useState } from 'react';
import { ArrowUpRight, Check, ShieldAlert, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { SecretPromptInput } from '../../components/ui/SecretPromptInput';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ApprovalRequest, RiskLevel } from '../../types/chat';

interface ApprovalQueueItemProps {
  sessionTitle: string;
  approval: ApprovalRequest;
  onApprove: (secret?: string) => void;
  onDecline: () => void;
  onOpenSession: () => void;
  compact?: boolean;
}

const RISK_META: Record<
  RiskLevel,
  { label: string; tone: 'amber' | 'rose' | 'emerald' }
> = {
  HIGH: { label: 'High risk', tone: 'rose' },
  MEDIUM: { label: 'Medium risk', tone: 'amber' },
  LOW: { label: 'Low risk', tone: 'emerald' },
};

export const ApprovalQueueItem: React.FC<ApprovalQueueItemProps> = ({
  sessionTitle,
  approval,
  onApprove,
  onDecline,
  onOpenSession,
  compact = false,
}) => {
  const { config, helpers } = useWorkspace();
  const [secret, setSecret] = useState('');
  const requiresSecret = Boolean(approval.requiresSecret);
  const approveDisabled = requiresSecret && !secret.trim();
  const risk = RISK_META[approval.risk] ?? RISK_META.MEDIUM;
  const helperMeta =
    helpers.find((helper) => helper.id === approval.helper) ??
    HELPER_MAP[approval.helper];
  const helperName =
    config.agentAppearance.perHelper[approval.helper]?.customName?.trim() ||
    helperMeta?.name ||
    approval.helper;

  return (
    <article
      className={`me2-notif-approval-card ${
        compact ? 'me2-notif-approval-card--compact' : ''
      }`}
      aria-label={`${approval.actionTitle} approval request`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 sm:flex-nowrap sm:gap-3">
        <div className="flex min-w-0 basis-full items-start gap-3 sm:flex-1 sm:basis-0">
          <span
            className={`me2-notif-approval-icon ${
              approval.risk === 'HIGH' ? 'me2-notif-approval-icon--rose' : ''
            }`}
            aria-hidden="true"
          >
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--notif-ink)]">
                {approval.actionTitle}
              </h3>
              <span className={`me2-notif-badge me2-notif-badge--${risk.tone}`}>
                {risk.label}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-[var(--notif-ink-secondary)]">
              <span className="me2-notif-attribution">
                <HelperAvatar helperId={approval.helper} size="xs" bare />
                {helperName}
              </span>
              <span className="flex min-w-0 basis-full items-center gap-1.5 sm:basis-auto">
                <span className="min-w-0 truncate">
                  From{' '}
                  <span className="font-semibold text-[var(--notif-ink)]">
                    {sessionTitle}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 tabular-nums text-[var(--notif-ink-muted)]">
                  {approval.createdAt}
                </span>
              </span>
            </div>
          </div>
        </div>

        <button type="button" className="me2-notif-link-btn ml-auto" onClick={onOpenSession}>
          View chat
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <p
        className={`text-sm leading-relaxed text-[var(--notif-ink-secondary)] ${
          compact ? 'mt-2 line-clamp-2 text-[13px]' : 'mt-3'
        }`}
      >
        {approval.summary}
      </p>

      {approval.details.length > 0 &&
        (compact ? (
          <details className="me2-notif-compact-details">
            <summary>Preview {approval.details.length} details</summary>
            <dl className="me2-notif-preview-grid">
              {approval.details.map((row) => (
                <div key={row.label} className="min-w-0">
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : (
          <dl className="me2-notif-preview-grid">
            {approval.details.map((row) => (
              <div key={row.label} className="min-w-0">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        ))}

      {requiresSecret && (
        <SecretPromptInput
          id={`queue-hitl-secret-${approval.id}`}
          label={approval.secretPrompt}
          value={secret}
          onChange={setSecret}
          className="me2-notif-secret"
        />
      )}

      <div
        className={`flex flex-wrap items-center gap-3 ${
          compact ? 'mt-3 justify-end' : 'mt-4 justify-between'
        }`}
      >
        {!compact && (
          <p className="text-xs text-[var(--notif-ink-muted)]">
            Runs only after you approve.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onDecline}
            className="me2-notif-btn me2-notif-btn-secondary"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Decline
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={approveDisabled}
            onClick={() => onApprove(requiresSecret ? secret : undefined)}
            className="me2-notif-btn me2-notif-btn-primary"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Approve &amp; Run
          </Button>
        </div>
      </div>
    </article>
  );
};
