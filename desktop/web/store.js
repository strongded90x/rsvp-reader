// Книги, прогресс, статистика и настройки. Книги и их разобранный текст — в IndexedDB,
// мелочь — в localStorage. Парсеры общие с мобильным приложением (src/parsers).
import { detectFormat, sniffFormat, parseBookBytes } from '../../src/parsers/index.js';
import { encodeUtf8 } from '../../src/parsers/bytes.js';
import { fetchBytes } from './platform.js';

const PARSER_VERSION = 3;
const DB_NAME = 'rsvp-desktop';

// --- IndexedDB -----------------------------------------------------------------

let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('books', { keyPath: 'id' });
        d.createObjectStore('content');
        d.createObjectStore('files');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
  });
}
const get = (s, k) => tx(s, 'readonly', (o) => o.get(k));
const put = (s, v, k) => tx(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k)));
const del = (s, k) => tx(s, 'readwrite', (o) => o.delete(k));
const all = (s) => tx(s, 'readonly', (o) => o.getAll());

// --- Библиотека ------------------------------------------------------------------

export async function listBooks() {
  const books = await all('books');
  return books.sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt));
}

export const getBook = (id) => get('books', id);
export const updateBook = async (id, patch) => {
  const b = await get('books', id);
  if (!b) return null;
  const nb = { ...b, ...patch };
  await put('books', nb);
  return nb;
};

function packContent(parsed) {
  return {
    v: PARSER_VERSION,
    text: parsed.words.join(' '),
    breaks: parsed.paragraphBreaks,
    chapters: parsed.chapters || [],
  };
}

function unpackContent(c) {
  const words = c.text ? c.text.split(' ') : [];
  const breaksArr = (c.breaks || []).slice().sort((a, b) => a - b);
  return { words, breaksArr, breaks: new Set(breaksArr), chapters: c.chapters || [] };
}

export async function loadContent(book) {
  const c = await get('content', book.id);
  if (c && c.v === PARSER_VERSION) return unpackContent(c);
  // Парсер обновился — разбираем исходный файл заново
  const bytes = await get('files', book.id);
  if (!bytes) throw new Error('Файл книги не найден');
  const parsed = await parseBookBytes(bytes, book.format, book.sourceUrl);
  const packed = packContent(parsed);
  await put('content', packed, book.id);
  return unpackContent(packed);
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function addBookFromBytes(bytes, name = '', sourceUrl = undefined) {
  const format = detectFormat(name) || (await sniffFormat(bytes));
  if (!format) throw new Error('Не удалось распознать формат. Подходят TXT, EPUB, FB2, FB2.ZIP, PDF и HTML.');
  const parsed = await parseBookBytes(bytes, format, sourceUrl);
  if (!parsed.words.length) throw new Error('В файле не нашлось текста');
  const id = newId();
  const book = {
    id,
    title: parsed.title || name.replace(/(\.fb2)?\.[^.]+$/i, '') || 'Без названия',
    author: parsed.author || '',
    format,
    sourceUrl,
    addedAt: Date.now(),
    wordCount: parsed.words.length,
    chapterCount: (parsed.chapters || []).length,
    cover: parsed.cover ? `data:${parsed.cover.mime};base64,${parsed.cover.base64}` : null,
  };
  await put('files', bytes, id);
  await put('content', packContent(parsed), id);
  await put('books', book);
  return book;
}

export async function addBookFromText(text, title) {
  const clean = text.trim();
  const auto = clean.replace(/\s+/g, ' ').split(' ').slice(0, 7).join(' ');
  const book = await addBookFromBytes(encodeUtf8(clean), 'text.txt');
  return updateBook(book.id, {
    title: (title || '').trim() || (auto.length > 56 ? `${auto.slice(0, 56)}…` : auto),
    author: 'Вставленный текст',
  });
}

export async function addBookFromUrl(raw) {
  let url = raw.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const bytes = await fetchBytes(url);
  let name = '';
  try {
    name = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || '');
  } catch {}
  if (!detectFormat(name)) name = '';
  return addBookFromBytes(bytes, name, url);
}

export async function deleteBook(id) {
  await del('books', id);
  await del('content', id);
  await del('files', id);
  localStorage.removeItem(`rsvp:progress:${id}`);
}

// --- Прогресс --------------------------------------------------------------------

export function getProgress(id) {
  try {
    return JSON.parse(localStorage.getItem(`rsvp:progress:${id}`)) || { idx: 0 };
  } catch {
    return { idx: 0 };
  }
}

export function setProgress(id, idx, extra = {}) {
  const prev = getProgress(id);
  localStorage.setItem(`rsvp:progress:${id}`, JSON.stringify({ ...prev, ...extra, idx, at: Date.now() }));
}

// --- Статистика -----------------------------------------------------------------

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getStats() {
  try {
    return { total: 0, ms: 0, finished: 0, daily: {}, ...JSON.parse(localStorage.getItem('rsvp:stats')) };
  } catch {
    return { total: 0, ms: 0, finished: 0, daily: {} };
  }
}

export function addStats(words, ms, finished = 0) {
  if (!words && !ms && !finished) return;
  const s = getStats();
  const k = dayKey();
  s.total += words;
  s.ms += ms;
  s.finished += finished;
  s.daily[k] = (s.daily[k] || 0) + words;
  localStorage.setItem('rsvp:stats', JSON.stringify(s));
}

export function streak(daily) {
  let n = 0;
  const d = new Date();
  if (!daily[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (daily[dayKey(d)] > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

// --- Настройки -------------------------------------------------------------------

export const DEFAULTS = {
  theme: 'dark', // dark | light | sepia | auto
  font: 'sans', // sans | serif | mono
  size: 72,
  wpm: 350,
  chunk: 1,
  context: 'pause', // off | pause | always
  ramp: true,
  goal: 3000,
};

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('rsvp:settings')) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  localStorage.setItem('rsvp:settings', JSON.stringify(s));
}

export const lastBookId = () => localStorage.getItem('rsvp:last');
export const setLastBookId = (id) => localStorage.setItem('rsvp:last', id);
