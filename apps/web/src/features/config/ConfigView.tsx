import React from 'react';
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

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-surface-subtle px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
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
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-hover"
          >
            Open Mascot Lab →
          </a>
        </header>

        <nav
          aria-label="Configuration sections"
          className="mt-5 flex flex-wrap gap-1.5 border-b border-line pb-3"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setConfigTab(tab.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                configTab === tab.id
                  ? 'bg-[var(--route-accent)] text-white'
                  : 'bg-surface border border-line text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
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
