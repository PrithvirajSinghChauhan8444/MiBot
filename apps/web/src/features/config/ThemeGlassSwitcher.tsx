import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeMode } from '../../state/appearance/ThemeContext';
import type { ThemePreference } from '../../state/appearance/themeStorage';
import './themeSwitcher.css';

const THEME_OPTIONS: readonly {
  id: ThemePreference;
  label: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'light', label: 'Light', fullLabel: 'Daylight Glass', icon: Sun },
  { id: 'system', label: 'System', fullLabel: 'Match System', icon: Monitor },
  { id: 'dark', label: 'Dark', fullLabel: 'Obsidian Dark', icon: Moon },
];

/**
 * Glassy circular theme orb that expands on hover/focus into a pill with
 * Light, System, and Dark options.
 */
export const ThemeGlassSwitcher: React.FC = () => {
  const { themePreference, setThemePreference } = useThemeMode();
  const [hovered, setHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const [pinned, setPinned] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pointerInsideMouseRef = useRef(false);
  const optionsId = useId();

  const selectedIndex = Math.max(
    0,
    THEME_OPTIONS.findIndex((option) => option.id === themePreference)
  );
  const selectedMode = THEME_OPTIONS[selectedIndex];
  const SelectedIcon = selectedMode.icon;
  const expanded = hovered || keyboardFocused || pinned;

  const collapse = useCallback(() => {
    setHovered(false);
    setKeyboardFocused(false);
    setPinned(false);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const handleOutside = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      collapse();
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () =>
      document.removeEventListener('pointerdown', handleOutside, true);
  }, [collapse, expanded]);

  useEffect(() => {
    if (!expanded) return;
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const root = rootRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (inside === pointerInsideMouseRef.current) return;
      pointerInsideMouseRef.current = inside;
      if (inside) {
        setHovered(true);
        return;
      }
      if (keyboardFocused) return;
      setHovered(false);
      setPinned(false);
      const active = document.activeElement;
      if (
        active &&
        root.contains(active) &&
        active !== orbRef.current
      ) {
        orbRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointermove', handlePointerMove, true);
    return () =>
      document.removeEventListener('pointermove', handlePointerMove, true);
  }, [collapse, expanded, keyboardFocused]);

  const handlePointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    pointerInsideMouseRef.current = true;
    setHovered(true);
  };

  const focusSelectedOption = () => {
    window.setTimeout(() => {
      optionRefs.current[selectedIndex]?.focus();
    }, 0);
  };

  const handleOrbKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowRight' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      collapse();
      setKeyboardFocused(true);
      focusSelectedOption();
    }
  };

  const handleFocusCapture = (event: React.FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target === orbRef.current) return;
    if (target.matches(':focus-visible')) setKeyboardFocused(true);
  };

  const handleBlurCapture = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next && rootRef.current?.contains(next)) return;
    collapse();
  };

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      collapse();
      orbRef.current?.focus();
    }
  };

  const handleOptionsKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowDown'
    ) {
      return;
    }
    event.preventDefault();
    const buttons = optionRefs.current.filter(
      (button): button is HTMLButtonElement => Boolean(button)
    );
    if (buttons.length === 0) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = buttons[(current + direction + buttons.length) % buttons.length];
    next?.focus();
  };

  const handleSelect = (next: ThemePreference, origin: Element) => {
    setThemePreference(next, origin);
  };

  return (
    <div
      ref={rootRef}
      className="me2-theme-switcher"
      data-expanded={expanded}
      data-value={themePreference}
      onPointerEnter={handlePointerEnter}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      onKeyDown={handleRootKeyDown}
    >
      <button
        ref={orbRef}
        type="button"
        className="me2-theme-switcher__orb"
        aria-label={`Theme: ${selectedMode.fullLabel}. Show Light, System, and Dark options`}
        aria-expanded={expanded}
        aria-controls={optionsId}
        tabIndex={expanded ? -1 : 0}
        onClick={() => setPinned(true)}
        onKeyDown={handleOrbKeyDown}
      >
        <SelectedIcon
          className="me2-theme-switcher__orb-icon"
          aria-hidden="true"
        />
      </button>

      <div
        id={optionsId}
        className="me2-theme-switcher__options"
        role="radiogroup"
        aria-label="Workspace theme"
        aria-hidden={!expanded}
        onKeyDown={handleOptionsKeyDown}
      >
        {THEME_OPTIONS.map((option, index) => {
          const selected = option.id === themePreference;
          const OptionIcon = option.icon;
          return (
            <button
              key={option.id}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={expanded ? 0 : -1}
              disabled={!expanded}
              data-selected={selected}
              title={option.fullLabel}
              className="me2-theme-switcher__option"
              onClick={(event) => handleSelect(option.id, event.currentTarget)}
            >
              <OptionIcon
                className="me2-theme-switcher__option-icon"
                aria-hidden="true"
              />
              <span className="me2-theme-switcher__option-label">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
