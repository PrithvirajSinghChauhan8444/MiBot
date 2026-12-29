import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LoaderCircle,
  Mail,
  MessageSquare,
  RefreshCw,
  SendHorizontal,
  TriangleAlert,
} from 'lucide-react';
import { ApiError, USE_MOCKS } from '../../api/client';
import { submitHitlDecision } from '../../api/hitl';
import { mapSessionInfoToChatSession } from '../../api/mappers';
import { getSession, submitTurn } from '../../api/sessions';
import {
  getMessageApprovals,
  type ApprovalStatus,
  type ChatMessage,
} from '../../types/chat';
import { MessageBubble } from '../workspace/MessageBubble';

const GMAIL_WATCHER_SESSION_ID = 'gmail_watcher';
const POLL_INTERVAL_MS = 2500;

const MOCK_GMAIL_MESSAGES: ChatMessage[] = [
  {
    id: 'mock-gmail-1',
    role: 'assistant',
    helper: 'productivity',
    timestamp: '9:14 AM',
    content:
      'Watching 2 connected Gmail accounts. I triage new mail automatically and only pause for your approval before sending replies or changing labels.',
  },
  {
    id: 'mock-gmail-2',
    role: 'assistant',
    helper: 'productivity',
    timestamp: '9:21 AM',
    content:
      'New mail from your university account looks time-sensitive: a course update mentioning a Friday deadline. I drafted a short acknowledgement and left it pending your review.',
  },
];

interface WatcherEmailEvent {
  account: string;
  from: string;
  subject: string;
  body: string;
}

/**
 * Autonomous Gmail watcher turns store their generated triage prompt as a
 * user message. Parse it back into a compact email event card instead of
 * showing the monitoring instructions as a giant chat bubble.
 */
function parseWatcherEmailPrompt(content: string): WatcherEmailEvent | null {
  if (!content.startsWith('New incoming email received in account ')) {
    return null;
  }
  const accountMatch = content.match(
    /^New incoming email received in account '([^']*)':/
  );
  const fromMatch = content.match(/^From: (.*)$/m);
  const subjectMatch = content.match(/^Subject: (.*)$/m);
  if (!accountMatch) return null;

  const contentMarker = '\nContent:\n';
  const guideMarker = '\n\nGuide & Instructions';
  const contentStart = content.indexOf(contentMarker);
  const guideStart = content.indexOf(guideMarker, contentStart);
  const rawBody =
    contentStart >= 0
      ? content.slice(
          contentStart + contentMarker.length,
          guideStart >= 0 ? guideStart : undefined
        )
      : '';
  const trimmedBody = rawBody.replace(/\s+/g, ' ').trim();

  return {
    account: accountMatch[1].trim(),
    from: fromMatch?.[1]?.trim() || 'Unknown sender',
    subject: subjectMatch?.[1]?.trim() || '(No subject)',
    body:
      trimmedBody.length > 260
        ? `${trimmedBody.slice(0, 257)}…`
        : trimmedBody,
  };
}

const WatcherEmailEventCard: React.FC<{
  event: WatcherEmailEvent;
  timestamp: string;
}> = ({ event, timestamp }) => (
  <article className="me2-daemons-email-card">
    <div className="me2-daemons-email-card__head">
      <div className="me2-daemons-email-card__identity">
        <span className="me2-daemons-email-card__icon" aria-hidden="true">
          <Mail className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0">
          <span className="me2-daemons-email-card__eyebrow">
            Incoming email
          </span>
          <span className="me2-daemons-email-card__account">
            {event.account}
          </span>
        </span>
      </div>
      <span className="me2-daemons-email-card__time">{timestamp}</span>
    </div>

    <div className="me2-daemons-email-card__body">
      <p className="me2-daemons-email-card__subject">{event.subject}</p>
      <p className="me2-daemons-email-card__from">{event.from}</p>
      {event.body && (
        <details className="me2-daemons-email-card__details">
          <summary>Email preview</summary>
          <p>{event.body}</p>
        </details>
      )}
    </div>
  </article>
);

function applyApprovalDecision(
  messages: ChatMessage[],
  approvalId: string,
  status: ApprovalStatus
): ChatMessage[] {
  return messages.map((message) => {
    const approvals = getMessageApprovals(message);
    if (!approvals.some((approval) => approval.id === approvalId))
      return message;
    const updatedApprovals = approvals.map((approval) =>
      approval.id === approvalId ? { ...approval, status } : approval
    );
    return {
      ...message,
      approval:
        message.approval?.id === approvalId
          ? { ...message.approval, status }
          : message.approval,
      approvals: updatedApprovals,
    };
  });
}

