import React from 'react';
import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import type { ThemePreference } from '../../state/appearance/themeStorage';
import type { ConfigTab, NavRoute } from '../../types/navigation';
import { ACCOUNT_CONFIG_TABS } from './sidebarConfig';
import { handleFlyoutArrowKeys } from './SidebarMoreFlyout';

const THEME_OPTIONS: {
  id: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Auto', icon: Monitor },
];

interface SidebarAccountFlyoutProps {
  menuId: string;
  panelRef: React.RefObject<HTMLDivElement | null>;
  state?: 'open' | 'closing';
  userName: string;
  userHandle: string;
  safetyLabel: string;
  activeRoute: NavRoute;
  configTab: ConfigTab;
  showActiveRoute: boolean;
  onSelectTab: (tab: ConfigTab) => void;
  onClose: () => void;
}

export const SidebarAccountFlyout: React.FC<SidebarAccountFlyoutProps> = ({
  menuId,
  panelRef,
  state = 'open',
  userName,
  userHandle,
  safetyLabel,
  activeRoute,
  configTab,
  showActiveRoute,
  onSelectTab,
  onClose,
}) => {
  const isConfigActive = showActiveRoute && activeRoute === 'config';
  const { themePreference, setThemePreference } = useThemeMode();

  return (
    <div
      ref={panelRef}
      id={menuId}
      className="me2-sidebar__flyout me2-sidebar__account-flyout"
      data-state={state}
      role="region"
      aria-label="Account and settings"
      onKeyDown={handleFlyoutArrowKeys}
    >
      <div className="me2-sidebar__account-head">
        <div className="me2-sidebar__account-identity">
          <span className="me2-sidebar__account-name">{userName}</span>
          <span className="me2-sidebar__account-meta">
            {safetyLabel} · {userHandle}
          </span>
        </div>
      </div>

      <div className="me2-sidebar__theme-row">
        <span className="me2-sidebar__theme-label">Theme</span>
        <div className="me2-sidebar__theme-pills" role="group" aria-label="Color theme">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = themePreference === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setThemePreference(option.id)}
                className="me2-sidebar__theme-btn"
              >
                <Icon className="h-3 w-3" aria-hidden={true} />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <span className="me2-sidebar__flyout-sep" aria-hidden="true" />

      <nav aria-label="Settings sections" className="me2-sidebar__more-list">
        {ACCOUNT_CONFIG_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isConfigActive && configTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className="me2-sidebar__more-item"
            >
              <Icon
                className="me2-sidebar__more-item-icon"
                strokeWidth={active ? 2.1 : 1.8}
                aria-hidden="true"
              />
              <span className="me2-sidebar__more-item-label">{tab.label}</span>
            </button>
          );
        })}

        <span className="me2-sidebar__flyout-sep" aria-hidden="true" />

        <a
          href="/mascot-lab"
          onClick={onClose}
          className="me2-sidebar__more-item"
        >
          <Palette
            className="me2-sidebar__more-item-icon"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="me2-sidebar__more-item-label">Mascot Lab</span>
        </a>
      </nav>
    </div>
  );
};
