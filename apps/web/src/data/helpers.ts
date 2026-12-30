import type { HelperId, SpecialistHelper } from '../types/agent';

export const SPECIALIST_HELPERS: SpecialistHelper[] = [
  {
    id: 'auto',
    handle: '@me2',
    name: 'Boss',
    shortLabel: 'Boss',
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
    name: 'Busy',
    shortLabel: 'Busy',
    tagline: 'Gmail triage, reply drafts, Calendar events & Tasks',
    description:
      'Reads unread mail, spots upcoming deadlines, drafts polite replies for your review, and manages your schedule.',
    accentBg: 'bg-sky-soft',
    accentText: 'text-sky-ink',
    accentDot: 'bg-line-strong',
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
    name: 'Sniff',
    shortLabel: 'Sniff',
    tagline: 'Live web answers, comparisons & source summaries',
    description:
      'Searches the live web, reads long articles or guides, and gives you clear, cited takeaways.',
    accentBg: 'bg-emerald-soft',
    accentText: 'text-emerald-ink',
    accentDot: 'bg-emerald-dot',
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
    name: 'Tabby',
    shortLabel: 'Tabby',
    tagline: 'Fills web forms, checks portals & captures snapshots',
    description:
      'Opens real web pages on your behalf to check order statuses, fill repetitive forms, or save snapshots.',
    accentBg: 'bg-amber-soft',
    accentText: 'text-amber-ink',
    accentDot: 'bg-amber-dot',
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
    name: 'Gremlin',
    shortLabel: 'Gremlin',
    tagline: 'Organize folders, read PDFs/sheets & manage local files',
    description:
      'Finds messy files in Downloads, reads PDFs/Word docs/spreadsheets, transcribes voice notes, and tidies folders safely.',
    accentBg: 'bg-violet-soft',
    accentText: 'text-violet-ink',
    accentDot: 'bg-violet-dot',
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
    name: 'Brain',
    shortLabel: 'Brain',
    tagline: 'Remembers your preferences, contacts & recurring rules',
    description:
      'Keeps your personal preferences—like which email account is for work vs. personal—so you never repeat yourself.',
    accentBg: 'bg-pink-soft',
    accentText: 'text-pink-ink',
    accentDot: 'bg-pink-dot',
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
    name: 'Nosy',
    shortLabel: 'Nosy',
    tagline: 'Learns your daily setup & suggests helpful shortcuts',
    description:
      'Quietly notices your frequent folders, apps, and routines so Me2 adapts smoothly to how you actually use your computer.',
    accentBg: 'bg-cyan-soft',
    accentText: 'text-cyan-ink',
    accentDot: 'bg-cyan-dot',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'Audit my frequent desktop folders and suggest one-click cleanup routines',
    ],
  },
  {
    id: 'github',
    handle: '@github',
    name: 'Hubby',
    shortLabel: 'Hubby',
    tagline: 'Inspects repos, PRs, issues, and CI runs',
    description:
      'Checks pull requests, issues, diffs, and workflow statuses across your connected repositories.',
    accentBg: 'bg-surface-muted',
    accentText: 'text-ink',
    accentDot: 'bg-ink-muted',
    enabled: true,
    model: 'google:gemini-3.5-flash',
    sampleTasks: [
      'List open pull requests and summarize any failing checks',
    ],
  },
  {
    id: 'computer_use',
    handle: '@computer_use',
    name: 'Clicky',
    shortLabel: 'Clicky',
    tagline: 'Controls the desktop and phones',
    description:
      'Inspects accessibility trees and screenshots, clicks/taps/types/scrolls, and launches apps on the Linux desktop via agent-desktop and on Android/iOS devices via mobile-mcp, with local Hyprland input fallback and safety approval.',
    accentBg: 'bg-sky-soft',
    accentText: 'text-sky-ink',
    accentDot: 'bg-sky-ink',
    enabled: true,
    model: 'google:gemini-3.1-flash-lite',
    sampleTasks: [
      'Look at my screen and open the app I need, then click the right button',
      'Fill in the visible form fields and verify the result on screen',
      'On my Android phone, open the app and complete this flow, then verify it worked',
    ],
  },
  {
    id: 'telegram_personal',
    handle: '@telegram_personal',
    name: 'Chatty',
    shortLabel: 'Chatty',
    tagline: 'Triages Telegram chats and saves reply drafts',
    description:
      'Reads unread Telegram chats, groups, and channels, searches chat history, transcribes voice notes, and saves reply drafts for you to review and send manually.',
    accentBg: 'bg-sky-soft',
    accentText: 'text-sky-ink',
    accentDot: 'bg-sky-ink',
    enabled: true,
    model: 'google:gemini-3.1-flash-lite',
    sampleTasks: [
      'Summarize my unread Telegram chats and draft replies for the important ones',
      'Search my Telegram chats for the message about the trip plan',
    ],
  },
  {
    id: 'config',
    handle: '@config',
    name: 'Tweak',
    shortLabel: 'Tweak',
    tagline: 'Inspects and updates Me2 configuration and safety rules',
    description:
      'Helps inspect or adjust system configuration, agent models, and safety policies.',
    accentBg: 'bg-violet-soft',
    accentText: 'text-violet-ink',
    accentDot: 'bg-violet-dot',
    enabled: true,
    model: 'google:gemini-3.5-flash-lite',
    sampleTasks: [
      'Show which models and safety policies are currently active',
    ],
  },
  {
    id: 'summarizer',
    handle: '@summarizer',
    name: 'Shorty',
    shortLabel: 'Shorty',
    tagline: 'Turns long threads, docs & recordings into crisp summaries',
    description:
      'Distills multi-step updates, long email chains, or audio recordings into concise bullet points and clear next steps.',
    accentBg: 'bg-surface-muted',
    accentText: 'text-ink-secondary',
    accentDot: 'bg-ink-muted',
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
