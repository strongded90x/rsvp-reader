import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = '@rsvp:settings';

export const DEFAULT_SETTINGS = {
  bandEnabled: false,
  themeMode: 'system', // 'system' | 'light' | 'dark' | 'sepia'
  wpm: 300,
  fontSize: 48,
  fontFamily: 'sans', // 'sans' | 'serif' | 'mono'
  showFocusLetter: true,
  countdown: true, // отсчёт 3-2-1 перед стартом
  rampUp: true, // плавный разгон после паузы
  contextMode: 'pause', // текст вокруг слова: 'off' | 'pause' | 'always'
  chunkSize: 1, // слов за раз: 1, 2 или 3
  trainer: false, // тренировка: +10 слов/мин каждую минуту чтения
  dailyGoal: 3000, // цель на день в словах, 0 — выключено
};

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const saved = JSON.parse(raw);
    // До 1.2.1 был простой переключатель «контекст на паузе»
    if (!saved.contextMode && saved.showContext === false) saved.contextMode = 'off';
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch (e) {
    console.warn('loadSettings failed', e);
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings) {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('saveSettings failed', e);
  }
}
