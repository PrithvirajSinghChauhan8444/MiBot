import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  UserRound,
  XCircle,
} from 'lucide-react';
import { forwardGoogleAuthCallback } from '../../api/workspaceAuth';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buildChooseAnotherAccountUrl, formatAuthAccountLabel, isAutoGoogleAccount } from '../../lib/auth';
import type { AuthRequirement } from '../../types/chat';

interface AuthRequiredCardProps {
  auth: AuthRequirement;
}

export const AuthRequiredCard: React.FC<AuthRequiredCardProps> = ({ auth }) => {
  const [copied, setCopied] = useState(false);
  const [callbackInput, setCallbackInput] = useState('');
  const [callbackState, setCallbackState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [callbackError, setCallbackError] = useState('');

  const isPending = auth.status === 'pending';
  const isSuccess = auth.status === 'success';
  const label = formatAuthAccountLabel(auth);
  const autoAccount = isAutoGoogleAccount(auth.account) && !auth.resolvedEmail;
  const altUrl = buildChooseAnotherAccountUrl(auth.authUrl);
  const providerName = auth.provider ? auth.provider[0].toUpperCase() + auth.provider.slice(1) : 'Google';

  const copyLink = async () => {
    if (!auth.authUrl) return;
    try {
      await navigator.clipboard.writeText(auth.authUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const submitCallback = async () => {
    const trimmed = callbackInput.trim();
    if (!trimmed || callbackState === 'sending') return;
    setCallbackState('sending');
    setCallbackError('');
    try {
      await forwardGoogleAuthCallback({ sessionId: auth.sessionId, input: trimmed });
      setCallbackState('sent');
      setCallbackInput('');
    } catch (err) {
      setCallbackState('error');
      setCallbackError(err instanceof Error ? err.message : 'Could not forward the callback.');
    }
  };

  return (
    <div
      className={`mt-3 rounded-2xl border p-4 transition-all duration-200 ${
        isPending
          ? 'border-amber-border bg-amber-soft'
          : isSuccess
            ? 'border-emerald-border bg-emerald-soft'
            : 'border-rose-border bg-rose-soft'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              isPending
                ? 'bg-amber-soft text-amber-ink'
                : isSuccess
                  ? 'bg-emerald-soft text-emerald-ink'
                  : 'bg-rose-soft text-rose-ink'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-ink">
            {isPending
              ? `${providerName} verification required`
              : isSuccess
                ? `${providerName} verification complete`
                : `${providerName} verification failed`}
          </span>
        </div>
        {isPending ? (
          <Badge tone="amber">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Waiting for sign-in
          </Badge>
        ) : isSuccess ? (
          <Badge tone="emerald">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Verified
          </Badge>
        ) : (
          <Badge tone="rose">
            <XCircle className="h-3 w-3" aria-hidden="true" />
            Failed
          </Badge>
        )}
      </div>

      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-line bg-surface/80 px-3 py-2.5">
        <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-ink-muted">
            {isPending ? 'Account being verified' : 'Account'}
          </div>
          <div className="break-all text-sm font-semibold text-ink">
            {autoAccount ? 'Any Google account (you choose on Google)' : label}
          </div>
          {isPending && autoAccount && (
            <p className="mt-1 text-xs text-ink-secondary">
              No specific email was requested. Pick the account you want Me2 to use on the Google
              sign-in screen.
            </p>
          )}
          {!isPending && auth.message && (
            <p className="mt-1 text-xs text-ink-secondary">{auth.message}</p>
          )}
        </div>
      </div>

      {isPending && auth.authUrl && (
        <>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-secondary">
            Sign in with <span className="font-semibold text-ink">{autoAccount ? 'the account you want to connect' : label}</span> and
            approve access. This card updates automatically once Google redirects back.
          </p>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <a
              href={auth.authUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-[var(--route-accent)] px-3 text-xs font-medium text-white transition-all duration-150 hover:brightness-110 active:scale-[0.98]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open Google Sign-In
            </a>
            <Button variant="secondary" size="sm" onClick={() => void copyLink()}>
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? 'Link copied' : 'Copy link'}
            </Button>
            {!autoAccount && altUrl && (
              <a
                href={altUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-xs font-medium text-ink-secondary underline-offset-2 transition-colors hover:text-ink hover:underline"
              >
                Use a different account
              </a>
            )}
          </div>

          <details className="mt-3 rounded-xl border border-line bg-surface/70 px-3 py-2 text-xs text-ink-secondary">
            <summary className="cursor-pointer select-none font-medium text-ink-secondary">
              Sign-in opened on another device?
            </summary>
            <p className="mt-2 leading-relaxed">
              After approving access, your browser redirects to a <code>localhost</code> address.
              If this machine can&apos;t reach it, copy the full redirected address from that browser
              and paste it here.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={callbackInput}
                onChange={(event) => setCallbackInput(event.target.value)}
                placeholder="http://localhost:9915/?state=...&code=..."
                className="min-w-0 flex-1 rounded-lg border border-line bg-surface-input px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-faint focus:border-[var(--route-accent-border)] focus:outline-none"
                aria-label="Paste Google redirect URL"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={!callbackInput.trim() || callbackState === 'sending'}
                onClick={() => void submitCallback()}
              >
                {callbackState === 'sending' ? 'Sending…' : 'Complete'}
              </Button>
            </div>
            {callbackState === 'sent' && (
              <p className="mt-1.5 text-emerald-ink">Callback sent — waiting for Google to confirm.</p>
            )}
            {callbackState === 'error' && (
              <p className="mt-1.5 text-rose-ink">{callbackError || 'Could not forward the callback.'}</p>
            )}
          </details>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-ink-muted">
            <span>Waiting for browser approval (up to 3 minutes).</span>
            <span className="break-all text-ink-muted">
              Token target: Google Workspace
            </span>
          </div>
        </>
      )}
    </div>
  );
};
