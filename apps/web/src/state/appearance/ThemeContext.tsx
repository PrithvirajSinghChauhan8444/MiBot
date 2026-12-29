import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import {
  applyThemeToDocument,
  getSystemPrefersLight,
  loadStoredThemePreference,
  normalizeThemePreference,
  resolveThemePreference,
  saveStoredThemePreference,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from './themeStorage';
import {
  runThemeSwitchReveal,
  type ThemeTransitionOrigin,
} from './themeTransition';

interface ThemeContextValue {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (
    next: ThemePreference,
    origin?: ThemeTransitionOrigin
  ) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(
    () => loadStoredThemePreference()
  );
  const preferenceRef = useRef<ThemePreference>(themePreference);
  const [systemPrefersLight, setSystemPrefersLight] = useState<boolean>(() =>
    getSystemPrefersLight()
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const update = () => setSystemPrefersLight(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = normalizeThemePreference(event.newValue);
      preferenceRef.current = next;
      setThemePreferenceState(next);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const resolvedTheme = useMemo(
    () => resolveThemePreference(themePreference, systemPrefersLight),
    [themePreference, systemPrefersLight]
  );

  useLayoutEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  const setThemePreference = useCallback(
    (next: ThemePreference, origin?: ThemeTransitionOrigin) => {
      const normalized = normalizeThemePreference(next);
      preferenceRef.current = normalized;
      saveStoredThemePreference(normalized);

      const appliedTheme =
        typeof document !== 'undefined' &&
        document.documentElement.dataset.theme === 'light'
          ? 'light'
          : 'dark';
      const nextResolved = resolveThemePreference(
        normalized,
        systemPrefersLight
      );

      if (nextResolved === appliedTheme) {
        setThemePreferenceState(normalized);
        return;
      }

      runThemeSwitchReveal(origin, () => {
        // Read the ref inside the async transition callback so rapid toggles
        // always commit the user's latest choice.
        const latest = preferenceRef.current;
        flushSync(() => {
          setThemePreferenceState(latest);
        });
      });
    },
    [systemPrefersLight]
  );

  const value = useMemo(
    () => ({
      themePreference,
      resolvedTheme,
      setThemePreference,
    }),
    [themePreference, resolvedTheme, setThemePreference]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export function useThemeMode(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      themePreference: 'system',
      resolvedTheme: 'dark',
      setThemePreference: () => undefined,
    };
  }
  return ctx;
}
