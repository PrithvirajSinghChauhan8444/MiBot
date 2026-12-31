import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import '../../styles/markdown.css';
import { CodeBlock } from './CodeBlock';
import { MermaidDiagram } from './MermaidDiagram';
import { extractFencedCode } from './markdownCode';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="mb-3 mt-5 text-xl font-bold text-ink first:mt-0">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2.5 mt-5 text-lg font-semibold text-ink first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-2 mt-4 text-base font-semibold text-ink first:mt-0">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="mb-1.5 mt-3 text-sm font-semibold text-ink first:mt-0">{children}</h4>
  ),
  p: ({ children }) => <p className="my-2.5 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => (
    <ul className="my-2.5 list-disc space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2.5 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-line pl-3 text-ink-secondary">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-5 border-line" />,
  table: ({ children }) => (
    <div className="me2-md-table-wrap me2-scroll my-3 overflow-x-auto rounded-lg border border-line-subtle">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="me2-md-thead bg-surface-elevated">{children}</thead>
  ),
  tr: ({ children }) => (
    <tr className="me2-md-tr border-b border-line-subtle last:border-b-0">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="me2-md-th whitespace-nowrap border-b border-line px-3 py-2 font-semibold text-ink">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="me2-md-td border-b border-line-subtle px-3 py-2 align-top text-ink-secondary last:border-b-0">
      {children}
    </td>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-[var(--route-accent-ink)] underline underline-offset-2 hover:brightness-125"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  code: ({ children, className }) => (
    <code
      className={`rounded bg-surface-card-slate px-1.5 py-0.5 font-mono text-[0.88em] text-ink-code ${
        className ?? ''
      }`}
    >
      {children}
    </code>
  ),
  pre: ({ node }) => {
    const { code, language } = extractFencedCode(node);
    if (language === 'mermaid') {
      return <MermaidDiagram chart={code} />;
    }
    return <CodeBlock code={code} language={language} />;
  },
};

export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content, className }) => (
  <div className={`me2-markdown break-words ${className ?? ''}`}>
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
      {content}
    </ReactMarkdown>
  </div>
);
