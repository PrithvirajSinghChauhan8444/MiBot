import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Cpu, Mail, ShieldCheck, SlidersHorizontal, User } from 'lucide-react';
import {
  springOrInstant,
  SPRING_LAYOUT,
} from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ConfigTab } from '../../types/navigation';
import '../../styles/workspaceToolsTheme.css';
import './configTheme.css';
import { AccountsPanel } from './AccountsPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { ProfileSetupPanel } from './ProfileSetupPanel';
import { SafetyPoliciesPanel } from './SafetyPoliciesPanel';

const TABS: {
  id: ConfigTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'general', label: 'Profile & Setup', icon: User },
  { id: 'accounts', label: 'Emails & Accounts', icon: Mail },
  { id: 'models', label: 'AI Models', icon: Cpu },
  { id: 'safety', label: 'Safety & Approvals', icon: ShieldCheck },
];

export const ConfigView: React.FC = () => {
  const { configTab, setConfigTab } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="me2-tools-page me2-config-page flex h-full min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-4 lg:px-5 lg:py-4">
      <div className="me2-config-shell">
        <header className="me2-config-header me2-animate-stagger">
          <div className="me2-tools-header__lead">
            <span className="me2-tools-mark" aria-hidden="true">
              <SlidersHorizontal className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="me2-config-title">Configuration</h1>
              <p className="me2-tools-subtitle">
                Profile, accounts, AI models, and safety rules.
              </p>
            </div>
          </div>

          <div className="me2-tools-header__actions">
            <a
              href="/mascot-lab"
              className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
            >
              Open Mascot Lab
            </a>
          </div>
        </header>

        <nav
          role="tablist"
          aria-label="Configuration sections"
          className="me2-config-tabs"
        >
          {TABS.map((tab) => {
            const active = configTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`me2-config-tab-${tab.id}`}
                aria-selected={active}
                aria-controls="me2-config-tabpanel"
                onClick={() => setConfigTab(tab.id)}
                className="me2-config-tab"
                data-active={active}
              >
                {active && (
                  <motion.span
                    layoutId="me2-config-tab-pill"
                    aria-hidden="true"
                    className="me2-config-tab__pill"
                    transition={springOrInstant(
                      prefersReducedMotion,
                      SPRING_LAYOUT
                    )}
                  />
                )}
                <Icon className="me2-config-tab__icon" aria-hidden="true" />
                <span className="me2-config-tab__label">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="me2-config-content me2-scroll">
          <div
            key={configTab}
            id="me2-config-tabpanel"
            role="tabpanel"
            aria-labelledby={`me2-config-tab-${configTab}`}
            className="me2-config-content__inner me2-panel-switch"
          >
            {configTab === 'general' && <ProfileSetupPanel />}
            {configTab === 'accounts' && <AccountsPanel />}
            {configTab === 'models' && <ModelSettingsPanel />}
            {configTab === 'safety' && <SafetyPoliciesPanel />}
          </div>
        </div>
      </div>
    </section>
  );
};
