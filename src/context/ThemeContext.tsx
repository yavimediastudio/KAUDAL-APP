import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AccentTheme, ThemeMode, UiDensity } from '../types/finance';

export interface AccentPaletteMeta {
  id: AccentTheme;
  label: string;
  description: string;
  primaryHex: string;
  hoverHex: string;
  darkPrimaryHex: string;
}

export const ACCENT_PALETTES: AccentPaletteMeta[] = [
  {
    id: 'forest',
    label: 'Bosque',
    description: 'Verde editorial clásico de Kaudal',
    primaryHex: '#1B4D3E',
    hoverHex: '#143D31',
    darkPrimaryHex: '#34A87F',
  },
  {
    id: 'slate',
    label: 'Pizarra',
    description: 'Azul acero sereno y financiero',
    primaryHex: '#2C4C63',
    hoverHex: '#203A4D',
    darkPrimaryHex: '#5B9BC2',
  },
  {
    id: 'terracotta',
    label: 'Terracota',
    description: 'Arcilla cálida con carácter editorial',
    primaryHex: '#9A432D',
    hoverHex: '#7E3522',
    darkPrimaryHex: '#DF7A5E',
  },
  {
    id: 'indigo',
    label: 'Índigo',
    description: 'Tinta azul profunda de alta legibilidad',
    primaryHex: '#354175',
    hoverHex: '#27315B',
    darkPrimaryHex: '#7A8CE0',
  },
];

const STORAGE_THEME_KEY = 'caudal_theme_mode_v1';
const STORAGE_ACCENT_KEY = 'caudal_accent_theme_v1';
const STORAGE_DENSITY_KEY = 'caudal_ui_density_v1';

interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  accentTheme: AccentTheme;
  density: UiDensity;
  setThemeMode: (next: ThemeMode) => void;
  toggleDarkLight: () => void;
  setAccentTheme: (next: AccentTheme) => void;
  setDensity: (next: UiDensity) => void;
  hydrateFromProfile: (prefs: {
    themeMode?: ThemeMode;
    accentTheme?: AccentTheme;
    density?: UiDensity;
  }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function readStoredAccent(): AccentTheme {
  if (typeof window === 'undefined') return 'forest';
  try {
    const raw = window.localStorage.getItem(STORAGE_ACCENT_KEY);
    if (
      raw === 'forest' ||
      raw === 'slate' ||
      raw === 'terracotta' ||
      raw === 'indigo'
    ) {
      return raw;
    }
  } catch {
    // Ignore
  }
  return 'forest';
}

function readStoredDensity(): UiDensity {
  if (typeof window === 'undefined') return 'comfortable';
  try {
    const raw = window.localStorage.getItem(STORAGE_DENSITY_KEY);
    if (raw === 'compact' || raw === 'comfortable') return raw;
  } catch {
    // Ignore
  }
  return 'comfortable';
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredThemeMode);
  const [systemDark, setSystemDark] = useState<boolean>(getSystemPrefersDark);
  const [accentTheme, setAccentThemeState] =
    useState<AccentTheme>(readStoredAccent);
  const [density, setDensityState] = useState<UiDensity>(readStoredDensity);

  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.accent = accentTheme;
    root.dataset.density = density;
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme, accentTheme, density]);

  const setThemeMode = useCallback((next: ThemeMode) => {
    setThemeModeState(next);
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const toggleDarkLight = useCallback(() => {
    setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark');
  }, [resolvedTheme, setThemeMode]);

  const setAccentTheme = useCallback((next: AccentTheme) => {
    setAccentThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_ACCENT_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const setDensity = useCallback((next: UiDensity) => {
    setDensityState(next);
    try {
      window.localStorage.setItem(STORAGE_DENSITY_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const hydrateFromProfile = useCallback(
    (prefs: {
      themeMode?: ThemeMode;
      accentTheme?: AccentTheme;
      density?: UiDensity;
    }) => {
      if (prefs.themeMode) setThemeMode(prefs.themeMode);
      if (prefs.accentTheme) setAccentTheme(prefs.accentTheme);
      if (prefs.density) setDensity(prefs.density);
    },
    [setThemeMode, setAccentTheme, setDensity],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      resolvedTheme,
      accentTheme,
      density,
      setThemeMode,
      toggleDarkLight,
      setAccentTheme,
      setDensity,
      hydrateFromProfile,
    }),
    [
      themeMode,
      resolvedTheme,
      accentTheme,
      density,
      setThemeMode,
      toggleDarkLight,
      setAccentTheme,
      setDensity,
      hydrateFromProfile,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
