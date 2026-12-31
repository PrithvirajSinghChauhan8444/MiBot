import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  Calendar,
  Check,
  Copy,
  FileText,
  Folder,
  Globe,
  Mail,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { MarkdownContent } from '../../components/markdown/MarkdownContent';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  getMessageApprovals,
  type ChatMessage,
  type MessageAttachment,
} from '../../types/chat';
import { ApprovalCard } from './ApprovalCard';
import { AuthRequiredCard } from './AuthRequiredCard';
import { ReasoningPanel } from './ReasoningPanel';

interface MessageBubbleProps {
  message: ChatMessage;
  onApprove: (approvalId: string, secret?: string) => void;
  onDecline: (approvalId: string) => void;
  onFollowUp: (prompt: string) => void;
  showRetry?: boolean;
  retryLabel?: string;
  onRetry?: () => void;
  isActive?: boolean;
  activeSince?: number;
}

function formatElapsed(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds.toString().padStart(2, '0')}s`;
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

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onApprove,
  onDecline,
  onFollowUp,
  showRetry = false,
  retryLabel = 'Retry',
  onRetry,
  isActive = false,
  activeSince,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { synthesizeAndPlaySpeech, stopSpeaking } = useWorkspace();
  const [activityNow, setActivityNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [readingAloud, setReadingAloud] = useState(false);
  useEffect(() => {
    if (!isActive) return;
    setActivityNow(Date.now());
    const timer = window.setInterval(() => setActivityNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isActive]);

  const handleCopyMessage = async () => {
    if (!message.content.trim()) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (err) {
      console.warn('Unable to copy message:', err);
    }
  };

  const handleReadAloud = async () => {
    if (readingAloud) {
      stopSpeaking();
      setReadingAloud(false);
      return;
    }
    if (!message.content.trim()) return;
    setReadingAloud(true);
    try {
      await synthesizeAndPlaySpeech(message.content);
    } finally {
      setReadingAloud(false);
    }
  };

  if (message.role === 'user') {
    return (
      <article className="me2-chat-turn me2-chat-turn--user me2-animate-message">
        <div className="me2-chat-user">
          <div className="me2-chat-user__bubble">
            <p className="me2-chat-user__text whitespace-pre-line">{message.content}</p>
            {message.attachments && message.attachments.length > 0 && (
              <div className="me2-chat-user__attachments">
                {message.attachments.map((att) => (
                  <span key={att.id} className="me2-chat-user__attachment">
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    {att.name}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="me2-chat-time me2-chat-user__time">{message.timestamp}</div>
        </div>
      </article>
    );
  }

  const approvals = getMessageApprovals(message);
  const hasPendingApproval = approvals.some((approval) => approval.status === 'pending');
  const isQueued = message.turnStatus === 'queued';
  const displayedStatusNote = isQueued
    ? 'Queued — runs after the current response'
    : message.statusNote;
  const showActivity = isActive && !hasPendingApproval && !isQueued;
  const elapsedSeconds =
    showActivity && activeSince
      ? Math.max(0, Math.floor((activityNow - activeSince) / 1000))
      : 0;

  return (
    <article className="me2-chat-turn me2-chat-turn--assistant me2-animate-message">
      <div className="me2-chat-avatar shrink-0">
        <Me2Emblem variant="mark" className="h-7 w-7" />
      </div>

      <div className="me2-chat-turn__body">
        <div className="me2-chat-message-head">
          <span className="me2-chat-author">Me2</span>
          {message.helper && message.helper !== 'auto' && (
            <span className="me2-chat-helper">
              <HelperAvatar helperId={message.helper} size="xs" showLabel />
            </span>
          )}
          <span className="me2-chat-time">{message.timestamp}</span>
        </div>

        <ReasoningPanel
          thoughts={message.thoughts}
          statusNote={displayedStatusNote}
          planSteps={message.planSteps}
          showActivity={showActivity}
          elapsedLabel={elapsedSeconds > 0 ? formatElapsed(elapsedSeconds) : ''}
          prefersReducedMotion={Boolean(prefersReducedMotion)}
        />

        <div
          className={`me2-chat-prose mt-1.5 text-ink ${
            isActive && message.content.trim() ? 'me2-streaming' : ''
          }`}
        >
          <MarkdownContent content={message.content} />
        </div>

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
          <div className="me2-chat-attachments mt-3">
            {message.attachments.map((att) => {
              const Icon = ATTACHMENT_ICONS[att.kind] ?? FileText;
              return (
                <div key={att.id} className="me2-chat-attachment">
                  <span className="me2-chat-attachment__icon">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="me2-chat-attachment__name">{att.name}</div>
                    <div className="me2-chat-attachment__meta">{att.meta}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {message.followUpSuggestions && message.followUpSuggestions.length > 0 && (
          <div className="me2-chat-followups mt-3">
            {message.followUpSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onFollowUp(suggestion)}
                className="me2-chat-followup"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {message.content.trim() && !isActive && (
          <div className="me2-message-actions me2-chat-actions">
            <button
              type="button"
              onClick={() => void handleReadAloud()}
              aria-label={readingAloud ? 'Stop reading message' : 'Read message aloud'}
              title={readingAloud ? 'Stop reading' : 'Read aloud'}
              className={`me2-message-action${readingAloud ? ' is-active' : ''}`}
            >
              {readingAloud ? (
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMessage()}
              aria-label={copied ? 'Message copied' : 'Copy message'}
              title={copied ? 'Copied' : 'Copy'}
              className={`me2-message-action${copied ? ' is-copied' : ''}`}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            {showRetry && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                aria-label={retryLabel}
                title={retryLabel}
                className="me2-message-action"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
