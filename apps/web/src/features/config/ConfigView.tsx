import React, { useEffect, useRef, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { ConfigTab } from '../../types/navigation';
import { AccountsPanel } from './AccountsPanel';
import { AvatarSettingsPanel } from './AvatarSettingsPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { SafetyPoliciesPanel } from './SafetyPoliciesPanel';
import { WebAuthTokenCard } from './WebAuthTokenCard';

const TABS: { id: ConfigTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'avatars', label: 'Agent Avatars' },
  { id: 'models', label: 'AI Models' },
  { id: 'safety', label: 'Safety & Approvals' },
  { id: 'accounts', label: 'Accounts' },
];

export const ConfigView: React.FC = () => {
  const {
    config,
    updateConfig,
    configTab,
    setConfigTab,
    personas,
    activePersona,
    setActivePersona,
  } = useWorkspace();

  const [userNameInput, setUserNameInput] = useState(config.userName);
  const [userHandleInput, setUserHandleInput] = useState(config.userHandle);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setUserNameInput(config.userName);
  }, [config.userName]);

  useEffect(() => {
    setUserHandleInput(config.userHandle);
  }, [config.userHandle]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const scheduleProfilePatch = (patch: { userName?: string; userHandle?: string }) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      updateConfig(patch);
    }, 350);
  };

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#F8F9FB] px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[#12151C]">
            Configuration
          </h1>
          <p className="mt-1 text-sm text-[#545B68]">
            Personalize Me2’s name, AI providers, safety approval rules, and connected everyday services.
          </p>
        </header>

        <nav
          aria-label="Configuration sections"
          className="mt-5 flex flex-wrap gap-1.5 border-b border-[#E5E8EE] pb-3"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setConfigTab(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                configTab === tab.id
                  ? 'bg-[#14171F] text-white'
                  : 'bg-white border border-[#E5E8EE] text-[#545B68] hover:text-[#12151C]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="mt-6">
          {configTab === 'general' && (
            <div className="space-y-5">
              <Card className="bg-white">
                <h2 className="text-sm font-semibold text-[#12151C]">
                  Your Profile
                </h2>
                <p className="mt-1 text-xs text-[#545B68]">
                  Used for your daily welcome greeting and personalized assistant drafts.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="cfg-user-name"
                      className="block text-xs font-medium text-[#545B68]"
                    >
                      Display name
                    </label>
                    <input
                      id="cfg-user-name"
                      type="text"
                      value={userNameInput}
                      onChange={(e) => {
                        const next = e.target.value;
                        setUserNameInput(next);
                        scheduleProfilePatch({ userName: next });
                      }}
                      onBlur={() => {
                        if (userNameInput !== config.userName) {
                          updateConfig({ userName: userNameInput });
                        }
                      }}
                      className="mt-1.5 h-9 w-full rounded-xl border border-[#E5E8EE] bg-[#F8F9FB] px-3 text-sm text-[#12151C] focus:border-[#B9C1D0] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cfg-user-handle"
                      className="block text-xs font-medium text-[#545B68]"
                    >
                      Workspace label
                    </label>
                    <input
                      id="cfg-user-handle"
                      type="text"
                      value={userHandleInput}
                      onChange={(e) => {
                        const next = e.target.value;
                        setUserHandleInput(next);
                        scheduleProfilePatch({ userHandle: next });
                      }}
                      onBlur={() => {
                        if (userHandleInput !== config.userHandle) {
                          updateConfig({ userHandle: userHandleInput });
                        }
                      }}
                      className="mt-1.5 h-9 w-full rounded-xl border border-[#E5E8EE] bg-[#F8F9FB] px-3 text-sm text-[#12151C] focus:border-[#B9C1D0] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </Card>

              <Card className="flex flex-wrap items-center justify-between gap-4 bg-white">
                <div>
                  <h2 className="text-sm font-semibold text-[#12151C]">
                    Proactive Inbox Watcher
                  </h2>
                  <p className="mt-1 text-xs text-[#545B68]">
                    Quietly spot urgent bills, deadlines, and replies in the background without interrupting you.
                  </p>
                </div>
                <Switch
                  checked={config.proactiveMailWatcher}
                  onChange={(checked) =>
                    updateConfig({ proactiveMailWatcher: checked })
                  }
                  label="Toggle proactive inbox watcher"
                />
              </Card>

              <WebAuthTokenCard />

              {personas.length > 0 && (
                <Card className="bg-white">
                  <h2 className="text-sm font-semibold text-[#12151C]">
                    Assistant Persona
                  </h2>
                  <p className="mt-1 text-xs text-[#545B68]">
                    Switch Me2’s live conversational tone and persona immediately for the next turn.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {personas.map((persona) => {
                      const selected = persona.id === activePersona;
                      return (
                        <button
                          key={persona.id}
                          type="button"
                          onClick={() => setActivePersona(persona.id)}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#14171F] bg-[#14171F] text-white'
                              : 'border-[#E5E8EE] bg-[#F8F9FB] text-[#12151C] hover:border-[#CFD5E0]'
                          }`}
                        >
                          <div className="font-semibold">{persona.name}</div>
                          {persona.description && (
                            <div
                              className={`mt-0.5 text-[11px] ${
                                selected ? 'text-white/75' : 'text-[#545B68]'
                              }`}
                            >
                              {persona.description}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </Card>
              )}
            </div>
          )}

          {configTab === 'avatars' && <AvatarSettingsPanel />}
          {configTab === 'models' && <ModelSettingsPanel />}
          {configTab === 'safety' && <SafetyPoliciesPanel />}
          {configTab === 'accounts' && <AccountsPanel />}
        </div>
      </div>
    </section>
  );
};
