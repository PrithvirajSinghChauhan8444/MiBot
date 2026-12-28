import type React from 'react';
import {
  Activity,
  Bell,
  Brain,
  CalendarDays,
  Cpu,
  FolderArchive,
  Home,
  KeyRound,
  Mail,
  Plug,
  ShieldCheck,
  Sparkles,
  UserCog,
} from 'lucide-react';
import type { ConfigTab, NavRoute } from '../../types/navigation';

export interface NavItemConfig {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: number;
}

export interface AccountTabConfig {
  id: ConfigTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export function buildWorkspaceNavItems(badgeCount: number): NavItemConfig[] {
  return [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'schedule', label: 'Schedule', icon: CalendarDays },
    { id: 'artifacts', label: 'Artifacts & Files', icon: FolderArchive },
    {
      id: 'approvals',
      label: 'Notifications',
      icon: Bell,
      badge: badgeCount > 0 ? badgeCount : undefined,
    },
    { id: 'daemons', label: 'Daemons', icon: Cpu },
  ];
}

export const TOOL_NAV_ITEMS: NavItemConfig[] = [
  { id: 'memory', label: 'Memory Vault', icon: Brain },
  { id: 'helpers', label: 'All Helpers', icon: Sparkles },
  { id: 'integrations', label: 'Connections', icon: Plug },
  { id: 'evals', label: 'Evals', icon: Activity },
];

export const ACCOUNT_CONFIG_TABS: AccountTabConfig[] = [
  { id: 'general', label: 'Profile & Setup', icon: UserCog },
  { id: 'accounts', label: 'Emails & Accounts', icon: Mail },
  { id: 'models', label: 'AI Models', icon: KeyRound },
  { id: 'safety', label: 'Safety & Approvals', icon: ShieldCheck },
];

export function formatSafetyLabel(safetyMode: string): string {
  if (safetyMode === 'supervised') return 'Supervised';
  if (safetyMode === 'read_only') return 'Read-Only';
  return 'Auto-Safe';
}

export function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'ME'
  );
}
