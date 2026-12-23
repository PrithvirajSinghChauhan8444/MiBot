import type { VaultDocument } from '../../types/memory';

export interface VaultItem {
  id: string;
  section: string;
  key: string;
  value: string;
  lineIndex: number;
}

export interface ParsedVaultDoc {
  sections: string[];
  items: VaultItem[];
}

export interface CategorizedVaultDoc {
  doc: VaultDocument;
  categoryLabel: string;
  folderLabel: string;
  fileLabel: string;
  isPrimaryCategory: boolean;
  isReadOnly: boolean;
}

interface PrimaryCategoryMeta {
  label: string;
  description: string;
  order: number;
}

const PRIMARY_CATEGORIES: Record<string, PrimaryCategoryMeta> = {
  'rules.md': {
    label: 'Assistant Rules',
    description: 'Standing rules and behavior guidelines Me2 must always follow.',
    order: 0,
  },
  'profile.md': {
    label: 'Personal Preferences',
    description: 'Your personal preferences, habits, and day-to-day context.',
    order: 1,
  },
  'tech_preferences.md': {
    label: 'Tech & Coding',
    description: 'Preferred programming languages, frameworks, editors, and CLI tools.',
    order: 2,
  },
  'workflows.md': {
    label: 'Daily Workflows',
    description: 'Recurring routines, startup habits, and folder/file workflows.',
    order: 3,
  },
  'devices.md': {
    label: 'Devices & Hardware',
    description: 'Your computers, phones, monitors, and network devices.',
    order: 4,
  },
};

const PROFILE_EXCLUDED_SECTIONS = new Set([
  'identity',
  'primary user',
  'personality and work style',
  'work style',
  'connected accounts',
  'accounts',
  'email accounts',
  'communication handles',
]);

export function getVaultFolder(filename: string): string {
  const normalized = filename.replace(/\\/g, '/').trim();
  const slashIdx = normalized.lastIndexOf('/');
  return slashIdx === -1 ? '' : normalized.slice(0, slashIdx);
}

export function getVaultBasename(filename: string): string {
  const normalized = filename.replace(/\\/g, '/').trim();
  const slashIdx = normalized.lastIndexOf('/');
  return slashIdx === -1 ? normalized : normalized.slice(slashIdx + 1);
}

export function isNestedVaultDoc(filename: string): boolean {
  return getVaultFolder(filename).length > 0;
}

export function categorizeVaultDocs(docs: VaultDocument[]): CategorizedVaultDoc[] {
  const mapped = docs.map((doc): CategorizedVaultDoc => {
    const folder = getVaultFolder(doc.filename);
    const basename = getVaultBasename(doc.filename);
    const primaryMeta = folder === '' ? PRIMARY_CATEGORIES[basename.toLowerCase()] : undefined;

    return {
      doc: primaryMeta && !doc.description
        ? { ...doc, description: primaryMeta.description }
        : doc,
      categoryLabel: primaryMeta?.label ?? formatHumanCategoryLabel(folder, basename),
      folderLabel: folder === '' ? 'Memory (Root)' : `Memory/${folder}`,
      fileLabel: basename,
      isPrimaryCategory: Boolean(primaryMeta),
      isReadOnly: folder.length > 0,
    };
  });

  return mapped.sort((a, b) => {
    if (a.isPrimaryCategory && b.isPrimaryCategory) {
      const orderA = PRIMARY_CATEGORIES[a.fileLabel.toLowerCase()]?.order ?? 99;
      const orderB = PRIMARY_CATEGORIES[b.fileLabel.toLowerCase()]?.order ?? 99;
      return orderA - orderB;
    }
    if (a.isPrimaryCategory) return -1;
    if (b.isPrimaryCategory) return 1;
    return a.doc.filename.localeCompare(b.doc.filename);
  });
}

