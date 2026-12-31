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
  computer_use: '#5BB8FF',
  telegram_personal: '#2AABEE',
  config: '#A58BFF',
  summarizer: '#D4D4D4',
};

export function getBotAccent(helperId: HelperId): string {
  return BOT_ACCENTS[helperId] ?? BOT_ACCENTS.auto;
}

const BOT_PLACEHOLDERS: Record<HelperId, string> = {
  auto: 'Ask Boss to handle a daily task...',
  productivity: 'Ask Busy to triage mail or schedule something...',
  system: 'Ask Gremlin to organize, read, or extract something...',
  research: 'Ask Sniff to look up or compare anything...',
  browser: 'Ask Tabby to check a portal or fill a form...',
  memory: 'Ask Brain to save or recall a preference...',
  curiosity: 'Ask Nosy to spot a routine or shortcut...',
  github: 'Ask Hubby to inspect a repo, PR, or CI run...',
  computer_use: 'Ask Clicky to click, type, or inspect the screen...',
  telegram_personal: 'Ask Chatty to triage Telegram chats or draft a reply...',
  config: 'Ask Tweak to inspect or tune assistant settings...',
  summarizer: 'Ask Shorty to summarize a thread or recording...',
};

const BOT_ACTION_HINTS: Record<HelperId, string> = {
  auto: 'to handle a daily task...',
  productivity: 'to triage mail or schedule something...',
  system: 'to organize, read, or extract something...',
  research: 'to look up or compare anything...',
  browser: 'to check a portal or fill a form...',
  memory: 'to save or recall a preference...',
  curiosity: 'to spot a routine or shortcut...',
  github: 'to inspect a repo, PR, or CI run...',
  computer_use: 'to click, type, or inspect the screen...',
  telegram_personal: 'to triage Telegram chats or draft a reply...',
  config: 'to inspect or tune assistant settings...',
  summarizer: 'to summarize a thread or recording...',
};

export function getBotPlaceholder(helperId: HelperId, agentName?: string): string {
  const cleanName = agentName?.trim();
  if (cleanName) {
    const hint = BOT_ACTION_HINTS[helperId] ?? BOT_ACTION_HINTS.auto;
    return `Ask ${cleanName} ${hint}`;
  }
  return BOT_PLACEHOLDERS[helperId] ?? BOT_PLACEHOLDERS.auto;
}
