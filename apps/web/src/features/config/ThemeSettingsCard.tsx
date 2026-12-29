import React from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import type { ResolvedTheme, ThemePreference } from '../../state/appearance/themeStorage';

const THEME_MODES: {
  id: ThemePreference;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  {
    id: 'light',
    label: 'Daylight Glass',
    description: 'Frosted translucent panes over a luminous ambient canvas.',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Obsidian Dark',
    description: 'High-contrast near-black surfaces for low-light focus.',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'Match System',
    description: 'Automatically tracks your OS light or dark preference.',
    icon: Monitor,
  },
];

interface StagePreviewProps {
  previewMode: ResolvedTheme;
  preference: ThemePreference;
}

const ThemeStagePreview: React.FC<StagePreviewProps> = ({
  previewMode,
  preference,
}) => {
  const isLight = previewMode === 'light';

  return (
    <div
      aria-hidden="true"
      className="relative flex min-h-[168px] flex-col justify-between overflow-hidden rounded-2xl border border-line p-3.5 transition-all duration-300"
      style={{
        background: isLight
          ? 'radial-gradient(70% 60% at 15% 15%, rgba(191, 212, 255, 0.72), transparent 70%), radial-gradient(65% 65% at 88% 85%, rgba(224, 208, 255, 0.65), transparent 72%), linear-gradient(135deg, #edf2f8 0%, #f7f9fc 100%)'
          : 'radial-gradient(70% 60% at 18% 15%, rgba(43, 84, 232, 0.14), transparent 70%), linear-gradient(135deg, #040406 0%, #0b0b0e 100%)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase"
          style={{
            background: isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.06)',
            border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(255, 255, 255, 0.10)',
            color: isLight ? '#334155' : '#cbd5e1',
          }}
        >
          {preference === 'system'
            ? `Auto · ${isLight ? 'Light' : 'Dark'}`
            : isLight
              ? 'Daylight Glass'
              : 'Obsidian Dark'}
        </span>
        <span
          className="h-2 w-2 rounded-full"
          style={{ background: isLight ? '#10b981' : '#5fd3a4' }}
        />
      </div>

      <div className="mt-3 flex flex-1 items-stretch gap-2">
        {/* Mini frosted sidebar pill */}
        <div
          className="flex w-7 flex-col items-center justify-between rounded-xl py-2"
          style={{
            background: isLight ? 'rgba(255, 255, 255, 0.74)' : '#0a0a0c',
            border: isLight ? '1px solid rgba(255, 255, 255, 0.92)' : '1px solid #26262a',
            boxShadow: isLight
              ? '0 8px 18px -6px rgba(15, 23, 42, 0.14), inset 0 1px 0 #ffffff'
              : '0 8px 18px -6px rgba(0, 0, 0, 0.85)',
          }}
        >
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ background: 'var(--route-accent)' }}
          />
          <div className="flex flex-col gap-1.5">
            <span
              className="h-1.5 w-2.5 rounded-full"
              style={{ background: isLight ? '#0f172a' : '#f5f5f5', opacity: 0.75 }}
            />
            <span
              className="h-1.5 w-2.5 rounded-full"
              style={{ background: isLight ? '#64748b' : '#7a7a7a', opacity: 0.45 }}
            />
            <span
              className="h-1.5 w-2.5 rounded-full"
              style={{ background: isLight ? '#64748b' : '#7a7a7a', opacity: 0.45 }}
            />
          </div>
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ background: isLight ? '#cbd5e1' : '#26262a' }}
          />
        </div>

        {/* Mini floating workspace window */}
        <div
          className="flex flex-1 flex-col justify-between rounded-xl p-2.5"
          style={{
            background: isLight ? 'rgba(255, 255, 255, 0.82)' : '#0f0f11',
            border: isLight ? '1px solid rgba(255, 255, 255, 0.95)' : '1px solid #2c2c2c',
            boxShadow: isLight
              ? '0 12px 24px -10px rgba(15, 23, 42, 0.12), inset 0 1px 0 #ffffff'
              : '0 12px 24px -10px rgba(0, 0, 0, 0.9)',
          }}
        >
          <div className="space-y-1.5">
            <div
              className="h-2 w-20 rounded-full"
              style={{ background: isLight ? '#0f172a' : '#f5f5f5', opacity: 0.82 }}
            />
            <div
              className="h-1.5 w-32 rounded-full"
              style={{ background: isLight ? '#475569' : '#a2a2a2', opacity: 0.45 }}
            />
          </div>

          <div
            className="flex items-center justify-between rounded-lg px-2 py-1.5"
            style={{
              background: isLight ? 'rgba(248, 250, 253, 0.9)' : '#181818',
              border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid #303030',
            }}
          >
            <span
              className="h-1.5 w-16 rounded-full"
              style={{ background: isLight ? '#334155' : '#c4c4c4', opacity: 0.6 }}
            />
            <span
              className="h-3 w-8 rounded-full"
              style={{ background: 'var(--route-accent)' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const ThemeSettingsCard: React.FC = () => {
  const { themePreference, resolvedTheme, setThemePreference } = useThemeMode();
  const previewMode: ResolvedTheme =
    themePreference === 'system' ? resolvedTheme : themePreference;

  return (
    <Card className="bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Appearance &amp; Theme
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Switch between frosted Daylight Glass, Obsidian Dark, or automatic OS matching.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[1.15fr_1fr] md:items-stretch">
        <div
          className="divide-y divide-line-subtle overflow-hidden rounded-2xl border border-line bg-surface-card"
          role="radiogroup"
          aria-label="Workspace theme preference"
        >
          {THEME_MODES.map((mode) => {
            const Icon = mode.icon;
            const selected = themePreference === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={(event) =>
                  setThemePreference(mode.id, event.currentTarget)
                }
                className={`me2-pressable flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left cursor-pointer ${
                  selected
                    ? 'bg-[var(--route-accent-wash-strong)]'
                    : 'hover:bg-surface-hover'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      selected
                        ? 'border-[var(--route-accent-border)] bg-[var(--route-accent-soft)] text-[var(--route-accent)]'
                        : 'border-line bg-surface-muted text-ink-muted'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden={true} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">
                      {mode.label}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                      {mode.description}
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    selected
                      ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
                      : 'border-line-strong bg-transparent text-transparent'
                  }`}
                >
                  <Check
                    className={`h-3 w-3 ${selected ? 'me2-check-pop' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            );
          })}
        </div>

        <ThemeStagePreview previewMode={previewMode} preference={themePreference} />
      </div>
    </Card>
  );
};
