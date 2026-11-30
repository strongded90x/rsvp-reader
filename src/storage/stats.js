import AsyncStorage from '@react-native-async-storage/async-storage';

const STATS_KEY = '@rsvp:stats';
const LAST_BOOK_KEY = '@rsvp:lastBook';

const defaults = {
  totalWordsRead: 0, // кумулятивно
  totalReadingTimeMs: 0, // только время, когда слова реально шли
  sessions: 0, // сколько раз открывали читалку и читали
  booksFinished: 0, // сколько книг дочитано до конца
  daily: {}, // { 'YYYY-MM-DD': { words, ms } }
};

export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function getStats() {
  try {
    const raw = await AsyncStorage.getItem(STATS_KEY);
    if (!raw) return { ...defaults, daily: {} };
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed, daily: parsed.daily || {} };
  } catch {
    return { ...defaults, daily: {} };
  }
}

// Записи статистики идут по очереди, чтобы параллельные вызовы не затирали друг друга
let queue = Promise.resolve();

export function addStats({ words = 0, ms = 0, sessions = 0, booksFinished = 0 }) {
  queue = queue.then(async () => {
    const s = await getStats();
    const key = dayKey();
    const today = s.daily[key] || { words: 0, ms: 0 };
    const daily = { ...s.daily, [key]: { words: today.words + words, ms: today.ms + ms } };
    // Храним не больше года по дням
    const keys = Object.keys(daily).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 370))) delete daily[k];
    const next = {
      totalWordsRead: s.totalWordsRead + words,
      totalReadingTimeMs: s.totalReadingTimeMs + ms,
      sessions: s.sessions + sessions,
      booksFinished: s.booksFinished + booksFinished,
      daily,
    };
    await AsyncStorage.setItem(STATS_KEY, JSON.stringify(next));
    return next;
  }).catch((e) => console.warn('addStats failed', e));
  return queue;
}

export async function resetStats() {
  await AsyncStorage.removeItem(STATS_KEY);
}

/** Сколько дней подряд (включая сегодня или вчера) было хоть какое-то чтение. */
export function readingStreak(daily) {
  let streak = 0;
  const d = new Date();
  // Если сегодня ещё не читали — серия не прерывается, считаем со вчера
  if (!daily[dayKey(d)]?.words) d.setDate(d.getDate() - 1);
  while (daily[dayKey(d)]?.words > 0) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

/** Последние n дней: [{ key, label, words, ms }] от старых к новым. */
export function lastDays(daily, n = 7) {
  const names = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() - (n - 1));
  for (let i = 0; i < n; i++) {
    const key = dayKey(d);
    out.push({ key, label: names[d.getDay()], words: daily[key]?.words || 0, ms: daily[key]?.ms || 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export async function getLastBookId() {
  try {
    return (await AsyncStorage.getItem(LAST_BOOK_KEY)) || null;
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

/** 4523000 → «1 ч 15 мин» */
export function formatDuration(ms) {
  if (!ms || ms < 30000) return ms > 0 ? '< 1 мин' : '0 мин';
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} мин`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

/** Оценка оставшегося времени в мс при данном WPM. */
export function estimateRemainingMs(wordsLeft, wpm) {
  if (!wordsLeft || !wpm) return 0;
  // +15% на паузы у знаков препинания и абзацев, которые делает планировщик слов
  return Math.round((wordsLeft / wpm) * 60000 * 1.15);
}

export function formatNumber(n) {
  return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
}
