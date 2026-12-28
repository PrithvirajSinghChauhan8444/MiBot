import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { SecretPromptInput } from '../../components/ui/SecretPromptInput';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ApprovalRequest } from '../../types/chat';

interface ApprovalCardProps {
  approval: ApprovalRequest;
  onApprove: (secret?: string) => void;
  onDecline: () => void;
}

export const ApprovalCard: React.FC<ApprovalCardProps> = ({
  approval,
  onApprove,
  onDecline,
}) => {
  const { helpers } = useWorkspace();
  const helper =
    helpers.find((h) => h.id === approval.helper) ??
    HELPER_MAP[approval.helper] ??
    HELPER_MAP.auto;
  const isPending = approval.status === 'pending';
  const [secret, setSecret] = useState('');
  const requiresSecret = Boolean(approval.requiresSecret);
  const approveDisabled = requiresSecret && !secret.trim();

  return (
    <div
      className={`mt-3 rounded-2xl border p-4 transition-all duration-200 ${
        isPending
          ? 'border-amber-border bg-amber-soft'
          : approval.status === 'approved'
          ? 'border-emerald-border bg-emerald-soft'
          : 'border-line bg-surface-card'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MascotCharacter variant="hex" color="#D98218" className="h-6 w-6 shrink-0" motionEnabled={isPending} isActive={isPending} />
          <span className="text-sm font-semibold text-ink">
 {approval.actionTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <HelperAvatar
            helperId={approval.helper}
            size="xs"
            showLabel
            motion={isPending ? 'alert' : 'static'}
          />
 {isPending ? (
            <Badge tone={approval.risk === 'HIGH' ? 'rose' : 'amber'}>
 {approval.risk === 'HIGH' ? 'Needs OK · High Impact' : 'Needs 1-Click OK'}
            </Badge>
          ) : approval.status === 'approved' ? (
            <Badge tone="emerald">Approved</Badge>
          ) : (
            <Badge tone="neutral">Cancelled</Badge>
          )}
        </div>
      </div>

      <p className="mt-2 text-[16px] leading-relaxed text-ink-secondary">
 {approval.summary}
      </p>

      <dl className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs sm:grid-cols-2">
 {approval.details.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-[14px] font-medium text-ink-muted">{row.label}</dt>
            <dd className="truncate font-medium text-ink" title={row.value}>
 {row.value}
            </dd>
          </div>
        ))}
      </dl>

 {isPending && requiresSecret && (
        <SecretPromptInput
          id={`hitl-secret-${approval.id}`}
          label={approval.secretPrompt}
          value={secret}
          onChange={setSecret}
        />
      )}

 {isPending && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[15px] text-ink-muted">
            Safe check via {helper.name} · Nothing runs without your click
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onDecline}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Decline
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={approveDisabled}
              onClick={() => onApprove(requiresSecret ? secret : undefined)}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Approve & Run
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
