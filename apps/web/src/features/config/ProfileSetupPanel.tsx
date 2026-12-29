import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, RotateCcw, Save } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import { ProfilePreferencesCard } from './ProfilePreferencesCard';
import { ThemeSettingsCard } from './ThemeSettingsCard';
import { useProfileVault } from './useProfileVault';
import { WebAuthTokenCard } from './WebAuthTokenCard';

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

  const hasName = profileData.name.trim().length > 0 && profileData.name.trim() !== 'User';
  const hasTimezone = profileData.timezone.trim().length > 0;
  const hasEmail =
    profileData.emails.length > 0 ||
    config.connectedAccounts.some((acc) => acc.provider === 'Gmail' && acc.status === 'connected');
  const hasWorkspace = config.connectedAccounts.some(
    (acc) => acc.provider === 'Local Workspace' && acc.status === 'connected'
  );

  const checklist = [
    { id: 'name', label: 'Your name', done: hasName },
    { id: 'tz', label: 'Timezone', done: hasTimezone },
    { id: 'email', label: 'Email / accounts', done: hasEmail, actionTab: 'accounts' as const },
    { id: 'ws', label: 'Local workspace', done: hasWorkspace, actionTab: 'accounts' as const },
  ];
  const completedCount = checklist.filter((item) => item.done).length;

  return (
    <div className="space-y-5">
      <Card className="bg-surface" padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-ink">
              Setup Readiness
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Saved directly into your local <span className="font-mono text-ink-secondary">system.json</span> and <span className="font-mono text-ink-secondary">Memory/profile.md</span>.
            </p>
          </div>
          <Badge tone={completedCount === checklist.length ? 'emerald' : 'amber'}>
            <span className="tabular-nums">
              {completedCount}/{checklist.length} ready
            </span>
          </Badge>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {checklist.map((item) => {
            const Icon = item.done ? CheckCircle2 : Circle;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => item.actionTab && setConfigTab(item.actionTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                  item.actionTab
                    ? 'me2-pressable cursor-pointer hover:border-line-strong'
                    : 'cursor-default'
                } ${
                  item.done
                    ? 'border-emerald-border bg-emerald-soft text-emerald-ink'
                    : 'border-line bg-surface-card text-ink-secondary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </Card>

      <ThemeSettingsCard />

      <Card className="bg-surface">
        <form onSubmit={handleSaveIdentity}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Your Identity &amp; Basics
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Basic details Me2 uses for greetings, schedules, and context grounding.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {savedBanner && (
                <span className="text-xs font-medium text-emerald-ink">Saved</span>
              )}
              {isIdentityDirty && (
                <Button variant="ghost" size="sm" onClick={handleResetIdentity}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!isIdentityDirty}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save profile
              </Button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-user-name" className="block text-xs font-medium text-ink-secondary">
                Display name
              </label>
              <input
                id="cfg-user-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Your name"
                className="mt-1.5 h-9 w-full rounded-xl border border-line bg-surface-card px-3 text-sm text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cfg-user-handle" className="block text-xs font-medium text-ink-secondary">
                Workspace label
              </label>
              <input
                id="cfg-user-handle"
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="e.g. Personal Workspace"
                className="mt-1.5 h-9 w-full rounded-xl border border-line bg-surface-card px-3 text-sm text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cfg-timezone" className="block text-xs font-medium text-ink-secondary">
                Timezone (IANA)
              </label>
              <input
                id="cfg-timezone"
                type="text"
                list="me2-timezone-options"
                value={timezoneInput}
                onChange={(e) => setTimezoneInput(e.target.value)}
                placeholder="Asia/Kolkata"
                className="mt-1.5 h-9 w-full rounded-xl border border-line bg-surface-card px-3 font-mono text-xs text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
              />
              <datalist id="me2-timezone-options">
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="cfg-role-focus" className="block text-xs font-medium text-ink-secondary">
                Role &amp; focus
              </label>
              <input
                id="cfg-role-focus"
                type="text"
                value={roleFocusInput}
                onChange={(e) => setRoleFocusInput(e.target.value)}
                placeholder="e.g. Software engineer, student, daily organizer"
                className="mt-1.5 h-9 w-full rounded-xl border border-line bg-surface-card px-3 text-xs text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cfg-comm-style" className="block text-xs font-medium text-ink-secondary">
                Preferred communication style
              </label>
              <input
                id="cfg-comm-style"
                type="text"
                value={styleInput}
                onChange={(e) => setStyleInput(e.target.value)}
                placeholder="e.g. Concise, plain-spoken, bullet points"
                className="mt-1.5 h-9 w-full rounded-xl border border-line bg-surface-card px-3 text-xs text-ink focus:border-line-focus focus:bg-surface focus:outline-none"
              />
            </div>
          </div>
        </form>
      </Card>

      <ProfilePreferencesCard />

      {personas.length > 0 && (
        <Card className="bg-surface">
          <h2 className="text-sm font-semibold text-ink">Assistant Persona</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Switch Me2’s live conversational tone immediately for the next turn.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {personas.map((persona) => {
              const selected = persona.id === activePersona;
              return (
                <button
                  key={persona.id}
                  type="button"
                  onClick={() => setActivePersona(persona.id)}
                  className={`me2-pressable-soft rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${
                    selected
                      ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                      : 'border-line bg-surface-card text-ink hover:border-line-strong'
                  }`}
                >
                  <div className="font-semibold">{persona.name}</div>
                  {persona.description && (
                    <div
                      className={`mt-0.5 text-xs ${
                        selected ? 'text-white/80' : 'text-ink-secondary'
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

      <Card className="bg-surface">
        <h2 className="text-sm font-semibold text-ink">Background Services</h2>
        <div className="mt-3 divide-y divide-line-subtle">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3">
            <div>
              <div className="text-xs font-semibold text-ink">
                Proactive Inbox Watcher
              </div>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Quietly spot urgent bills, deadlines, and replies in the background.
              </p>
            </div>
            <Switch
              checked={config.proactiveMailWatcher}
              onChange={(checked) => updateConfig({ proactiveMailWatcher: checked })}
              label="Toggle proactive inbox watcher"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
            <div>
              <div className="text-xs font-semibold text-ink">
                Reminder &amp; Task Scheduler
              </div>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Configured in <span className="font-mono text-ink-secondary">system.json</span> (`enable_scheduler`).
              </p>
            </div>
            <Badge tone={config.enableScheduler ? 'emerald' : 'neutral'}>
              {config.enableScheduler ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
        </div>
      </Card>

      <WebAuthTokenCard />
    </div>
  );
};
