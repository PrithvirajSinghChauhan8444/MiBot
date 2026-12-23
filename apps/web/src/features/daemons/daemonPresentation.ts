import {
  Cable,
  Cpu,
  Database,
  ListOrdered,
  Mail,
  CalendarClock,
} from 'lucide-react';
import type React from 'react';
import type { DaemonInfo } from '../../types/daemons';

const DAEMON_LABELS: Record<string, string> = {
  'gmail-watcher': 'Gmail Watcher',
  'scheduler-daemon': 'Scheduler Daemon',
  'py-bridge-pipe': 'Python Bridge',
  'session-governor': 'Session Governor',
  'priority-queue': 'Priority Queue',
};

export type DaemonIconComponent = React.ComponentType<{
  className?: string;
  strokeWidth?: number;
}>;

const DAEMON_ICONS: Record<string, DaemonIconComponent> = {
  'gmail-watcher': Mail,
  'scheduler-daemon': CalendarClock,
  'py-bridge-pipe': Cable,
  'session-governor': Database,
  'priority-queue': ListOrdered,
};

const DAEMON_ORDER = Object.keys(DAEMON_LABELS);

export function getDaemonIcon(name: string): DaemonIconComponent {
  return DAEMON_ICONS[name] ?? Cpu;
}

export type DaemonBadgeTone = 'neutral' | 'emerald' | 'amber' | 'rose';

export function formatDaemonName(name: string): string {
  const known = DAEMON_LABELS[name];
  if (known) return known;
  return name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatDaemonState(state: string): string {
  const trimmed = state.trim();
  if (!trimmed) return 'Unknown';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

export function daemonBadgeTone(daemon: DaemonInfo): DaemonBadgeTone {
  if (daemon.active) return 'emerald';
  const state = daemon.state.toUpperCase();
  if (state === 'STOPPED') return 'rose';
  if (state === 'DISABLED' || state === 'STANDALONE') return 'amber';
  return 'neutral';
}

export function sortDaemons(daemons: DaemonInfo[]): DaemonInfo[] {
  return [...daemons].sort((a, b) => {
    const aOrder = DAEMON_ORDER.indexOf(a.name);
    const bOrder = DAEMON_ORDER.indexOf(b.name);
    if (aOrder !== -1 || bOrder !== -1) {
      if (aOrder === -1) return 1;
      if (bOrder === -1) return -1;
      return aOrder - bOrder;
    }
    return a.name.localeCompare(b.name);
  });
}
