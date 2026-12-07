/**
 * Файлы книг на устройстве (Android/iOS). Для браузера — fileStore.web.js (IndexedDB),
 * Metro сам подставит нужную реализацию.
 */
import * as FS from 'expo-file-system/legacy';
import { base64ToBytes } from '../parsers/bytes';

export const BOOKS_DIR = FS.documentDirectory + 'books/';

async function ensureDir() {
  const info = await FS.getInfoAsync(BOOKS_DIR);
  if (!info.exists) await FS.makeDirectoryAsync(BOOKS_DIR, { intermediates: true });
}

/** Копирует файл (file:// или content://) в папку приложения. */
export async function importFile(sourceUri, fileName) {
  await ensureDir();
  const path = BOOKS_DIR + fileName;
  // copy, а не move — источник может лежать в кеше и исчезнуть
  await FS.copyAsync({ from: sourceUri, to: path });
  const info = await FS.getInfoAsync(path);
  return { path, size: info.size ?? 0 };
}

export async function writeTextFile(fileName, text) {
  await ensureDir();
  const path = BOOKS_DIR + fileName;
  await FS.writeAsStringAsync(path, text, { encoding: FS.EncodingType.UTF8 });
  const info = await FS.getInfoAsync(path);
  return { path, size: info.size ?? text.length };
}

export async function readBytes(path) {
  const b64 = await FS.readAsStringAsync(path, { encoding: FS.EncodingType.Base64 });
  return base64ToBytes(b64);
}

export async function readText(path) {
  try {
    const info = await FS.getInfoAsync(path);
    if (!info.exists) return null;
    return await FS.readAsStringAsync(path, { encoding: FS.EncodingType.UTF8 });
  } catch {
    return null;
  }
}

export async function writeText(path, text) {
  await ensureDir();
  await FS.writeAsStringAsync(path, text, { encoding: FS.EncodingType.UTF8 });
}

export async function removeFile(path) {
  try {
    await FS.deleteAsync(path, { idempotent: true });
  } catch {}
}

export function cachePath(bookId) {
  return `${BOOKS_DIR}${bookId}.cache.json`;
}

const UA = 'Mozilla/5.0 (Linux; Android 14) RSVPReader/1.2 (+https://github.com/strongded90x/rsvp-reader)';

function coverExt(mime) {
  if (/png/.test(mime)) return 'png';
  if (/gif/.test(mime)) return 'gif';
  if (/webp/.test(mime)) return 'webp';
  return 'jpg';
}

/** Сохраняет обложку, возвращает URI для <Image>. */
export async function writeCover(bookId, mime, base64) {
  await ensureDir();
  const path = `${BOOKS_DIR}${bookId}.cover.${coverExt(mime)}`;
  await FS.writeAsStringAsync(path, base64, { encoding: FS.EncodingType.Base64 });
  return path;
}

/** Скачивает страницу/файл во временную папку. */
export async function downloadToCache(url) {
  const target = `${FS.cacheDirectory}dl_${Date.now()}`;
  let res;
  try {
    res = await FS.downloadAsync(url, target, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/pdf,application/epub+zip,*/*' },
    });
  } catch (e) {
    throw new Error(`Не удалось скачать: ${e?.message || 'нет связи'}`);
  }
  if (res.status >= 400) {
    await removeFile(target);
    throw new Error(`Сайт ответил ошибкой ${res.status}`);
  }
  return { uri: res.uri };
}