export const GmailWatcherPanel: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    USE_MOCKS ? MOCK_GMAIL_MESSAGES : []
  );
  const [loading, setLoading] = useState(!USE_MOCKS);
  const [refreshing, setRefreshing] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);

  const awaitingReplyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const load = useCallback(
    async (silent = false, isCancelled?: () => boolean) => {
      if (USE_MOCKS) return;
      if (!silent) setLoading(true);
      try {
        const detail = await getSession(GMAIL_WATCHER_SESSION_ID);
        if (isCancelled?.()) return;
        const mapped = mapSessionInfoToChatSession(
          detail.session,
          detail
        ).messages;
        setMessages((prev) => {
          if (awaitingReplyRef.current && mapped.length < prev.length)
            return prev;
          return mapped;
        });
        if (
          awaitingReplyRef.current &&
          mapped.length > 0 &&
          mapped[mapped.length - 1]?.role === 'assistant'
        ) {
          awaitingReplyRef.current = false;
          setAwaitingReply(false);
        }
        setMissing(false);
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setMissing(true);
          setMessages([]);
          setError(null);
        } else if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load Gmail watcher activity'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (USE_MOCKS) return;
    let cancelled = false;
    void load(false, () => cancelled);
    const timer = window.setInterval(() => {
      if (!cancelled) void load(true, () => cancelled);
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length, awaitingReply]);

  const handleRefresh = () => {
    setRefreshing(true);
    void load(true).finally(() => setRefreshing(false));
  };

  const handleSend = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || sending) return;
    setPrompt('');
    setError(null);

    const optimistic: ChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: 'Just now',
    };
    setMessages((prev) => [...prev, optimistic]);

    if (USE_MOCKS) {
      setSending(true);
      awaitingReplyRef.current = true;
      setAwaitingReply(true);
      window.setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          {
            id: `mock-reply-${Date.now()}`,
            role: 'assistant',
            helper: 'productivity',
            timestamp: 'Just now',
            content:
              'Got it — I will apply that guidance to incoming Gmail triage.',
          },
        ]);
        awaitingReplyRef.current = false;
        setAwaitingReply(false);
        setSending(false);
      }, 650);
      return;
    }

    setSending(true);
    awaitingReplyRef.current = true;
    setAwaitingReply(true);
    try {
      await submitTurn({
        sessionId: GMAIL_WATCHER_SESSION_ID,
        prompt: trimmed,
      });
      await load(true);
    } catch (err) {
      awaitingReplyRef.current = false;
      setAwaitingReply(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to send message to Gmail watcher'
      );
      setMessages((prev) =>
        prev.filter((message) => message.id !== optimistic.id)
      );
      setPrompt((current) => current || trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleApproval = async (
    approvalId: string,
    approved: boolean,
    secret?: string
  ) => {
    const status: ApprovalStatus = approved ? 'approved' : 'declined';
    setError(null);
    setMessages((prev) => applyApprovalDecision(prev, approvalId, status));
    if (USE_MOCKS) return;
    try {
      await submitHitlDecision({
        requestId: approvalId,
        sessionId: GMAIL_WATCHER_SESSION_ID,
        approved,
        secret,
      });
      await load(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit approval'
      );
      void load(true);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  const handleFollowUp = (suggestion: string) => {
    setPrompt(suggestion);
    textareaRef.current?.focus();
  };

  return (
    <section className="me2-daemons-gmail">
      <div className="me2-daemons-panel-head">
        <div>
          <h2 className="me2-daemons-panel-title">Watcher activity</h2>
          <p className="me2-daemons-panel-desc">
            The Gmail watcher&apos;s private triage conversation. Send guidance
            here and approve drafts in place — it stays out of your main chats.
          </p>
        </div>
        <button
          type="button"
          className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
          onClick={handleRefresh}
          disabled={refreshing || loading}
          aria-label="Refresh Gmail watcher activity"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="me2-daemons-alert">
          <span className="me2-daemons-alert__body">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {error}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            className="me2-daemons-alert__retry"
          >
            Retry
          </button>
        </div>
      )}

      <div className="me2-daemons-chat">
        <div ref={scrollRef} className="me2-daemons-chat__scroll me2-scroll">
          {loading ? (
            <div className="me2-daemons-empty">
              <LoaderCircle
                className="h-4 w-4 animate-spin text-[var(--tools-ink-muted)]"
                aria-hidden="true"
              />
              <p className="me2-daemons-empty__title">
                Loading watcher activity…
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="me2-daemons-empty">
              <span className="me2-daemons-empty__icon" aria-hidden="true">
                <MessageSquare className="h-5 w-5" />
              </span>
              <h3 className="me2-daemons-empty__title">
                {missing ? 'No watcher activity yet' : 'Watcher is quiet'}
              </h3>
              <p className="me2-daemons-empty__desc">
                New incoming email triage will appear here. You can also send
                the watcher a note below to steer how it handles mail.
              </p>
            </div>
          ) : (
            messages.map((message) => {
              const emailEvent =
                message.role === 'user'
                  ? parseWatcherEmailPrompt(message.content)
                  : null;
              if (emailEvent) {
                return (
                  <WatcherEmailEventCard
                    key={message.id}
                    event={emailEvent}
                    timestamp={message.timestamp}
                  />
                );
              }
              return (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onApprove={(approvalId, secret) =>
                    void handleApproval(approvalId, true, secret)
                  }
                  onDecline={(approvalId) =>
                    void handleApproval(approvalId, false)
                  }
                  onFollowUp={handleFollowUp}
                />
              );
            })
          )}

          {awaitingReply && (
            <div className="me2-daemons-chat__thinking">
              <LoaderCircle
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
              Gmail watcher is working…
            </div>
          )}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleSend();
          }}
          className="me2-daemons-composer"
        >
          <div className="me2-daemons-composer__box">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message the Gmail watcher…"
              aria-label="Message the Gmail watcher"
              disabled={sending}
              className="me2-daemons-composer__input"
            />
            <button
              type="submit"
              className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
              disabled={!prompt.trim() || sending}
              aria-label="Send message to Gmail watcher"
            >
              {sending ? (
                <LoaderCircle
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <SendHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Send
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
