export interface ProfileEmailEntry {
  id: string;
  label: string;
  email: string;
  provider: string;
  note: string;
}

export interface ProfilePreferenceEntry {
  id: string;
  key: string;
  value: string;
}

export interface UserProfileData {
  name: string;
  timezone: string;
  roleFocus: string;
  communicationStyle: string;
  emails: ProfileEmailEntry[];
  preferences: ProfilePreferenceEntry[];
}

interface MarkdownSection {
  heading: string | null;
  lines: string[];
}

const IDENTITY_KEYS = {
  name: 'Name',
  timezone: 'Timezone',
} as const;

const STYLE_KEYS = {
  communicationStyle: 'Communication Style',
  roleFocus: 'Role & Focus',
} as const;

const STARTER_PROFILE_TEMPLATE = `# User Profile

## Identity
- Name: User
- Timezone: Asia/Kolkata

## Personality and Work Style
- Communication Style: Natural, plain-spoken, and collaborative.
- Role & Focus: Personal assistant & local PC workflow partner.

## Connected Accounts

## Preferences and Rules
`;

export function parseProfileMarkdown(markdown: string): UserProfileData {
  const sections = splitMarkdownSections(markdown);
  const identityLines = findLinesByHeading(sections, ['identity', 'profile']);
  const styleLines = findLinesByHeading(sections, ['personality and work style', 'work style']);
  const accountLines = findLinesByHeading(sections, ['connected accounts', 'accounts']);
  const prefLines = findLinesByHeading(sections, ['preferences and rules', 'preferences', 'rules']);

  return {
    name: extractBulletValue(identityLines, 'name') || extractBulletValue(sections[0]?.lines ?? [], 'name'),
    timezone: extractBulletValue(identityLines, 'timezone') || extractBulletValue(sections[0]?.lines ?? [], 'timezone'),
    communicationStyle: extractBulletValue(styleLines, 'communication style'),
    roleFocus: extractBulletValue(styleLines, 'role & focus') || extractBulletValue(identityLines, 'role & focus'),
    emails: parseAccountBullets(accountLines),
    preferences: parsePreferenceBullets(prefLines),
  };
}

export function applyProfileUpdatesToMarkdown(
  existingMarkdown: string,
  updates: UserProfileData
): string {
  const source = existingMarkdown.trim() ? existingMarkdown : STARTER_PROFILE_TEMPLATE;
  const sections = splitMarkdownSections(source);

  const identityIdx = ensureSectionIndex(sections, ['identity', 'profile'], 'Identity');
  sections[identityIdx].lines = upsertKeyedBullets(sections[identityIdx].lines, [
    { key: IDENTITY_KEYS.name, value: updates.name },
    { key: IDENTITY_KEYS.timezone, value: updates.timezone },
  ]);

  const styleIdx = ensureSectionIndex(
    sections,
    ['personality and work style', 'work style'],
    'Personality and Work Style'
  );
  sections[styleIdx].lines = upsertKeyedBullets(sections[styleIdx].lines, [
    { key: STYLE_KEYS.communicationStyle, value: updates.communicationStyle },
    { key: STYLE_KEYS.roleFocus, value: updates.roleFocus },
  ]);

  const accountsIdx = ensureSectionIndex(sections, ['connected accounts', 'accounts'], 'Connected Accounts');
  sections[accountsIdx].lines = updates.emails
    .filter((entry) => entry.email.trim().length > 0)
    .map(formatAccountBullet);

  const prefsIdx = ensureSectionIndex(
    sections,
    ['preferences and rules', 'preferences', 'rules'],
    'Preferences and Rules'
  );
  sections[prefsIdx].lines = updates.preferences
    .filter((entry) => entry.value.trim().length > 0)
    .map(formatPreferenceBullet);

  return joinMarkdownSections(sections);
}

function splitMarkdownSections(markdown: string): MarkdownSection[] {
  const sections: MarkdownSection[] = [{ heading: null, lines: [] }];
  for (const rawLine of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const headingMatch = rawLine.match(/^##\s+(.+?)\s*$/);
    if (headingMatch) {
      sections.push({ heading: headingMatch[1], lines: [] });
      continue;
    }
    sections[sections.length - 1].lines.push(rawLine);
  }
  return sections;
}

function joinMarkdownSections(sections: MarkdownSection[]): string {
  const blocks: string[] = [];
  for (const section of sections) {
    const trimmedLines = trimOuterBlankLines(section.lines);
    if (section.heading === null) {
      if (trimmedLines.length > 0) {
        blocks.push(trimmedLines.join('\n'));
      }
      continue;
    }
    blocks.push([`## ${section.heading}`, ...trimmedLines].join('\n'));
  }
  return `${blocks.join('\n\n').trim()}\n`;
}

function trimOuterBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start += 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(start, end);
}

