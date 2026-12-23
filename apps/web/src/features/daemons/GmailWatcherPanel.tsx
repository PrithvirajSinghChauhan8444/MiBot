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
import { Button } from '../../components/ui/Button';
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
  const accountMatch = content.match(/^New incoming email received in account '([^']*)':/);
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
    body: trimmedBody.length > 260 ? `${trimmedBody.slice(0, 257)}…` : trimmedBody,
  };
}

const WatcherEmailEventCard: React.FC<{
  event: WatcherEmailEvent;
  timestamp: string;
}> = ({ event, timestamp }) => (
  <div className="rounded-2xl border border-[#303030] bg-[#1C1C1C] px-4 py-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#303030] bg-[#212121] text-[var(--route-accent)]">
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] font-medium uppercase tracking-[0.08em] text-[#7A7A7A]">
            Incoming email
          </span>
          <span className="block truncate text-[13px] text-[#8F8F8F]">
            {event.account}
          </span>
        </span>
      </div>
      <span className="text-[13px] text-[#6E6E6E]">{timestamp}</span>
    </div>

    <div className="mt-2.5">
      <p className="break-words text-[15px] font-semibold text-[#F5F5F5]">
        {event.subject}
      </p>
      <p className="mt-0.5 break-words text-[14px] text-[#A6A6A6]">
        {event.from}
      </p>
      {event.body && (
        <details className="mt-2 text-[14px] text-[#A6A6A6]">
          <summary className="cursor-pointer select-none text-[13px] font-medium text-[#8F8F8F] hover:text-[#F5F5F5]">
            Email preview
          </summary>
          <p className="mt-1.5 break-words leading-relaxed">{event.body}</p>
        </details>
      )}
    </div>
  </div>
);

function applyApprovalDecision(
  messages: ChatMessage[],
  approvalId: string,
  status: ApprovalStatus
): ChatMessage[] {
  return messages.map((message) => {
    const approvals = getMessageApprovals(message);
    if (!approvals.some((approval) => approval.id === approvalId)) return message;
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

  const load = useCallback(async (silent = false, isCancelled?: () => boolean) => {
    if (USE_MOCKS) return;
    if (!silent) setLoading(true);
    try {
      const detail = await getSession(GMAIL_WATCHER_SESSION_ID);
      if (isCancelled?.()) return;
      const mapped = mapSessionInfoToChatSession(detail.session, detail).messages;
      setMessages((prev) => {
        if (awaitingReplyRef.current && mapped.length < prev.length) return prev;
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
  }, []);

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
      await submitTurn({ sessionId: GMAIL_WATCHER_SESSION_ID, prompt: trimmed });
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
    <section className="flex min-h-0 flex-1 flex-col pt-3">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 pb-3">
        <div>
          <h2 className="text-[17px] font-semibold text-[#F5F5F5]">
            Watcher activity
          </h2>
          <p className="mt-0.5 max-w-2xl text-[14px] leading-relaxed text-[#A6A6A6]">
            The Gmail watcher&apos;s private triage conversation. Send guidance
            here and approve drafts in place — it stays out of your main chats.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing || loading}
          aria-label="Refresh Gmail watcher activity"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#4A2320] bg-[#1A0F0E] px-4 py-2.5 text-[14px] text-[#FFB4AC]"
        >
          <span className="flex items-start gap-2">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {error}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#FFD0CA] transition-colors hover:bg-[#2A1715] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#303030] bg-[#141414]">
        <div
          ref={scrollRef}
          className="me2-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4"
        >
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[14px] text-[#A6A6A6]">
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              Loading watcher activity…
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
              <MessageSquare
                className="h-6 w-6 text-[#6E6E6E]"
                aria-hidden="true"
              />
              <h3 className="mt-3 text-[15px] font-semibold text-[#F5F5F5]">
                {missing ? 'No watcher activity yet' : 'Watcher is quiet'}
              </h3>
              <p className="mt-1 max-w-sm text-[14px] leading-relaxed text-[#A6A6A6]">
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
            <div className="flex items-center gap-2 text-[14px] text-[#A6A6A6]">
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
          className="shrink-0 border-t border-[#303030] p-3"
        >
          <div className="flex items-end gap-2 rounded-2xl border border-[#3A3A3A] bg-[#181818] p-2 transition-colors focus-within:border-[#4A4A4A]">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message the Gmail watcher…"
              aria-label="Message the Gmail watcher"
              disabled={sending}
              className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed text-[#F5F5F5] placeholder:text-[#7A7A7A] focus:outline-none disabled:opacity-60"
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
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
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
};
