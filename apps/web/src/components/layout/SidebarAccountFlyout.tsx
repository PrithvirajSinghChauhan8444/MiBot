import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT, SPRING_SNAPPY } from '../../lib/motion';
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
  onSelectTab: (tab: ConfigTab, triggerElement?: HTMLElement | null) => void;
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
}) => {
  const isConfigActive = showActiveRoute && activeRoute === 'config';
  const { themePreference, setThemePreference } = useThemeMode();
  const prefersReducedMotion = useReducedMotion();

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
                onClick={(event) =>
                  setThemePreference(option.id, event.currentTarget)
                }
                className="me2-sidebar__theme-btn me2-pressable"
              >
                {active && (
                  <motion.span
                    layoutId="me2-sidebar-theme-pill"
                    aria-hidden="true"
                    className="me2-sidebar__theme-pill"
                    transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                  />
                )}
                <span className="me2-sidebar__theme-btn__content">
                  <motion.span
                    aria-hidden="true"
                    className="inline-flex"
                    initial={false}
                    animate={{
                      scale: active ? 1.12 : 1,
                      rotate: active ? 0 : -8,
                    }}
                    transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
                  >
                    <Icon className="h-3 w-3" aria-hidden={true} />
                  </motion.span>
                  <span>{option.label}</span>
                </span>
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
              onClick={(event) => onSelectTab(tab.id, event.currentTarget)}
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
