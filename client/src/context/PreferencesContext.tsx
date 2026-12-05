import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

export type BoardThemeId =
  | 'obsidian-gold'
  | 'classic-brown'
  | 'tournament-green'
  | 'midnight-blue';

export interface BoardThemeOption {
  id: BoardThemeId;
  name: string;
  lightHex: string;
  darkHex: string;
}

export const BOARD_THEME_OPTIONS: BoardThemeOption[] = [
  {
    id: 'obsidian-gold',
    name: 'ChessDuoM Siyah & Altın',
    lightHex: '#dfd3b9',
    darkHex: '#5a5042',
  },
  {
    id: 'classic-brown',
    name: 'Lichess Klasik Kahve',
    lightHex: '#f0d9b5',
    darkHex: '#b58863',
  },
  {
    id: 'tournament-green',
    name: 'Turnuva Yeşili',
    lightHex: '#eeeed2',
    darkHex: '#769656',
  },
  {
    id: 'midnight-blue',
    name: 'Gece Mavisi',
    lightHex: '#dee3e6',
    darkHex: '#4f6b88',
  },
];

interface UserPreferences {
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  showCoordinates: boolean;
}

const PREFS_STORAGE_KEY = 'chessduom_user_prefs_v1';

const DEFAULT_PREFS: UserPreferences = {
  boardTheme: 'classic-brown',
  soundEnabled: true,
  showCoordinates: true,
};

const VALID_THEMES = new Set<BoardThemeId>(BOARD_THEME_OPTIONS.map((t) => t.id));

function readStoredPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      boardTheme:
        parsed.boardTheme && VALID_THEMES.has(parsed.boardTheme)
          ? parsed.boardTheme
          : DEFAULT_PREFS.boardTheme,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_PREFS.soundEnabled,
      showCoordinates:
        typeof parsed.showCoordinates === 'boolean'
          ? parsed.showCoordinates
          : DEFAULT_PREFS.showCoordinates,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

interface PreferencesContextValue extends UserPreferences {
  setBoardTheme: (theme: BoardThemeId) => void;
  setSoundEnabled: (enabled: boolean) => void;
  toggleSound: () => void;
  setShowCoordinates: (show: boolean) => void;
  toggleCoordinates: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<UserPreferences>(() => readStoredPrefs());

  // Ses motorunu ve localStorage'ı her tercih değişikliğinde senkronize et
  useEffect(() => {
    soundEngine.setMuted(!prefs.soundEnabled);
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // yoksay
    }
  }, [prefs]);

  const setBoardTheme = useCallback((boardTheme: BoardThemeId) => {
    setPrefs((prev) => ({ ...prev, boardTheme }));
  }, []);

  const setSoundEnabled = useCallback((soundEnabled: boolean) => {
    setPrefs((prev) => ({ ...prev, soundEnabled }));
  }, []);

  const toggleSound = useCallback(() => {
    setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const setShowCoordinates = useCallback((showCoordinates: boolean) => {
    setPrefs((prev) => ({ ...prev, showCoordinates }));
  }, []);

  const toggleCoordinates = useCallback(() => {
    setPrefs((prev) => ({ ...prev, showCoordinates: !prev.showCoordinates }));
  }, []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      ...prefs,
      setBoardTheme,
      setSoundEnabled,
      toggleSound,
      setShowCoordinates,
      toggleCoordinates,
    }),
    [prefs, setBoardTheme, setSoundEnabled, toggleSound, setShowCoordinates, toggleCoordinates]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
};

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences yalnızca PreferencesProvider içinde kullanılabilir.');
  }
  return ctx;
}
