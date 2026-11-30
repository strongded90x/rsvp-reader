import React, { createContext, useContext, useMemo, useState, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { saveSettings } from '../storage/settings';

const palettes = {
  light: {
    background: '#FAFAF7',
    surface: '#FFFFFF',
    text: '#111111',
    textMuted: '#666666',
    border: '#E5E5E0',
    accent: '#D64545',    // цвет опорной буквы
    accentSoft: '#F7D9D9',
    buttonBg: '#111111',
    buttonText: '#FFFFFF',
  },
  dark: {
    background: '#0B0B0B',
    surface: '#161616',
    text: '#F2F2EF',
    textMuted: '#9A9A97',
    border: '#2A2A2A',
    accent: '#FF5A5A',
    accentSoft: '#3A1B1B',
    buttonBg: '#F2F2EF',
    buttonText: '#0B0B0B',
  },
};

const ThemeContext = createContext(null);

export function ThemeProvider({ children, initialSettings }) {
  const systemScheme = useColorScheme();

  // themeMode: 'system' | 'light' | 'dark'
  const [themeMode, setThemeMode] = useState(initialSettings?.themeMode ?? 'system');
  const [wpm, setWpm] = useState(initialSettings?.wpm ?? 300);
  const [fontSize, setFontSize] = useState(initialSettings?.fontSize ?? 48);
  const [showFocusLetter, setShowFocusLetter] = useState(
    initialSettings?.showFocusLetter ?? true
  );

  // сохраняем настройки при любом изменении
  useEffect(() => {
    saveSettings({ themeMode, wpm, fontSize, showFocusLetter });
  }, [themeMode, wpm, fontSize, showFocusLetter]);

  const isDark =
    themeMode === 'system' ? systemScheme === 'dark' : themeMode === 'dark';
  const colors = isDark ? palettes.dark : palettes.light;

  const value = useMemo(
    () => ({
      isDark,
      colors,
      themeMode,
      setThemeMode,
      wpm,
      setWpm,
      fontSize,
      setFontSize,
      showFocusLetter,
      setShowFocusLetter,
    }),
    [isDark, colors, themeMode, wpm, fontSize, showFocusLetter]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeMode() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemeMode must be used inside ThemeProvider');
  return ctx;
}
