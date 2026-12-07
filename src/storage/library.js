import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  importFile,
  writeTextFile,
  readBytes,
  readText,
  writeText,
  removeFile,
  cachePath,
  writeCover,
  downloadToCache,
} from './fileStore';
import { detectFormat, sniffFormat, parseBookBytes } from '../parsers';

const LIBRARY_KEY = '@rsvp:library';
const PROGRESS_PREFIX = '@rsvp:progress:';
const WELCOME_KEY = '@rsvp:welcomeAdded';

// Меняем, когда парсеры начинают выдавать другой результат — старый кэш перестроится
export const PARSER_VERSION = 3;

// Book: { id, title, author, format, localPath, addedAt, sizeBytes, wordCount, chapterCount, lastOpenedAt, cover?, sourceUrl? }

export async function getLibrary() {
  try {
    const raw = await AsyncStorage.getItem(LIBRARY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('getLibrary failed', e);
    return [];
  }
}

export async function setLibrary(books) {
  await AsyncStorage.setItem(LIBRARY_KEY, JSON.stringify(books));
}

export async function updateBook(bookId, patch) {
  const lib = await getLibrary();
  const idx = lib.findIndex((b) => b.id === bookId);
  if (idx < 0) return null;
  lib[idx] = { ...lib[idx], ...patch };
  await setLibrary(lib);
  return lib[idx];
}

function newId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function safeName(name) {
  return (name || 'book').replace(/[^\w.\-а-яА-ЯёЁ ]+/g, '_').slice(-80);
}

// --- Кэш разобранной книги ---

async function saveCache(bookId, parsed) {
  const payload = {
    v: PARSER_VERSION,
    // слова никогда не содержат пробелов — храним одной строкой, так в разы компактнее
    text: parsed.words.join(' '),
    breaks: parsed.paragraphBreaks,
    chapters: parsed.chapters || [],
  };
  try {
    await writeText(cachePath(bookId), JSON.stringify(payload));
  } catch (e) {
    console.warn('saveCache failed', e);
  }
}

async function loadCache(bookId) {
  const raw = await readText(cachePath(bookId));
  if (!raw) return null;
  try {
    const c = JSON.parse(raw);
    if (c.v !== PARSER_VERSION) return null;
    return {
      words: c.text ? c.text.split(' ') : [],
      paragraphBreaks: c.breaks || [],
      chapters: c.chapters || [],
    };
  } catch {
    return null;
  }
}

/** Слова книги: из кэша, а если его нет — разбираем файл и кэшируем. */
export async function loadBookContent(book) {
  const cached = await loadCache(book.id);
  if (cached && cached.words.length) return cached;
  const bytes = await readBytes(book.localPath);
  const parsed = await parseBookBytes(bytes, book.format, book.sourceUrl);
  await saveCache(book.id, parsed);
  // Книга добавлена до появления обложек — достаём обложку заодно
  if (parsed.cover && !book.cover) {
    try {
      const cover = await writeCover(book.id, parsed.cover.mime, parsed.cover.base64);
      await updateBook(book.id, { cover });
    } catch {}
  }
  return parsed;
}

// --- Добавление книг ---

async function finalizeImport({ id, path, size, name, format, parsed, sourceUrl }) {
  const book = {
    id,
    title: parsed.title || (name || '').replace(/(\.fb2)?\.[^.]+$/i, '') || 'Без названия',
    author: parsed.author || 'Неизвестен',
    format,
    localPath: path,
    addedAt: Date.now(),
    sizeBytes: size,
    wordCount: parsed.words.length,
    chapterCount: parsed.chapters?.length || 0,
    ...(sourceUrl ? { sourceUrl } : {}),
  };
  if (parsed.cover) {
    try {
      book.cover = await writeCover(id, parsed.cover.mime, parsed.cover.base64);
    } catch {}
  }
  await saveCache(id, parsed);
  const lib = await getLibrary();
  lib.unshift(book);
  await setLibrary(lib);
  return book;
}

/**
 * Импорт файла по URI (из пикера или «Открыть с помощью»).
 * name может быть пустым — тогда формат угадываем по содержимому.
 */
export async function importBookFromUri(uri, name, { sourceUrl, onStage } = {}) {
  const stage = stageLogger(onStage);
  const id = newId();
  stage('Копируем файл…');
  const { path, size } = await importFile(uri, `${id}_${safeName(name || 'book')}`);
  try {
    stage('Читаем файл…');
    const bytes = await readBytes(path);
    const format = detectFormat(name) || (await sniffFormat(bytes));
    if (!format) {
      throw new Error('Не удалось распознать формат. Поддерживаются TXT, EPUB, FB2, FB2.ZIP, PDF и HTML.');
    }
    stage('Разбираем текст…');
    const parsed = await parseBookBytes(bytes, format, sourceUrl);
    stage('Сохраняем…');
    const book = await finalizeImport({ id, path, size, name, format, parsed, sourceUrl });
    stage(null);
    return book;
  } catch (e) {
    await removeFile(path);
    throw e;
  }
}

/** Сообщает этап импорта в интерфейс и пишет в лог, сколько занял предыдущий. */
function stageLogger(onStage) {
  let last = Date.now();
  let prev = 'start';
  return (label) => {
    const now = Date.now();
    console.log(`[import] ${prev} ${now - last}ms`);
    last = now;
    prev = label || 'done';
    if (label) onStage?.(label);
  };
}

/** Статья или файл по ссылке: страница → текст статьи, PDF/EPUB/FB2 — как обычная книга. */
export async function importBookFromUrl(rawUrl, { onStage } = {}) {
  let url = (rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(url)) throw new Error('Это не похоже на ссылку');
  onStage?.('Скачиваем страницу…');
  const t0 = Date.now();
  const { uri } = await downloadToCache(url);
  console.log(`[import] download ${Date.now() - t0}ms`);
  try {
    let name = '';
    try {
      name = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || '');
    } catch {}
    if (!detectFormat(name)) name = '';
    return await importBookFromUri(uri, name, { sourceUrl: url, onStage });
  } finally {
    if (!/^blob:/.test(uri)) await removeFile(uri);
    else URL.revokeObjectURL?.(uri);
  }
}

