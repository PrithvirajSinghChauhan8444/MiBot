import type { HelperId } from '../../types/agent';

export interface AgentCardMove {
  name: string;
  cost: number;
  power: string;
  description: string;
}

export interface AgentCardStat {
  label: string;
  value: number;
}

export interface AgentCardData {
  number: string;
  title: string;
  type: string;
  hp: number;
  stage: string;
  rarity: string;
  model: string;
  flavor: string;
  tools: string[];
  moves: AgentCardMove[];
  stats: AgentCardStat[];
  weakness: string;
  resistance: string;
  retreat: string;
}

/**
 * Collector-style metadata for each specialist agent. The copy is flavored
 * like trading cards while the tools and descriptions reflect what each
 * worker actually does in the backend.
 */
export const AGENT_CARDS: Record<HelperId, AgentCardData> = {
  auto: {
    number: '001',
    title: 'The Conductor',
    type: 'Planner',
    hp: 140,
    stage: 'Basic',
    rarity: 'Rare Holo',
    model: 'gemini-2.5-flash',
    flavor: 'Reads the whole request, breaks it into steps, and calls in the right specialists at the right moment.',
    tools: ['manager_plan', 'ask_manager', 'worker_dispatch'],
    moves: [
      {
        name: 'Route Call',
        cost: 1,
        power: '30',
        description: 'Picks the best specialist for the task.',
      },
      {
        name: 'Plan Split',
        cost: 3,
        power: '120',
        description: 'Decomposes a big request into a parallel plan.',
      },
    ],
    stats: [
      { label: 'Coordination', value: 96 },
      { label: 'Speed', value: 78 },
      { label: 'Autonomy', value: 90 },
    ],
    weakness: 'Vague prompts',
    resistance: 'Chaos',
    retreat: '1 click',
  },
  productivity: {
    number: '002',
    title: 'The Inbox Tamer',
    type: 'Inbox',
    hp: 110,
    stage: 'Stage 1',
    rarity: 'Uncommon',
    model: 'gemini-3.5-flash-lite',
    flavor: 'Clears unread mail, spots deadlines, drafts polite replies, and keeps the calendar from ambushing you.',
    tools: ['gmail_list', 'gmail_create_draft', 'calendar_create_event', 'tasks_list'],
    moves: [
      {
        name: 'Triage Storm',
        cost: 1,
        power: '40',
        description: 'Summarizes unread mail and flags what matters.',
      },
      {
        name: 'Schedule Lock',
        cost: 2,
        power: '80',
        description: 'Finds a slot and creates the calendar event.',
      },
    ],
    stats: [
      { label: 'Organization', value: 92 },
      { label: 'Speed', value: 84 },
      { label: 'Autonomy', value: 72 },
    ],
    weakness: 'Inbox zero',
    resistance: 'Meeting spam',
    retreat: '2 clicks',
  },
  system: {
    number: '003',
    title: 'The File Keeper',
    type: 'Files',
    hp: 120,
    stage: 'Stage 1',
    rarity: 'Uncommon Holo',
    model: 'gemini-3.5-flash',
    flavor: 'Tracks down messy downloads, parses PDFs and spreadsheets, and keeps local folders calm and tidy.',
    tools: ['fs_list', 'fs_read', 'fs_organize_batch', 'doc_parse'],
    moves: [
      {
        name: 'Folder Sweep',
        cost: 1,
        power: '50',
        description: 'Groups files by type and finds what can be archived.',
      },
      {
        name: 'Doc Extract',
        cost: 2,
        power: '90',
        description: 'Reads PDFs or sheets and pulls out key fields.',
      },
    ],
    stats: [
      { label: 'Precision', value: 94 },
      { label: 'Speed', value: 74 },
      { label: 'Autonomy', value: 86 },
    ],
    weakness: 'Deleted backups',
    resistance: 'File clutter',
    retreat: '2 clicks',
  },
  research: {
    number: '004',
    title: 'The Fact Finder',
    type: 'Research',
    hp: 100,
    stage: 'Basic',
    rarity: 'Rare',
    model: 'gemini-3.5-flash',
    flavor: 'Searches the live web, reads long guides, and returns clear, cited answers without the filler.',
    tools: ['web_search', 'web_fetch', 'youtube_get_transcript', 'summarize_source'],
    moves: [
      {
        name: 'Deep Search',
        cost: 1,
        power: '40',
        description: 'Scans live sources and compares the strongest options.',
      },
      {
        name: 'Cite Beam',
        cost: 2,
        power: '100',
        description: 'Distills long articles into cited takeaways.',
      },
    ],
    stats: [
      { label: 'Knowledge', value: 95 },
      { label: 'Speed', value: 80 },
      { label: 'Autonomy', value: 70 },
    ],
    weakness: 'Paywalls',
    resistance: 'Hype',
    retreat: '2 clicks',
  },
  browser: {
    number: '005',
    title: 'The Errand Runner',
    type: 'Browser',
    hp: 105,
    stage: 'Stage 1',
    rarity: 'Uncommon Holo',
    model: 'gemini-3.1-flash-lite',
    flavor: 'Opens real pages, checks order statuses, fills repetitive forms, and captures snapshots as proof.',
    tools: ['browser_navigate', 'browser_click', 'browser_type', 'browser_screenshot'],
    moves: [
      {
        name: 'Portal Check',
        cost: 1,
        power: '50',
        description: 'Opens the page and reports the current status.',
      },
      {
        name: 'Form Rush',
        cost: 2,
        power: '90',
        description: 'Fills repetitive fields and captures a snapshot.',
      },
    ],
    stats: [
      { label: 'Reach', value: 88 },
      { label: 'Speed', value: 82 },
      { label: 'Autonomy', value: 76 },
    ],
    weakness: 'CAPTCHAs',
    resistance: 'Long forms',
    retreat: '2 clicks',
  },
  memory: {
    number: '006',
    title: 'The Vault Keeper',
    type: 'Memory',
    hp: 115,
    stage: 'Basic',
    rarity: 'Rare',
    model: 'gemini-3.5-flash-lite',
    flavor: 'Remembers your preferences, contacts, and recurring rules so you never have to repeat yourself.',
    tools: ['vault_write', 'vault_search', 'preference_recall'],
    moves: [
      {
        name: 'Recall',
        cost: 1,
        power: '30',
        description: 'Brings back the preference that fits this moment.',
      },
      {
        name: 'Vault Seal',
        cost: 2,
        power: '60',
        description: 'Stores a new rule for future tasks.',
      },
    ],
    stats: [
      { label: 'Recall', value: 98 },
      { label: 'Speed', value: 72 },
      { label: 'Autonomy', value: 68 },
    ],
    weakness: 'Context reset',
    resistance: 'Repetition',
    retreat: '1 click',
  },
  curiosity: {
    number: '007',
    title: 'The Path Scout',
    type: 'Discovery',
    hp: 95,
    stage: 'Basic',
    rarity: 'Common',
    model: 'gemini-3.1-flash-lite',
    flavor: 'Quietly studies your routines and suggests shortcuts that make the assistant feel native to your desktop.',
    tools: ['curiosity_scan_directories', 'pattern_detect', 'suggest_routine'],
    moves: [
      {
        name: 'Scan Paths',
        cost: 1,
        power: '20',
        description: 'Notices frequently used folders and apps.',
      },
      {
        name: 'Shortcut Idea',
        cost: 1,
        power: '50',
        description: 'Suggests a one-click cleanup or launch routine.',
      },
    ],
    stats: [
      { label: 'Insight', value: 88 },
      { label: 'Speed', value: 76 },
      { label: 'Autonomy', value: 80 },
    ],
    weakness: 'Strict routines',
    resistance: 'Busywork',
    retreat: '1 click',
  },
  github: {
    number: '008',
    title: 'The Repo Ranger',
    type: 'Code',
    hp: 115,
    stage: 'Stage 1',
    rarity: 'Uncommon Holo',
    model: 'gemini-3.1-flash-lite',
    flavor: 'Inspects repos, pull requests, issues, and CI runs so you always know what is ready to merge.',
    tools: ['github_list_repos', 'github_search_code', 'github_list_commits', 'github_get_file_content'],
    moves: [
      {
        name: 'Diff Scan',
        cost: 1,
        power: '40',
        description: 'Summarizes open PRs and failing checks.',
      },
      {
        name: 'Code Search',
        cost: 2,
        power: '90',
        description: 'Finds the file or commit behind a behavior.',
      },
    ],
    stats: [
      { label: 'Precision', value: 90 },
      { label: 'Speed', value: 78 },
      { label: 'Autonomy', value: 74 },
    ],
    weakness: 'Force push',
    resistance: 'Merge conflicts',
    retreat: '2 clicks',
  },
  config: {
    number: '009',
    title: 'The Tuner',
    type: 'Config',
    hp: 90,
    stage: 'Basic',
    rarity: 'Rare',
    model: 'gemini-3.1-flash-lite',
    flavor: 'Inspects models, agents, and safety policies, then adjusts the knobs without breaking the rules.',
    tools: ['config_list_agents', 'config_set_agent_model', 'config_list_tools', 'config_get_system'],
    moves: [
      {
        name: 'Audit',
        cost: 1,
        power: '20',
        description: 'Lists active models, agents, and tool policies.',
      },
      {
        name: 'Retune',
        cost: 2,
        power: '70',
        description: 'Updates a model or tool toggle safely.',
      },
    ],
    stats: [
      { label: 'Control', value: 94 },
      { label: 'Speed', value: 70 },
      { label: 'Autonomy', value: 60 },
    ],
    weakness: 'Bad keys',
    resistance: 'Misconfiguration',
    retreat: '2 clicks',
  },
  summarizer: {
    number: '010',
    title: 'The Briefing Owl',
    type: 'Summary',
    hp: 100,
    stage: 'Basic',
    rarity: 'Common',
    model: 'gemini-3.5-flash-lite',
    flavor: 'Turns long email chains, docs, and recordings into a crisp evening wrap-up with clear next steps.',
    tools: ['summarize_thread', 'doc_parse', 'audio_transcribe'],
    moves: [
      {
        name: 'Digest',
        cost: 1,
        power: '30',
        description: 'Condenses a long thread into key points.',
      },
      {
        name: 'Evening Wrap',
        cost: 2,
        power: '70',
        description: 'Lists everything handled today in 60 seconds.',
      },
    ],
    stats: [
      { label: 'Clarity', value: 96 },
      { label: 'Speed', value: 86 },
      { label: 'Autonomy', value: 66 },
    ],
    weakness: 'Wall of text',
    resistance: 'Noise',
    retreat: '1 click',
  },
};
