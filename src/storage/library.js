import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

const LIBRARY_KEY = '@rsvp:library';
const PROGRESS_PREFIX = '@rsvp:progress:';

const BOOKS_DIR = FileSystem.documentDirectory + 'books/';

async function ensureBooksDir() {
  const info = await FileSystem.getInfoAsync(BOOKS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(BOOKS_DIR, { intermediates: true });
  }
}

// Book shape:
// { id, title, author, format, localPath, addedAt, sizeBytes, wordCount }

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

/**
 * Копируем файл книги в локальную папку приложения, создаём запись в библиотеке.
 */
export async function importBook({ sourceUri, originalName, format, meta }) {
  await ensureBooksDir();

  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeName = originalName.replace(/[^\w.\-а-яА-ЯёЁ ]+/g, '_');
  const targetPath = `${BOOKS_DIR}${id}_${safeName}`;

  // copy, а не move — source может быть в кеше и потом исчезнуть
  await FileSystem.copyAsync({ from: sourceUri, to: targetPath });

  const info = await FileSystem.getInfoAsync(targetPath);

  const book = {
    id,
    title: meta?.title || originalName.replace(/\.[^.]+$/, ''),
    author: meta?.author || 'Неизвестен',
    format,
    localPath: targetPath,
    addedAt: Date.now(),
    sizeBytes: info.size ?? 0,
    wordCount: meta?.wordCount ?? 0,
  };

  const lib = await getLibrary();
  lib.unshift(book);
  await setLibrary(lib);
  return book;
}

export async function deleteBook(bookId) {
  const lib = await getLibrary();
  const book = lib.find((b) => b.id === bookId);
  if (book?.localPath) {
    try {
      await FileSystem.deleteAsync(book.localPath, { idempotent: true });
    } catch (e) {
      console.warn('deleteBook file failed', e);
    }
  }
  await setLibrary(lib.filter((b) => b.id !== bookId));
  await AsyncStorage.removeItem(PROGRESS_PREFIX + bookId);
}

export async function renameBook(bookId, newTitle) {
  const trimmed = (newTitle || '').trim();
  if (!trimmed) return;
  const lib = await getLibrary();
  const idx = lib.findIndex((b) => b.id === bookId);
  if (idx < 0) return;
  lib[idx] = { ...lib[idx], title: trimmed };
  await setLibrary(lib);
}

export async function getProgress(bookId) {
  try {
    const raw = await AsyncStorage.getItem(PROGRESS_PREFIX + bookId);
    return raw ? JSON.parse(raw) : { wordIndex: 0, updatedAt: 0 };
  } catch {
    return { wordIndex: 0, updatedAt: 0 };
  }
}

export async function setProgress(bookId, wordIndex) {
  await AsyncStorage.setItem(
    PROGRESS_PREFIX + bookId,
    JSON.stringify({ wordIndex, updatedAt: Date.now() })
  );
}