/** Книга из вставленного текста. */
export async function importBookFromText(title, text, author = 'Вставленный текст') {
  const id = newId();
  const { path, size } = await writeTextFile(`${id}_text.txt`, text);
  try {
    const parsed = await parseBookBytes(await readBytes(path), 'txt');
    return await finalizeImport({
      id,
      path,
      size,
      name: '',
      format: 'txt',
      parsed: { ...parsed, title: title?.trim() || firstWords(text), author },
    });
  } catch (e) {
    await removeFile(path);
    throw e;
  }
}

function firstWords(text) {
  const t = text.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  return t.length > 48 ? `${t.slice(0, 48)}…` : t || 'Без названия';
}

/** Один раз кладём в пустую библиотеку книгу-инструкцию. */
export async function ensureWelcomeBook({ title, author, text }) {
  if (await AsyncStorage.getItem(WELCOME_KEY)) return null;
  await AsyncStorage.setItem(WELCOME_KEY, '1');
  const lib = await getLibrary();
  if (lib.length) return null;
  return importBookFromText(title, text, author);
}

export async function deleteBook(bookId) {
  const lib = await getLibrary();
  const book = lib.find((b) => b.id === bookId);
  if (book?.localPath) await removeFile(book.localPath);
  if (book?.cover && !book.cover.startsWith('data:')) await removeFile(book.cover);
  await removeFile(cachePath(bookId));
  await setLibrary(lib.filter((b) => b.id !== bookId));
  await AsyncStorage.removeItem(PROGRESS_PREFIX + bookId);
}

export async function renameBook(bookId, newTitle) {
  const trimmed = (newTitle || '').trim();
  if (!trimmed) return;
  await updateBook(bookId, { title: trimmed });
}

// --- Прогресс ---

export async function getProgress(bookId) {
  try {
    const raw = await AsyncStorage.getItem(PROGRESS_PREFIX + bookId);
    return raw ? JSON.parse(raw) : { wordIndex: 0, updatedAt: 0 };
  } catch {
    return { wordIndex: 0, updatedAt: 0 };
  }
}

export async function setProgress(bookId, wordIndex, extra = {}) {
  const prev = await getProgress(bookId);
  await AsyncStorage.setItem(
    PROGRESS_PREFIX + bookId,
    JSON.stringify({ ...prev, ...extra, wordIndex, updatedAt: Date.now() })
  );
}
