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
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#161616] px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
            Setup &amp; Configuration
          </h1>
          <p className="mt-1 text-sm text-[#C4C4C4]">
            Set up your profile, emails, and preferences alongside Me2’s AI models and safety rules.
          </p>
        </header>

        <nav
          aria-label="Configuration sections"
          className="mt-5 flex flex-wrap gap-1.5 border-b border-[#333333] pb-3"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setConfigTab(tab.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                configTab === tab.id
                  ? 'bg-[var(--route-accent)] text-white'
                  : 'bg-[#181818] border border-[#333333] text-[#C4C4C4] hover:text-[#F5F5F5]'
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
