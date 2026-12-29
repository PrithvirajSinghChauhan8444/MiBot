import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ConfigTab } from '../../types/navigation';
import { AccountsPanel } from './AccountsPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { ProfileSetupPanel } from './ProfileSetupPanel';
import { SafetyPoliciesPanel } from './SafetyPoliciesPanel';

const TABS: { id: ConfigTab; label: string }[] = [
  { id: 'general', label: 'Profile & Setup' },
  { id: 'accounts', label: 'Emails & Accounts' },
  { id: 'models', label: 'AI Models' },
  { id: 'safety', label: 'Safety & Approvals' },
];

export const ConfigView: React.FC = () => {
  const { configTab, setConfigTab } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="me2-config-page me2-scroll flex-1 overflow-y-auto bg-surface-subtle px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Setup &amp; Configuration
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Set up your profile, emails, and preferences alongside Me2’s AI models and safety rules.
            </p>
          </div>
          <a
            href="/mascot-lab"
            className="me2-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-surface-hover"
          >
            Open Mascot Lab →
          </a>
        </header>

        <nav
          aria-label="Configuration sections"
          className="mt-5 flex flex-wrap gap-1.5 border-b border-line pb-3"
        >
          {TABS.map((tab) => {
            const active = configTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setConfigTab(tab.id)}
                className={`me2-pressable-soft relative isolate rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                  active
                    ? 'border border-transparent text-white'
                    : 'border border-line bg-surface text-ink-secondary hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="me2-config-tab-pill"
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-lg bg-[var(--route-accent)]"
                    transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-6">
          {configTab === 'general' && <ProfileSetupPanel />}
          {configTab === 'accounts' && <AccountsPanel />}
          {configTab === 'models' && <ModelSettingsPanel />}
          {configTab === 'safety' && <SafetyPoliciesPanel />}
        </div>
      </div>
    </section>
  );
};
