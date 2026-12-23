import type { HelperId, SpecialistHelper } from '../types/agent';

export const SPECIALIST_HELPERS: SpecialistHelper[] = [
  {
    id: 'auto',
    handle: '@me2',
    name: 'Smart Planner',
    shortLabel: 'Auto',
    tagline: 'Automatically picks and coordinates the right helpers',
    description:
      'Breaks everyday requests into clear steps and brings in the right specialists without you having to choose.',
    accentBg: 'bg-[var(--route-accent-soft)]',
    accentText: 'text-[var(--route-accent-ink)]',
    accentDot: 'bg-[var(--route-accent)]',
    enabled: true,
    model: 'google:gemini-2.5-flash',
    sampleTasks: [
      'Check my morning emails, list today’s priorities, and block focus time',
      'Find the latest electric bill PDF and add its due date to my calendar',
    ],
  },
  {
    id: 'productivity',
    handle: '@productivity',
    name: 'Inbox & Schedule',
    shortLabel: 'Inbox',
    tagline: 'Gmail triage, reply drafts, Calendar events & Tasks',
    description:
      'Reads unread mail, spots upcoming deadlines, drafts polite replies for your review, and manages your schedule.',
    accentBg: 'bg-[#122234]',
    accentText: 'text-[#7DB8F0]',
    accentDot: 'bg-[#2E2E2E]',
    enabled: true,
    model: 'google:gemini-3.5-flash-lite',
    sampleTasks: [
      'Summarize unread emails from today and draft replies to urgent ones',
      'Schedule a 30-minute dentist reminder for next Tuesday at 10 AM',
    ],
  },
  {
    id: 'research',
    handle: '@research',
    name: 'Web & Research',
    shortLabel: 'Research',
    tagline: 'Live web answers, comparisons & source summaries',
    description:
      'Searches the live web, reads long articles or guides, and gives you clear, cited takeaways.',
    accentBg: 'bg-[#10231C]',
    accentText: 'text-[#5FD3A4]',
    accentDot: 'bg-[#54C79A]',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'Compare the best train or flight options for this weekend',
      'Summarize the main points of this warranty PDF vs online return policy',
    ],
  },
  {
    id: 'browser',
    handle: '@browser',
    name: 'Web Errands',
    shortLabel: 'Browser',
    tagline: 'Fills web forms, checks portals & captures snapshots',
    description:
      'Opens real web pages on your behalf to check order statuses, fill repetitive forms, or save snapshots.',
    accentBg: 'bg-[#2A2011]',
    accentText: 'text-[#F0B860]',
    accentDot: 'bg-[#E8A23C]',
    enabled: true,
    model: 'google:gemini-2.5-flash',
    sampleTasks: [
      'Check the portal for my submitted reimbursement status and take a screenshot',
      'Look up tonight’s movie showtimes nearby and hold the link',
    ],
  },
  {
    id: 'system',
    handle: '@system',
    name: 'Files & Desktop',
    shortLabel: 'Files',
    tagline: 'Organize folders, read PDFs/sheets & manage local files',
    description:
      'Finds messy files in Downloads, reads PDFs/Word docs/spreadsheets, transcribes voice notes, and tidies folders safely.',
    accentBg: 'bg-[#1A1730]',
    accentText: 'text-[#B9A8FF]',
    accentDot: 'bg-[#9B86FF]',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'Sort my Downloads folder by document type and show me what can be archived',
      'Read the PDF invoice I just saved and extract the total and due date',
    ],
  },
  {
    id: 'memory',
    handle: '@memory',
    name: 'Memory Vault',
    shortLabel: 'Memory',
    tagline: 'Remembers your preferences, contacts & recurring rules',
    description:
      'Keeps your personal preferences—like which email account is for work vs. personal—so you never repeat yourself.',
    accentBg: 'bg-[#2A1520]',
    accentText: 'text-[#F48FB9]',
    accentDot: 'bg-[#E87BA9]',
    enabled: true,
    model: 'google:gemini-3.5-flash-lite',
    sampleTasks: [
      'Remember that I prefer morning meetings before 11:30 AM',
      'Show what preferences you currently remember about my accounts',
    ],
  },
  {
    id: 'curiosity',
    handle: '@curiosity',
    name: 'Proactive Discovery',
    shortLabel: 'Discovery',
    tagline: 'Learns your daily setup & suggests helpful shortcuts',
    description:
      'Quietly notices your frequent folders, apps, and routines so Me2 adapts smoothly to how you actually use your computer.',
    accentBg: 'bg-[#1C1C1C]',
    accentText: 'text-[#7FC5D6]',
    accentDot: 'bg-[#6AB7CC]',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'Audit my frequent desktop folders and suggest one-click cleanup routines',
    ],
  },
  {
    id: 'github',
    handle: '@github',
    name: 'GitHub & Repos',
    shortLabel: 'GitHub',
    tagline: 'Inspects repos, PRs, issues, and CI runs',
    description:
      'Checks pull requests, issues, diffs, and workflow statuses across your connected repositories.',
    accentBg: 'bg-[#222222]',
    accentText: 'text-[#F5F5F5]',
    accentDot: 'bg-[#8F9AAC]',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'List open pull requests and summarize any failing checks',
    ],
  },
  {
    id: 'config',
    handle: '@config',
    name: 'Settings & Config',
    shortLabel: 'Config',
    tagline: 'Inspects and updates Me2 configuration and safety rules',
    description:
      'Helps inspect or adjust system configuration, agent models, and safety policies.',
    accentBg: 'bg-[#1A1730]',
    accentText: 'text-[#B9A8FF]',
    accentDot: 'bg-[#A58BFF]',
    enabled: true,
    model: 'google:gemini-3.5-flash-lite',
    sampleTasks: [
      'Show which models and safety policies are currently active',
    ],
  },
  {
    id: 'summarizer',
    handle: '@summarizer',
    name: 'Daily Briefings',
    shortLabel: 'Briefings',
    tagline: 'Turns long threads, docs & recordings into crisp summaries',
    description:
      'Distills multi-step updates, long email chains, or audio recordings into concise bullet points and clear next steps.',
    accentBg: 'bg-[#1F1F1F]',
    accentText: 'text-[#C8C8C8]',
    accentDot: 'bg-[#A2A2A2]',
    enabled: true,
    model: 'google:gemini-3.5-flash-lite',
    sampleTasks: [
      'Give me a 60-second evening wrap-up of everything handled today',
    ],
  },
];

export const HELPER_MAP: Record<HelperId, SpecialistHelper> = SPECIALIST_HELPERS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<HelperId, SpecialistHelper>
);
