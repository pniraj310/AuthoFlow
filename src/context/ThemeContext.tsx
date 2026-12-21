import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AuthService } from '../services/authService';
import { ThemePreference } from '../types';
import { useAuthFlow } from './AuthFlowContext';

const THEME_CACHE_KEY = 'authflow_theme_preference';

interface ThemeContextType {
  theme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setTheme: (next: ThemePreference) => Promise<void>;
  cycleTheme: () => Promise<void>;
  syncingTheme: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function readCachedTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(THEME_CACHE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function clearCachedTheme(): void {
  try {
    localStorage.removeItem(THEME_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyThemeToDocument(preference: ThemePreference, persistCache: boolean): 'light' | 'dark' {
  const isDark = preference === 'dark' || (preference === 'system' && getSystemDark());
  const root = document.documentElement;
  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.setAttribute('data-theme-pref', preference);
  if (persistCache) {
    try {
      localStorage.setItem(THEME_CACHE_KEY, preference);
    } catch {
      // Ignore storage errors
    }
  }
  return isDark ? 'dark' : 'light';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, authInitializing, currentUser } = useAuthFlow();
  const [theme, setThemeState] = useState<ThemePreference>('light');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [syncingTheme, setSyncingTheme] = useState(false);

  // Force crisp white (light) theme before login / when logged out
  useEffect(() => {
    if (authInitializing) return;
    if (!isAuthenticated) {
      setThemeState('light');
      setResolvedTheme(applyThemeToDocument('light', false));
      clearCachedTheme();
    }
  }, [authInitializing, isAuthenticated]);

  // Apply chosen theme while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    setResolvedTheme(applyThemeToDocument(theme, true));
  }, [isAuthenticated, theme]);

  // Listen to OS theme changes only when logged in and explicitly set to 'system'
  useEffect(() => {
    if (!isAuthenticated || theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      setResolvedTheme(applyThemeToDocument('system', true));
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [isAuthenticated, theme]);

  // Hydrate persisted theme from user_preferences database table on login / refresh
  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id) return;
    let active = true;
    const cached = readCachedTheme();
    setThemeState(cached);
    setResolvedTheme(applyThemeToDocument(cached, true));
    (async () => {
      try {
        const prefs = await AuthService.fetchPreferences();
        if (!active) return;
        const resolvedPref: ThemePreference =
          prefs?.theme === 'light' || prefs?.theme === 'dark' || prefs?.theme === 'system'
            ? prefs.theme
            : 'light';
        setThemeState(resolvedPref);
        setResolvedTheme(applyThemeToDocument(resolvedPref, true));
      } catch {
        // Default to light if preferences fetch fails
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated, currentUser?.id]);

  const setTheme = useCallback(
    async (next: ThemePreference) => {
      if (!isAuthenticated) {
        setThemeState('light');
        setResolvedTheme(applyThemeToDocument('light', false));
        clearCachedTheme();
        return;
      }
      setThemeState(next);
      setResolvedTheme(applyThemeToDocument(next, true));
      setSyncingTheme(true);
      try {
        await AuthService.updatePreferences({ theme: next });
      } catch {
        // Keep active theme locally; UI preferences can retry on next save
      } finally {
        setSyncingTheme(false);
      }
    },
    [isAuthenticated]
  );

  const cycleTheme = useCallback(async () => {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const idx = order.indexOf(theme);
    const next = order[(idx + 1) % order.length];
    await setTheme(next);
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, cycleTheme, syncingTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
};
