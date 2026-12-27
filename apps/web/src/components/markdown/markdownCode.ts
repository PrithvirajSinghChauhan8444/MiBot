import type { Element, RootContent } from 'hast';

export interface FencedCodeMeta {
  code: string;
  language: string;
}

const LANGUAGE_ALIASES: Record<string, string> = {
  cxx: 'cpp',
  'c++': 'cpp',
  cs: 'csharp',
  console: 'bash',
  dockerfile: 'dockerfile',
  js: 'javascript',
  jsx: 'javascript',
  kt: 'kotlin',
  md: 'markdown',
  mermaid: 'mermaid',
  node: 'javascript',
  py: 'python',
  python3: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  ts: 'typescript',
  tsx: 'typescript',
  yml: 'yaml',
  zsh: 'bash',
};

export function normalizeLanguage(rawLanguage: string): string {
  const normalized = rawLanguage.trim().toLowerCase();
  return LANGUAGE_ALIASES[normalized] ?? normalized;
}

export function extractFencedCode(node: Element | undefined): FencedCodeMeta {
  if (!node) return { code: '', language: '' };
  const codeNode = node.children.find(
    (child): child is Element => child.type === 'element' && child.tagName === 'code'
  );
  if (!codeNode) {
    return { code: hastText(node).replace(/\n$/, ''), language: '' };
  }
  const rawLanguage = readLanguageClass(codeNode.properties.className);
  return {
    code: hastText(codeNode).replace(/\n$/, ''),
    language: normalizeLanguage(rawLanguage),
  };
}

function readLanguageClass(className: unknown): string {
  const classes: string[] = Array.isArray(className)
    ? className.map(String)
    : typeof className === 'string'
      ? className.split(/\s+/)
      : [];
  const languageClass = classes.find((candidate) => candidate.startsWith('language-'));
  return languageClass ? languageClass.slice('language-'.length) : '';
}

function hastText(node: RootContent | Element): string {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return '';
  return node.children.map((child) => hastText(child as RootContent | Element)).join('');
}
