import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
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
    retryTurn,
    config,
  } = useWorkspace();

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [session.messages.length, prefersReducedMotion]);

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
            className="me2-pressable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-card hover:text-ink cursor-pointer"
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
 {session.messages.map((message, index) => {
            const isLastAssistant =
              message.role === 'assistant' &&
              index === session.messages.length - 1;
            const canRetry = Boolean(isLastAssistant && !session.inFlight && session.retryable);
            const isActiveTurn = Boolean(
              isLastAssistant &&
                session.inFlight &&
                session.status !== 'needs_approval'
            );
            return (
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
                showRetry={canRetry}
                retryLabel={
                  session.failedCalls && session.failedCalls.length > 0
                    ? `Retry ${session.failedCalls.length} failed step${
                        session.failedCalls.length > 1 ? 's' : ''
                      }`
                    : 'Retry'
                }
                onRetry={() => retryTurn(session.id)}
                isActive={isActiveTurn}
                activeSince={session.inFlightSince}
              />
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  );
};
