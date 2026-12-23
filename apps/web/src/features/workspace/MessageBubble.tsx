import React from 'react';
import { Calendar, FileText, Folder, Globe, Mail } from 'lucide-react';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import { HELPER_MAP } from '../../data/helpers';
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
  calendar: 'bg-[var(--route-accent-soft)] text-[#F5F5F5]',
  web_snapshot: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
  folder: 'bg-[var(--route-accent-soft)] text-[var(--route-accent-ink)]',
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onApprove,
  onDecline,
  onFollowUp,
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
                  className="inline-flex items-center gap-1 rounded-lg bg-[#181818]/15 px-2 py-0.5 text-xs text-white/95"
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

  const helper = message.helper ? HELPER_MAP[message.helper] : HELPER_MAP.auto;
  const approvals = getMessageApprovals(message);

  return (
    <div className="me2-animate-message flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <Me2Emblem variant="mark" className="h-7 w-7" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[#F5F5F5]">Me2</span>
 {message.helper && message.helper !== 'auto' && (
            <HelperAvatar helperId={message.helper} size="xs" showLabel />
          )}
          <span className="text-xs text-[#A2A2A2]">{message.timestamp}</span>
        </div>

 {message.statusNote && (
          <div className="mt-1.5 text-xs font-medium text-[#C4C4C4]">
 {message.statusNote}
          </div>
        )}

 {message.thoughts && (
          <details className="mt-2 max-w-[68ch] rounded-xl border border-[#333333] bg-[#161616] px-3 py-2 text-xs text-[#C4C4C4]">
            <summary className="cursor-pointer select-none font-medium text-[#C8C8C8]">
              Reasoning
            </summary>
            <div className="mt-1.5 whitespace-pre-line leading-relaxed">
 {message.thoughts}
            </div>
          </details>
        )}

        <div className="mt-1.5 max-w-[68ch] text-[17px] leading-relaxed text-[#DDE4EF] whitespace-pre-line">
 {message.content}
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
              const tone = ATTACHMENT_TONES[att.kind] ?? 'bg-[#1A1830] text-[var(--route-accent-ink)]';
              return (
                <div
                  key={att.id}
                  className="flex items-center gap-2.5 rounded-xl border border-[#333333] bg-[#181818] px-3 py-2 text-xs shadow-[0_1px_3px_rgba(var(--route-accent-rgb),0.05)]"
                >
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${tone}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-[#F5F5F5]">{att.name}</div>
                    <div className="text-[14px] text-[#A2A2A2]">{att.meta}</div>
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
                className="rounded-full border border-[#333333] bg-[#181818] px-3 py-1 text-xs font-medium text-[#C4C4C4] transition-colors hover:border-[#4A4A4A] hover:bg-[#161616] hover:text-[#F5F5F5] cursor-pointer"
              >
 {suggestion}
              </button>
            ))}
          </div>
        )}

 {helper && null}
      </div>
    </div>
  );
};
