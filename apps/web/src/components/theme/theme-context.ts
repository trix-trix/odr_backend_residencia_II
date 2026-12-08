import { createContext, useContext } from 'react';

export type Theme = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

/** Also read by the anti-FOUC script in index.html: keep both in step. */
export const THEME_STORAGE_KEY = 'odr-theme';

export interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

function ignoreThemeChange() {}

/**
 * Outside <ThemeProvider> (tests that do not mount main.tsx) it reports the class the anti-FOUC
 * script left on <html>, and `setTheme` does nothing.
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context) return context;
  const resolvedTheme: ResolvedTheme =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light';
  return { theme: resolvedTheme, resolvedTheme, setTheme: ignoreThemeChange };
}
