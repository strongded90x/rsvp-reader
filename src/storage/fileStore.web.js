/**
 * Веб-версия хранилища файлов: IndexedDB вместо файловой системы.
 * Позволяет пользоваться читалкой прямо в браузере (npx expo start --web).
 */
import { encodeUtf8, decodeUtf8 } from '../parsers/bytes';

export const BOOKS_DIR = 'idb://books/';
const DB_NAME = 'rsvp-reader';
const STORE = 'files';

let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

const put = (key, value) => tx('readwrite', (s) => s.put(value, key));
const get = (key) => tx('readonly', (s) => s.get(key));
const del = (key) => tx('readwrite', (s) => s.delete(key));

export async function importFile(sourceUri, fileName) {
  const resp = await fetch(sourceUri);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const path = BOOKS_DIR + fileName;
  await put(path, bytes);
  return { path, size: bytes.length };
}

export async function writeTextFile(fileName, text) {
  const bytes = encodeUtf8(text);
  const path = BOOKS_DIR + fileName;
  await put(path, bytes);
  return { path, size: bytes.length };
}

export async function readBytes(path) {
  const v = await get(path);
  if (!v) throw new Error('Файл книги не найден');
  return v instanceof Uint8Array ? v : new Uint8Array(v);
}

export async function readText(path) {
  const v = await get(path);
  if (v == null) return null;
  return typeof v === 'string' ? v : decodeUtf8(v instanceof Uint8Array ? v : new Uint8Array(v));
}

export async function writeText(path, text) {
  await put(path, text);
}

export async function removeFile(path) {
  try {
    await del(path);
  } catch {}
}

export function cachePath(bookId) {
  return `${BOOKS_DIR}${bookId}.cache.json`;
}

/** В браузере обложку храним прямо как data: URI. */
export async function writeCover(bookId, mime, base64) {
  return `data:${mime};base64,${base64}`;
}

export async function downloadToCache(url) {
  let resp;
  try {
    resp = await fetch(url);
  } catch {
    throw new Error('Браузер не дал скачать страницу (сайт запрещает загрузку с других сайтов). В приложении на телефоне это работает.');
  }
  if (!resp.ok) throw new Error(`Сайт ответил ошибкой ${resp.status}`);
  return { uri: URL.createObjectURL(await resp.blob()) };
}
