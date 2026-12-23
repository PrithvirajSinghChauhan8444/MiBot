import type { HelperId } from '../../types/agent';

/**
 * Bot accents double as the mascot body color and the composer accent applied
 * to the input box when that bot is selected.
 */
export const BOT_ACCENTS: Record<HelperId, string> = {
  auto: '#F0A23C',
  productivity: '#2EC4A6',
  system: '#A4D63C',
  research: '#6C8CFF',
  browser: '#FF7E6B',
  memory: '#F48FB9',
  curiosity: '#6AB7CC',
  github: '#B8C0CC',
  config: '#A58BFF',
  summarizer: '#D4D4D4',
};

/** Bots available in the composer card deck (the active one moves to the
 * top-left corner and the rest stay stacked at the top-right). */
export const COMPOSER_BOT_IDS: HelperId[] = [
  'auto',
  'productivity',
  'system',
  'research',
  'browser',
];

export function getBotAccent(helperId: HelperId): string {
  return BOT_ACCENTS[helperId] ?? BOT_ACCENTS.auto;
}

const BOT_PLACEHOLDERS: Record<HelperId, string> = {
  auto: 'Ask Me2 to handle a daily task...',
  productivity: 'Ask Inbox to triage mail or schedule something...',
  system: 'Ask Files to organize, read, or extract something...',
  research: 'Ask Research to look up or compare anything...',
  browser: 'Ask Browser to check a portal or fill a form...',
  memory: 'Ask Memory to save or recall a preference...',
  curiosity: 'Ask Discovery to spot a routine or shortcut...',
  github: 'Ask GitHub to inspect a repo, PR, or CI run...',
  config: 'Ask Config to inspect or tune assistant settings...',
  summarizer: 'Ask Briefings to summarize a thread or recording...',
};

export function getBotPlaceholder(helperId: HelperId): string {
  return BOT_PLACEHOLDERS[helperId] ?? BOT_PLACEHOLDERS.auto;
}
