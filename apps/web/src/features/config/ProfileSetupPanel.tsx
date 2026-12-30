import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Inbox,
  RotateCcw,
  Save,
} from 'lucide-react';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import { ProfilePreferencesCard } from './ProfilePreferencesCard';
import { ThemeSettingsCard } from './ThemeSettingsCard';
import { WebAuthTokenCard } from './WebAuthTokenCard';
import { buildSetupReadiness } from './setupReadiness';
import { useProfileVault } from './useProfileVault';

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
];

export const ProfileSetupPanel: React.FC = () => {
  const {
    config,
    updateConfig,
    setConfigTab,
    personas,
    activePersona,
    setActivePersona,
  } = useWorkspace();
  const { profileData, saveProfileData } = useProfileVault();

  const [nameInput, setNameInput] = useState(profileData.name);
  const [handleInput, setHandleInput] = useState(config.userHandle);
  const [timezoneInput, setTimezoneInput] = useState(profileData.timezone);
  const [roleFocusInput, setRoleFocusInput] = useState(profileData.roleFocus);
  const [styleInput, setStyleInput] = useState(profileData.communicationStyle);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setNameInput(profileData.name);
    setTimezoneInput(profileData.timezone);
    setRoleFocusInput(profileData.roleFocus);
    setStyleInput(profileData.communicationStyle);
  }, [
    profileData.name,
    profileData.timezone,
    profileData.roleFocus,
    profileData.communicationStyle,
  ]);

  useEffect(() => {
    setHandleInput(config.userHandle);
  }, [config.userHandle]);

  const isIdentityDirty =
    nameInput.trim() !== profileData.name.trim() ||
    handleInput.trim() !== config.userHandle.trim() ||
    timezoneInput.trim() !== profileData.timezone.trim() ||
    roleFocusInput.trim() !== profileData.roleFocus.trim() ||
    styleInput.trim() !== profileData.communicationStyle.trim();

  const handleSaveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHandle = handleInput.trim();
    if (cleanHandle && cleanHandle !== config.userHandle) {
      updateConfig({ userHandle: cleanHandle });
    }
    saveProfileData({
      ...profileData,
      name: nameInput.trim() || 'User',
      timezone: timezoneInput.trim() || config.timezone,
      roleFocus: roleFocusInput.trim(),
      communicationStyle: styleInput.trim(),
    });
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 2000);
  };

  const handleResetIdentity = () => {
    setNameInput(profileData.name);
    setHandleInput(config.userHandle);
    setTimezoneInput(profileData.timezone);
    setRoleFocusInput(profileData.roleFocus);
    setStyleInput(profileData.communicationStyle);
  };

  const checklist = buildSetupReadiness(config, profileData);
  const completedCount = checklist.filter((item) => item.done).length;
  const selectedPersona = personas.find((p) => p.id === activePersona);

  return (
    <div className="me2-config-stack">
      <section className="me2-tools-panel me2-config-readiness">
        <div className="me2-config-readiness__row">
          <div className="me2-config-readiness__lead">
            <h2 className="me2-config-panel-title">Setup readiness</h2>
            <span
              className={`me2-tools-tag ${
                completedCount === checklist.length
                  ? 'me2-tools-tag--emerald'
                  : 'me2-tools-tag--amber'
              }`}
            >
              <span className="tabular-nums">
                {completedCount}/{checklist.length} ready
              </span>
            </span>
          </div>

          <div className="me2-config-checklist">
            {checklist.map((item) => {
              const Icon = item.done ? CheckCircle2 : Circle;
              const content = (
                <>
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                  {item.actionTab && (
                    <ChevronRight
                      className="me2-config-check__arrow"
                      aria-hidden="true"
                    />
                  )}
                </>
              );
              if (item.actionTab) {
                const actionTab = item.actionTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-done={item.done}
                    data-actionable="true"
                    onClick={() => setConfigTab(actionTab)}
                    className="me2-config-check"
                  >
                    {content}
                  </button>
                );
              }
              return (
                <span
                  key={item.id}
                  data-done={item.done}
                  className="me2-config-check"
                >
                  {content}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <div className="me2-config-profile-grid">
        <div className="me2-config-column">
          <section className="me2-tools-panel">
            <form onSubmit={handleSaveIdentity}>
              <div className="me2-config-panel-head">
                <div>
                  <h2 className="me2-config-panel-title">
                    Your identity &amp; basics
                  </h2>
                  <p className="me2-config-panel-desc">
                    Used for greetings, schedules, and context.
                  </p>
                </div>
                <div className="me2-config-panel-actions">
                  {savedBanner && (
                    <span className="me2-config-saved me2-check-pop">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Saved
                    </span>
                  )}
                  {isIdentityDirty && (
                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                      onClick={handleResetIdentity}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reset
                    </button>
                  )}
                  <button
                    type="submit"
                    className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                    disabled={!isIdentityDirty}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save profile
                  </button>
                </div>
              </div>

              <div className="me2-config-form-grid">
                <div className="me2-config-field">
                  <label
                    htmlFor="cfg-user-name"
                    className="me2-tools-label"
                  >
                    Display name
                  </label>
                  <input
                    id="cfg-user-name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your name"
                    className="me2-tools-input"
                  />
                </div>

                <div className="me2-config-field">
                  <label
                    htmlFor="cfg-user-handle"
                    className="me2-tools-label"
                  >
                    Workspace label
                  </label>
                  <input
                    id="cfg-user-handle"
                    type="text"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder="e.g. Personal Workspace"
                    className="me2-tools-input"
                  />
                </div>

                <div className="me2-config-field">
                  <label
                    htmlFor="cfg-timezone"
                    className="me2-tools-label"
                  >
                    Timezone (IANA)
                  </label>
                  <input
                    id="cfg-timezone"
                    type="text"
                    list="me2-timezone-options"
                    value={timezoneInput}
                    onChange={(e) => setTimezoneInput(e.target.value)}
                    placeholder="Asia/Kolkata"
                    className="me2-tools-input me2-mono"
                  />
                  <datalist id="me2-timezone-options">
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz} />
                    ))}
                  </datalist>
                </div>

                <div className="me2-config-field">
                  <label
                    htmlFor="cfg-role-focus"
                    className="me2-tools-label"
                  >
                    Role &amp; focus
                  </label>
                  <input
                    id="cfg-role-focus"
                    type="text"
                    value={roleFocusInput}
                    onChange={(e) => setRoleFocusInput(e.target.value)}
                    placeholder="e.g. Software engineer, student, daily organizer"
                    className="me2-tools-input"
                  />
                </div>

                <div className="me2-config-field me2-config-field--wide">
                  <label
                    htmlFor="cfg-comm-style"
                    className="me2-tools-label"
                  >
                    Preferred communication style
                  </label>
                  <input
                    id="cfg-comm-style"
                    type="text"
                    value={styleInput}
                    onChange={(e) => setStyleInput(e.target.value)}
                    placeholder="e.g. Concise, plain-spoken, bullet points"
                    className="me2-tools-input"
                  />
                </div>
              </div>
            </form>
          </section>

          <ProfilePreferencesCard />

          {personas.length > 0 && (
            <section className="me2-tools-panel">
              <div className="me2-config-panel-head">
                <div>
                  <h2 className="me2-config-panel-title">Assistant persona</h2>
                  <p className="me2-config-panel-desc">
                    Conversational tone for the next turn.
                  </p>
                </div>
              </div>
              <div className="me2-config-persona-grid">
                {personas.map((persona) => {
                  const selected = persona.id === activePersona;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      aria-pressed={selected}
                      data-selected={selected}
                      onClick={() => setActivePersona(persona.id)}
                      className="me2-config-persona"
                    >
                      <span className="me2-config-persona__name">
                        {persona.name}
                      </span>
                      {selected && (
                        <Check
                          className="me2-config-persona__check h-3.5 w-3.5 me2-check-pop"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              {selectedPersona?.description && (
                <p className="me2-config-persona__desc">
                  {selectedPersona.description}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="me2-config-column">
          <ThemeSettingsCard />

          <section className="me2-tools-panel">
            <div className="me2-config-panel-head">
              <div>
                <h2 className="me2-config-panel-title">
                  Background services
                </h2>
                <p className="me2-config-panel-desc">
                  Quiet helpers running in the background.
                </p>
              </div>
            </div>
            <div className="me2-config-rows">
              <div className="me2-config-row">
                <div className="me2-config-row__lead">
                  <span
                    className="me2-config-icon-tile"
                    aria-hidden="true"
                  >
                    <Inbox className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="me2-config-row__title">
                      Proactive inbox watcher
                    </div>
                    <p className="me2-config-row__desc">
                      Quietly spots urgent bills, deadlines, and replies in the
                      background.
                    </p>
                  </div>
                </div>
                <Switch
                  checked={config.proactiveMailWatcher}
                  onChange={(checked) =>
                    updateConfig({ proactiveMailWatcher: checked })
                  }
                  label="Toggle proactive inbox watcher"
                />
              </div>

              <div className="me2-config-row">
                <div className="me2-config-row__lead">
                  <span
                    className="me2-config-icon-tile"
                    aria-hidden="true"
                  >
                    <Calendar className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="me2-config-row__title">
                      Reminder &amp; task scheduler
                    </div>
                    <p className="me2-config-row__desc">
                      Configured in{' '}
                      <span className="me2-mono">system.json</span> (
                      <span className="me2-mono">enable_scheduler</span>).
                    </p>
                  </div>
                </div>
                <span
                  className={`me2-tools-tag ${
                    config.enableScheduler
                      ? 'me2-tools-tag--emerald'
                      : 'me2-tools-tag--neutral'
                  }`}
                >
                  {config.enableScheduler ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            </div>
          </section>

          <WebAuthTokenCard />
        </aside>
      </div>
    </div>
  );
};
