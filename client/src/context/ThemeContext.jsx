import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);
const STORAGE_KEY = 'taskboard_theme';
const PENDING_THEME_KEY = 'taskboard_theme_pending';

export const THEME_OPTIONS = [
  { id: 'dark', label: 'Dark', swatch: '#1F1F21', metaColor: '#1F1F21', scheme: 'dark' },
  { id: 'white', label: 'White', swatch: '#FFFFFF', metaColor: '#FFFFFF', scheme: 'light' },
  { id: 'sandal', label: 'Sandal', swatch: '#EFE0C9', metaColor: '#F3E6D3', scheme: 'light' },
];

export const VALID_THEMES = THEME_OPTIONS.map((t) => t.id);

export function normalizeTheme(value) {
  if (value === 'light') return 'white';
  return VALID_THEMES.includes(value) ? value : null;
}

export function getPendingTheme() {
  try {
    return normalizeTheme(localStorage.getItem(PENDING_THEME_KEY));
  } catch {
    return null;
  }
}

export function setPendingTheme(theme) {
  const normalized = normalizeTheme(theme);
  if (!normalized) return;
  try {
    localStorage.setItem(PENDING_THEME_KEY, normalized);
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function clearPendingTheme() {
  try {
    localStorage.removeItem(PENDING_THEME_KEY);
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    const pending = getPendingTheme();
    if (pending) return pending;
    try {
      const saved = normalizeTheme(localStorage.getItem(STORAGE_KEY));
      return saved || 'dark';
    } catch {
      return 'dark';
    }
  });

  const setTheme = useCallback((nextTheme) => {
    const normalized = normalizeTheme(nextTheme);
    if (normalized) {
      setThemeState(normalized);
    }
  }, []);

  const themeMeta = useMemo(
    () => THEME_OPTIONS.find((t) => t.id === theme) || THEME_OPTIONS[0],
    [theme]
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', themeMeta.metaColor);
    }
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.setAttribute('content', themeMeta.scheme);
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [theme, themeMeta]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const idx = VALID_THEMES.indexOf(prev);
      return VALID_THEMES[(idx + 1) % VALID_THEMES.length];
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      themeMeta,
      themeOptions: THEME_OPTIONS,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, themeMeta, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
