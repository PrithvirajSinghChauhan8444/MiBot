import React from 'react';
import { Calendar, FileText, Folder, Globe, Mail, RotateCcw } from 'lucide-react';
import { MarkdownContent } from '../../components/markdown/MarkdownContent';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import {
  getMessageApprovals,
  type ChatMessage,
  type MessageAttachment,
} from '../../types/chat';
import { ApprovalCard } from './ApprovalCard';
import { AuthRequiredCard } from './AuthRequiredCard';
import { PlanStepList } from './PlanStepList';

interface MessageBubbleProps {
  message: ChatMessage;
  onApprove: (approvalId: string, secret?: string) => void;
  onDecline: (approvalId: string) => void;
  onFollowUp: (prompt: string) => void;
  showRetry?: boolean;
  retryLabel?: string;
  onRetry?: () => void;
}

const ATTACHMENT_ICONS: Record<
  MessageAttachment['kind'],
  React.ComponentType<{ className?: string }>
> = {
  email_draft: Mail,
  document: FileText,
  calendar: Calendar,
  web_snapshot: Globe,
  folder: Folder,
};

const ATTACHMENT_TONES: Record<MessageAttachment['kind'], string> = {
  email_draft: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
  document: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
  calendar: 'bg-[var(--route-accent-soft)] text-ink',
  web_snapshot: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
  folder: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onApprove,
  onDecline,
  onFollowUp,
  showRetry = false,
  retryLabel = 'Retry',
  onRetry,
}) => {
  if (message.role === 'user') {
    return (
      <div className="me2-animate-message flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-tr-md bg-[var(--route-accent)] px-4 py-3 text-sm leading-relaxed text-white shadow-[0_2px_10px_rgba(20,23,31,0.16)] sm:max-w-[70%]">
          <p className="whitespace-pre-line">{message.content}</p>
 {message.attachments && message.attachments.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
 {message.attachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-xs text-white/95"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
 {att.name}
                </span>
              ))}
            </div>
          )}
          <div className="mt-1.5 text-right text-[14px] text-white/60">
 {message.timestamp}
          </div>
        </div>
      </div>
    );
  }

  const approvals = getMessageApprovals(message);

  return (
    <div className="me2-animate-message flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <Me2Emblem variant="mark" className="h-7 w-7" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">Me2</span>
 {message.helper && message.helper !== 'auto' && (
            <HelperAvatar helperId={message.helper} size="xs" showLabel />
          )}
          <span className="text-xs text-ink-muted">{message.timestamp}</span>
        </div>

 {message.statusNote && (
          <div className="mt-1.5 text-xs font-medium text-ink-secondary">
 {message.statusNote}
          </div>
        )}

 {message.thoughts && (
          <details className="mt-2 max-w-[68ch] rounded-xl border border-line bg-surface-card px-3 py-2 text-xs text-ink-secondary">
            <summary className="cursor-pointer select-none font-medium text-ink-secondary">
              Reasoning
            </summary>
            <div className="mt-1.5 whitespace-pre-line leading-relaxed">
 {message.thoughts}
            </div>
          </details>
        )}

        <div className="mt-1.5 max-w-[68ch] text-[16px] leading-relaxed text-ink">
          <MarkdownContent content={message.content} />
        </div>

 {message.planSteps && message.planSteps.length > 0 && (
          <PlanStepList steps={message.planSteps} />
        )}

 {approvals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            onApprove={(secret) => onApprove(approval.id, secret)}
            onDecline={() => onDecline(approval.id)}
          />
        ))}

 {message.auth && <AuthRequiredCard auth={message.auth} />}

 {message.attachments && message.attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
 {message.attachments.map((att) => {
              const Icon = ATTACHMENT_ICONS[att.kind] ?? FileText;
              const tone = ATTACHMENT_TONES[att.kind] ?? 'bg-violet-soft text-[var(--route-accent-ink)]';
              return (
                <div
                  key={att.id}
                  className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-[0_1px_3px_rgba(var(--route-accent-rgb),0.05)]"
                >
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${tone}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-ink">{att.name}</div>
                    <div className="text-[14px] text-ink-muted">{att.meta}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

 {message.followUpSuggestions && message.followUpSuggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
 {message.followUpSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onFollowUp(suggestion)}
                className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-card hover:text-ink cursor-pointer"
              >
 {suggestion}
              </button>
            ))}
          </div>
        )}

        {showRetry && onRetry && (
          <div className="mt-3">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary transition-colors hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-soft)] hover:text-[var(--route-accent-ink)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {retryLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
