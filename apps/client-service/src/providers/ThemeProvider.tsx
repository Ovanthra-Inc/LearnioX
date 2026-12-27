'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light' | 'system';
export type ColorScheme = 'dark-modern' | 'midnight-navy' | 'cyber-emerald' | 'light-modern';

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: 'dark' | 'light';
  colorScheme: ColorScheme;
  setTheme: (theme: Theme) => void;
  setColorScheme: (scheme: ColorScheme) => void;
}

const VALID_SCHEMES: ReadonlySet<ColorScheme> = new Set([
  'dark-modern',
  'midnight-navy',
  'cyber-emerald',
  'light-modern',
]);

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('dark');
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>('dark');
  const [colorScheme, setColorSchemeState] = useState<ColorScheme>('dark-modern');

  const applyTheme = useCallback((newTheme: Theme, newScheme: ColorScheme) => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');

    const effective: 'dark' | 'light' =
      newTheme === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : newTheme;

    root.classList.add(effective);
    root.setAttribute('data-theme', effective === 'light' ? 'light-modern' : newScheme);
    setResolvedTheme(effective);
  }, []);

  useEffect(() => {
    const savedTheme = (localStorage.getItem('theme') as Theme) || 'dark';
    let savedScheme = (localStorage.getItem('learniox_color_scheme') as ColorScheme) || 'dark-modern';

    if (!VALID_SCHEMES.has(savedScheme)) {
      savedScheme = 'dark-modern';
    }

    // Hydrate legacy colorTheme setting if present
    try {
      const settingsRaw = localStorage.getItem('learniox_user_settings');
      if (settingsRaw) {
        const parsed = JSON.parse(settingsRaw);
        const ct = parsed?.['workbench.colorTheme'] as ColorScheme | undefined;
        if (ct && VALID_SCHEMES.has(ct) && !localStorage.getItem('learniox_color_scheme')) {
          savedScheme = ct;
        }
      }
    } catch {
      // Ignore malformed settings JSON
    }

    const activeScheme: ColorScheme =
      savedTheme === 'light'
        ? 'light-modern'
        : savedScheme === 'light-modern'
        ? 'dark-modern'
        : savedScheme;

    setThemeState(savedTheme);
    setColorSchemeState(activeScheme);
    applyTheme(savedTheme, activeScheme);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if ((localStorage.getItem('theme') as Theme) === 'system') {
        applyTheme('system', activeScheme);
      }
    };
    media.addEventListener('change', handleMediaChange);
    return () => media.removeEventListener('change', handleMediaChange);
  }, [applyTheme]);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    localStorage.setItem('theme', newTheme);

    let nextScheme = colorScheme;
    if (newTheme === 'light') {
      nextScheme = 'light-modern';
    } else if (nextScheme === 'light-modern') {
      const lastDark = localStorage.getItem('learniox_last_dark_scheme') as ColorScheme | null;
      nextScheme = lastDark && VALID_SCHEMES.has(lastDark) && lastDark !== 'light-modern' ? lastDark : 'dark-modern';
    }

    setColorSchemeState(nextScheme);
    localStorage.setItem('learniox_color_scheme', nextScheme);
    applyTheme(newTheme, nextScheme);
  };

  const setColorScheme = (scheme: ColorScheme) => {
    const validScheme = VALID_SCHEMES.has(scheme) ? scheme : 'dark-modern';
    const nextTheme: Theme = validScheme === 'light-modern' ? 'light' : 'dark';
    setColorSchemeState(validScheme);
    setThemeState(nextTheme);
    localStorage.setItem('learniox_color_scheme', validScheme);
    localStorage.setItem('theme', nextTheme);
    if (validScheme !== 'light-modern') {
      localStorage.setItem('learniox_last_dark_scheme', validScheme);
    }
    applyTheme(nextTheme, validScheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, colorScheme, setTheme, setColorScheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
