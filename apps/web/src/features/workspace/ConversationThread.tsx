import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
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
  } = useWorkspace();

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [session.messages.length, prefersReducedMotion]);

  return (
    <div
      className={`me2-chat-thread flex min-h-0 flex-1 flex-col${
        compact ? ' me2-chat-thread--compact' : ''
      }`}
    >
      <header
        className={`me2-chat-header flex items-center${
          compact ? ' me2-chat-header--compact' : ''
        }`}
      >
        <div className="me2-chat-header__inner">
          <div className="me2-chat-header__identity flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={createNewChat}
              title="Back to Home"
              aria-label="Back to welcome stage"
              className="me2-chat-back me2-pressable inline-flex shrink-0 items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h2 className="me2-chat-header__title">{session.title}</h2>
              <div className="me2-chat-header__meta mt-0.5 flex items-center gap-1.5">
                <div className="flex -space-x-1">
                  {session.helpers.map((h) => (
                    <HelperAvatar key={h} helperId={h} size="xs" />
                  ))}
                </div>
                <span className="me2-chat-header__time">
                  Updated {session.updatedAtLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div
        className={`me2-scroll me2-chat-scroll flex-1 overflow-y-auto${
          compact ? ' me2-chat-scroll--compact px-3.5 py-4' : ''
        }`}
      >
        <div className="me2-chat-thread__list">
          {session.messages.map((message, index) => {
            const isLastAssistant =
              message.role === 'assistant' &&
              index === session.messages.length - 1;
            const canRetry = Boolean(isLastAssistant && !session.inFlight && session.retryable);
            const isActiveTurn = Boolean(
              message.role === 'assistant' &&
                message.turnStatus === 'running' &&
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
