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
          ? 'border-[#5A4620] bg-[#302810]'
          : isSuccess
            ? 'border-[#24503C] bg-[#172A1F]'
            : 'border-[#4A2B2B] bg-[#211416]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              isPending
                ? 'bg-[#3D3118] text-[#F0B860]'
                : isSuccess
                  ? 'bg-[#1D3B2C] text-[#5FD3A4]'
                  : 'bg-[#3A1F20] text-[#FF9B93]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-[#F5F5F5]">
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

      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#3A3A3A]/70 bg-[#181818]/80 px-3 py-2.5">
        <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-[#C4C4C4]" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[#A2A2A2]">
            {isPending ? 'Account being verified' : 'Account'}
          </div>
          <div className="break-all text-sm font-semibold text-[#F5F5F5]">
            {autoAccount ? 'Any Google account (you choose on Google)' : label}
          </div>
          {isPending && autoAccount && (
            <p className="mt-1 text-xs text-[#C4C4C4]">
              No specific email was requested. Pick the account you want Me2 to use on the Google
              sign-in screen.
            </p>
          )}
          {!isPending && auth.message && (
            <p className="mt-1 text-xs text-[#C4C4C4]">{auth.message}</p>
          )}
        </div>
      </div>

      {isPending && auth.authUrl && (
        <>
          <p className="mt-3 text-[16px] leading-relaxed text-[#C4C4C4]">
            Sign in with <span className="font-semibold text-[#F5F5F5]">{autoAccount ? 'the account you want to connect' : label}</span> and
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
                className="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-xs font-medium text-[#C4C4C4] underline-offset-2 transition-colors hover:text-[#F5F5F5] hover:underline"
              >
                Use a different account
              </a>
            )}
          </div>

          <details className="mt-3 rounded-xl border border-[#3A3A3A]/70 bg-[#181818]/70 px-3 py-2 text-xs text-[#C4C4C4]">
            <summary className="cursor-pointer select-none font-medium text-[#C8C8C8]">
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
                className="min-w-0 flex-1 rounded-lg border border-[#3A3A3A] bg-[#141414] px-2.5 py-1.5 text-xs text-[#F5F5F5] placeholder:text-[#7A7A7A] focus:border-[var(--route-accent-border)] focus:outline-none"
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
              <p className="mt-1.5 text-[#5FD3A4]">Callback sent — waiting for Google to confirm.</p>
            )}
            {callbackState === 'error' && (
              <p className="mt-1.5 text-[#FF9B93]">{callbackError || 'Could not forward the callback.'}</p>
            )}
          </details>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#A2A2A2]">
            <span>Waiting for browser approval (up to 3 minutes).</span>
            <span className="break-all text-[#8A8A8A]">
              Token target: Google Workspace
            </span>
          </div>
        </>
      )}
    </div>
  );
};
