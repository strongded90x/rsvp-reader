import React, { createContext, useContext, useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useColorScheme, Platform } from 'react-native';
import { saveSettings, DEFAULT_SETTINGS } from '../storage/settings';

export const palettes = {
  light: {
    background: '#FAFAF7',
    surface: '#FFFFFF',
    text: '#111111',
    textMuted: '#666666',
    border: '#E5E5E0',
    accent: '#D64545', // цвет опорной буквы
    accentSoft: '#F7D9D9',
    buttonBg: '#111111',
    buttonText: '#FFFFFF',
    danger: '#D32F2F',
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
    danger: '#FF6B6B',
  },
  sepia: {
    background: '#F4ECD8',
    surface: '#FBF5E6',
    text: '#3B2F22',
    textMuted: '#7A6A55',
    border: '#E2D5B9',
    accent: '#C2410C',
    accentSoft: '#F3D9C4',
    buttonBg: '#3B2F22',
    buttonText: '#FBF5E6',
    danger: '#B42318',
  },
};

export const FONT_FAMILIES = {
  sans: { label: 'Без засечек', family: undefined },
  serif: {
    label: 'С засечками',
    family: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
  },
  mono: {
    label: 'Моноширинный',
    family: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'Menlo, Consolas, monospace' }),
  },
};

const ThemeContext = createContext(null);

export function ThemeProvider({ children, initialSettings }) {
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS, ...(initialSettings || {}) });

  // Слайдеры дёргают настройки десятки раз в секунду — сохраняем с задержкой
  const saveTimer = useRef(null);
  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveSettings(settings), 400);
    return () => clearTimeout(saveTimer.current);
  }, [settings]);

  const setSetting = useCallback((key, value) => {
    setSettings((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const mode = settings.themeMode;
  const resolved = mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const colors = palettes[resolved] || palettes.light;
  const isDark = resolved === 'dark';

  const value = useMemo(
    () => ({
      isDark,
      colors,
      settings,
      setSetting,
      // короткие пути для частых настроек
      themeMode: settings.themeMode,
      setThemeMode: (v) => setSetting('themeMode', v),
      wpm: settings.wpm,
      setWpm: (v) => setSetting('wpm', Math.round(v)),
      fontSize: settings.fontSize,
      setFontSize: (v) => setSetting('fontSize', Math.round(v)),
      showFocusLetter: settings.showFocusLetter,
      setShowFocusLetter: (v) => setSetting('showFocusLetter', v),
      fontFamily: FONT_FAMILIES[settings.fontFamily]?.family,
    }),
    [isDark, colors, settings, setSetting]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeMode() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemeMode must be used inside ThemeProvider');
  return ctx;
}
