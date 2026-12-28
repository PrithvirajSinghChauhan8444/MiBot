import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Loader2, RotateCcw, ShieldCheck, Square } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ChatSession } from '../../types/chat';
import { MessageBubble } from './MessageBubble';

interface ConversationThreadProps {
  session: ChatSession;
  compact?: boolean;
}

export const ConversationThread: React.FC<ConversationThreadProps> = ({
  session,
  compact = false,
}) => {
  const {
    createNewChat,
    resolveApproval,
    submitPrompt,
    cancelTurn,
    retryTurn,
    config,
  } = useWorkspace();

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className={`flex items-center justify-between gap-2 border-b border-line bg-surface-elevated  ${
          compact ? 'px-3.5 py-2.5' : 'px-5 py-3'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={createNewChat}
            title="Back to Home"
            aria-label="Back to welcome stage"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-card hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-ink">
 {session.title}
            </h2>
            <div className="mt-0.5 flex items-center gap-1.5">
              <div className="flex -space-x-1">
 {session.helpers.map((h) => (
                  <HelperAvatar key={h} helperId={h} size="xs" />
                ))}
              </div>
              <span className="text-[15px] text-ink-muted">
                Updated {session.updatedAtLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {session.inFlight && (
            <button
              type="button"
              onClick={() => cancelTurn(session.id)}
              title="Cancel the running turn"
              aria-label="Cancel turn"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-secondary transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              Cancel
            </button>
          )}
          {!session.inFlight && session.retryable && (
            <button
              type="button"
              onClick={() => retryTurn(session.id)}
              title={
                session.failedCalls && session.failedCalls.length > 0
                  ? `Retry ${session.failedCalls.length} failed step${
                      session.failedCalls.length > 1 ? 's' : ''
                    }`
                  : 'Retry failed calls'
              }
              aria-label="Retry failed calls"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-secondary transition-colors hover:border-[var(--route-accent-border)] hover:bg-[var(--route-accent-soft)] hover:text-[var(--route-accent-ink)] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          )}
          {session.inFlight && (
            <span className="hidden items-center gap-1 text-[11px] font-medium text-ink-muted md:inline-flex">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Working
            </span>
          )}
          <Badge
            tone={config.safetyMode === 'supervised' ? 'emerald' : 'neutral'}
            className="hidden sm:inline-flex"
          >
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
 {config.safetyMode === 'supervised'
              ? 'Supervised'
              : config.safetyMode === 'read_only'
              ? 'Read-Only'
              : 'Trusted'}
          </Badge>
        </div>
      </header>

      <div
        className={`me2-scroll flex-1 overflow-y-auto ${
          compact ? 'px-3.5 py-4' : 'px-3 py-3 sm:px-4 lg:px-4 lg:py-4'
        }`}
      >
        <div className={compact ? 'space-y-4' : 'mx-auto max-w-2xl space-y-6'}>
 {session.messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              onApprove={(approvalId, secret) =>
                resolveApproval(session.id, approvalId, 'approved', secret)
              }
              onDecline={(approvalId) =>
                resolveApproval(session.id, approvalId, 'declined')
              }
              onFollowUp={(prompt) => submitPrompt(prompt)}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  );
};
