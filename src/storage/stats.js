import AsyncStorage from '@react-native-async-storage/async-storage';

const STATS_KEY = '@rsvp:stats';
const LAST_BOOK_KEY = '@rsvp:lastBook';

const defaults = {
  totalWordsRead: 0,        // кумулятивно
  totalReadingTimeMs: 0,    // кумулятивно
  sessions: 0,              // количество запусков читалки
  booksFinished: 0,         // сколько книг дочитано до конца
};

export async function getStats() {
  try {
    const raw = await AsyncStorage.getItem(STATS_KEY);
    if (!raw) return { ...defaults };
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return { ...defaults };
  }
}

export async function addStats(delta) {
  const current = await getStats();
  const next = {
    totalWordsRead: current.totalWordsRead + (delta.totalWordsRead || 0),
    totalReadingTimeMs: current.totalReadingTimeMs + (delta.totalReadingTimeMs || 0),
    sessions: current.sessions + (delta.sessions || 0),
    booksFinished: current.booksFinished + (delta.booksFinished || 0),
  };
  await AsyncStorage.setItem(STATS_KEY, JSON.stringify(next));
  return next;
}

export async function getLastBookId() {
  try {
    const id = await AsyncStorage.getItem(LAST_BOOK_KEY);
    return id || null;
  } catch {
    return null;
  }
}

export async function setLastBookId(id) {
  if (id) await AsyncStorage.setItem(LAST_BOOK_KEY, id);
}

export async function clearLastBookId() {
  await AsyncStorage.removeItem(LAST_BOOK_KEY);
}

/**
 * Форматирование времени: 4523000 -> "1ч 15мин"
 */
export function formatDuration(ms) {
  if (!ms || ms < 1000) return '0 мин';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} мин`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

/**
 * Оценка оставшегося времени книги в мс при данном WPM.
 */
export function estimateRemainingMs(wordsLeft, wpm) {
  if (!wordsLeft || !wpm) return 0;
  // добавим 15% на пунктуационные паузы, которые делает наш word-scheduler
  return Math.round((wordsLeft / wpm) * 60000 * 1.15);
}
