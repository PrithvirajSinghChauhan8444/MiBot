import React, { useMemo, useState } from 'react';
import hljs from 'highlight.js/lib/common';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  language?: string;
}

const COPY_RESET_MS = 1600;

export const CodeBlock: React.FC<CodeBlockProps> = ({ code, language = '' }) => {
  const [copied, setCopied] = useState(false);
  const highlightedHtml = useMemo(() => highlightCode(code, language), [code, language]);
  const languageLabel = language || 'text';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPY_RESET_MS);
    } catch (error) {
      console.error('Failed to copy code block to clipboard', error);
    }
  };

  return (
    <div className="me2-code-block my-3 overflow-hidden rounded-xl border border-line-subtle bg-surface-subtle">
      <div className="flex items-center justify-between gap-3 border-b border-line-subtle bg-surface-card px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wide text-ink-muted">
          {languageLabel}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={copied ? 'Code copied' : 'Copy code block'}
          className="me2-pressable inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-card-slate hover:text-ink cursor-pointer"
        >
          {copied ? (
            <Check className="me2-check-pop h-3 w-3" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="me2-scroll overflow-x-auto p-3.5">
        <code
          className="hljs block font-mono text-xs leading-relaxed text-ink-code"
          dangerouslySetInnerHTML={{ __html: highlightedHtml }}
        />
      </pre>
    </div>
  );
};

function highlightCode(code: string, language: string): string {
  if (language && hljs.getLanguage(language)) {
    try {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    } catch (error) {
      console.error(`Failed to highlight code with language "${language}"`, error);
    }
  }
  return escapeHtml(code);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
