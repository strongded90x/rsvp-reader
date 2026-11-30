import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = '@rsvp:settings';

const defaults = {
  themeMode: 'system',  // 'system' | 'light' | 'dark'
  wpm: 300,
  fontSize: 48,
  showFocusLetter: true,
};

export async function loadSettings() {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch (e) {
    console.warn('loadSettings failed', e);
    return { ...defaults };
  }
}

export async function saveSettings(settings) {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('saveSettings failed', e);
  }
}