function findLinesByHeading(sections: MarkdownSection[], aliases: string[]): string[] {
  const match = sections.find(
    (s) => s.heading !== null && aliases.includes(s.heading.trim().toLowerCase())
  );
  return match ? match.lines : [];
}

function ensureSectionIndex(
  sections: MarkdownSection[],
  aliases: string[],
  defaultHeading: string
): number {
  const existingIdx = sections.findIndex(
    (s) => s.heading !== null && aliases.includes(s.heading.trim().toLowerCase())
  );
  if (existingIdx !== -1) return existingIdx;
  sections.push({ heading: defaultHeading, lines: [] });
  return sections.length - 1;
}

function extractBulletValue(lines: string[], targetKey: string): string {
  const needle = targetKey.toLowerCase();
  for (const line of lines) {
    const match = line.match(/^\s*[-*•]\s*([^:]+?)\s*:\s*(.*)$/);
    if (match && match[1].trim().toLowerCase() === needle) {
      return match[2].trim();
    }
  }
  return '';
}

function upsertKeyedBullets(
  lines: string[],
  entries: { key: string; value: string }[]
): string[] {
  const remaining = [...lines];
  for (const { key, value } of entries) {
    const cleanVal = value.trim();
    const needle = key.toLowerCase();
    const idx = remaining.findIndex((line) => {
      const m = line.match(/^\s*[-*•]\s*([^:]+?)\s*:/);
      return m !== null && m[1].trim().toLowerCase() === needle;
    });
    if (!cleanVal) {
      if (idx !== -1) remaining.splice(idx, 1);
      continue;
    }
    const formatted = `- ${key}: ${cleanVal}`;
    if (idx !== -1) {
      remaining[idx] = formatted;
    } else {
      remaining.push(formatted);
    }
  }
  return remaining;
}

function parseAccountBullets(lines: string[]): ProfileEmailEntry[] {
  const results: ProfileEmailEntry[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const parsed = parseSingleAccountBullet(lines[i], i);
    if (parsed) results.push(parsed);
  }
  return results;
}

function parseSingleAccountBullet(line: string, index: number): ProfileEmailEntry | null {
  const stripped = line.replace(/^\s*[-*•]\s*/, '').trim();
  if (!stripped || stripped.startsWith('<!--')) return null;

  // Format: [alias] email (provider) — note
  const bracketMatch = stripped.match(
    /^\[([^\]]+)\]\s+(\S+@\S+)(?:\s+\(([^)]+)\))?(?:\s+[—-]\s+(.+))?$/
  );
  if (bracketMatch) {
    return {
      id: `email-${index}`,
      label: bracketMatch[1].trim(),
      email: bracketMatch[2].trim(),
      provider: (bracketMatch[3] ?? 'google').trim(),
      note: (bracketMatch[4] ?? '').trim(),
    };
  }

  // Format: Label: email (note)
  const labeledMatch = stripped.match(/^([^:]+?)\s*:\s*(\S+@\S+)(?:\s+\(([^)]+)\))?$/);
  if (labeledMatch) {
    return {
      id: `email-${index}`,
      label: labeledMatch[1].trim(),
      email: labeledMatch[2].trim(),
      provider: 'google',
      note: (labeledMatch[3] ?? '').trim(),
    };
  }

  const emailOnly = stripped.match(/(\S+@\S+)/);
  if (!emailOnly) return null;

  return {
    id: `email-${index}`,
    label: 'primary',
    email: emailOnly[1],
    provider: 'google',
    note: '',
  };
}

function formatAccountBullet(entry: ProfileEmailEntry): string {
  const label = entry.label.trim() || 'primary';
  const email = entry.email.trim();
  const provider = entry.provider.trim() || 'google';
  const note = entry.note.trim();
  return note
    ? `- [${label}] ${email} (${provider}) — ${note}`
    : `- [${label}] ${email} (${provider})`;
}

function parsePreferenceBullets(lines: string[]): ProfilePreferenceEntry[] {
  const entries: ProfilePreferenceEntry[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].replace(/^\s*[-*•]\s*/, '').trim();
    if (!raw || raw.startsWith('<!--')) continue;
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0 && colonIdx < 40) {
      entries.push({
        id: `pref-${i}`,
        key: raw.slice(0, colonIdx).trim(),
        value: raw.slice(colonIdx + 1).trim(),
      });
    } else {
      entries.push({ id: `pref-${i}`, key: '', value: raw });
    }
  }
  return entries;
}

function formatPreferenceBullet(entry: ProfilePreferenceEntry): string {
  const cleanKey = entry.key.trim();
  const cleanVal = entry.value.trim();
  return cleanKey ? `- ${cleanKey}: ${cleanVal}` : `- ${cleanVal}`;
}