export function parseVaultDocumentItems(
  content: string,
  filename: string
): ParsedVaultDoc {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const sections: string[] = [];
  const items: VaultItem[] = [];
  const isProfileDoc = getVaultBasename(filename).toLowerCase() === 'profile.md';

  let currentSection = 'General';
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const headingMatch = trimmed.match(/^##\s+(.+?)\s*$/);
    if (headingMatch) {
      currentSection = headingMatch[1];
      if (!shouldExcludeSection(isProfileDoc, currentSection) && !sections.includes(currentSection)) {
        sections.push(currentSection);
      }
      continue;
    }

    if (shouldExcludeSection(isProfileDoc, currentSection)) continue;
    const item = parseBulletLine(trimmed, currentSection, i);
    if (item) {
      if (!sections.includes(currentSection)) sections.push(currentSection);
      items.push(item);
    }
  }

  return { sections, items };
}

export function addVaultDocumentItem(
  content: string,
  section: string,
  key: string,
  value: string
): string {
  const cleanSection = section.trim() || 'General';
  const formattedLine = formatVaultBullet(key, value);
  const lines = content.trim() ? content.replace(/\r\n/g, '\n').split('\n') : [];

  const sectionIdx = findSectionHeaderIndex(lines, cleanSection);
  if (sectionIdx === -1) {
    const base = lines.length > 0 ? `${lines.join('\n').trimEnd()}\n\n` : '';
    return `${base}## ${cleanSection}\n${formattedLine}\n`;
  }

  const insertAt = findSectionEndIndex(lines, sectionIdx);
  const nextLines = [...lines];
  nextLines.splice(insertAt, 0, formattedLine);
  return `${nextLines.join('\n').trimEnd()}\n`;
}

export function updateVaultDocumentItem(
  content: string,
  lineIndex: number,
  key: string,
  value: string
): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return content;

  lines[lineIndex] = formatVaultBullet(key, value);
  return `${lines.join('\n').trimEnd()}\n`;
}

export function removeVaultDocumentItem(content: string, lineIndex: number): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return content;

  lines.splice(lineIndex, 1);
  return `${lines.join('\n').trimEnd()}\n`;
}

function formatHumanCategoryLabel(folder: string, basename: string): string {
  const cleanName = basename
    .replace(/\.md$/i, '')
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ');
  if (!folder) return cleanName;
  const cleanFolder = folder[0].toUpperCase() + folder.slice(1);
  return `${cleanFolder} · ${cleanName}`;
}

function shouldExcludeSection(isProfileDoc: boolean, section: string): boolean {
  return isProfileDoc && PROFILE_EXCLUDED_SECTIONS.has(section.trim().toLowerCase());
}

function parseBulletLine(
  trimmedLine: string,
  section: string,
  lineIndex: number
): VaultItem | null {
  if (!trimmedLine || trimmedLine.startsWith('<!--') || trimmedLine.startsWith('#')) {
    return null;
  }
  const bulletMatch = trimmedLine.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
  if (!bulletMatch) return null;

  const body = bulletMatch[1].trim();
  const colonIdx = body.indexOf(':');
  if (colonIdx > 0 && colonIdx < 45) {
    return {
      id: `line-${lineIndex}`,
      section,
      key: body.slice(0, colonIdx).trim(),
      value: body.slice(colonIdx + 1).trim(),
      lineIndex,
    };
  }
  return {
    id: `line-${lineIndex}`,
    section,
    key: '',
    value: body,
    lineIndex,
  };
}

function formatVaultBullet(key: string, value: string): string {
  const cleanKey = key.trim();
  const cleanVal = value.trim();
  return cleanKey ? `- ${cleanKey}: ${cleanVal}` : `- ${cleanVal}`;
}

function findSectionHeaderIndex(lines: string[], targetSection: string): number {
  const needle = targetSection.trim().toLowerCase();
  return lines.findIndex((line) => {
    const m = line.trim().match(/^##\s+(.+?)\s*$/);
    return m !== null && m[1].trim().toLowerCase() === needle;
  });
}

function findSectionEndIndex(lines: string[], headerIndex: number): number {
  let lastNonEmpty = headerIndex + 1;
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i].trim())) {
      return lastNonEmpty;
    }
    if (lines[i].trim() !== '' && !lines[i].trim().startsWith('<!--')) {
      lastNonEmpty = i + 1;
    }
  }
  return lastNonEmpty;
}
