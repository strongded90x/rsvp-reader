import * as FileSystem from 'expo-file-system/legacy';

/**
 * Превращает сплошной текст в массив слов и считает границы абзацев.
 * Абзац = строки, отделённые пустой строкой или двумя переносами.
 */
export function textToWords(raw) {
  const normalized = raw.replace(/\r\n?/g, '\n');
  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const words = [];
  const paragraphBreaks = new Set();

  for (const p of paragraphs) {
    paragraphBreaks.add(words.length);
    for (const w of p.split(' ')) {
      if (w) words.push(w);
    }
  }

  return { words, paragraphBreaks };
}

export async function readTextFile(path) {
  return FileSystem.readAsStringAsync(path, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}
