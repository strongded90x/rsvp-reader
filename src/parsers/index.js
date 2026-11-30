import JSZip from 'jszip';
import { parseTxtBytes } from './txt';
import { parseEpubBytes } from './epub';
import { parseFb2Bytes, parseFb2ZipBytes } from './fb2';
import { extractPdf } from './pdf';
import { bytesToLatin1 } from './bytes';

export const SUPPORTED_LABEL = 'TXT, EPUB, FB2, FB2.ZIP, PDF';

/**
 * Формат по имени файла. Возвращает null, если по имени не понять.
 * На выходе парсера: { title, author, words: string[], paragraphBreaks: number[], chapters: {title,index,level}[] }
 */
export function detectFormat(fileName) {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.fb2.zip') || lower.endsWith('.fbz')) return 'fb2zip';
  if (lower.endsWith('.txt') || lower.endsWith('.text') || lower.endsWith('.md')) return 'txt';
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.fb2')) return 'fb2';
  if (lower.endsWith('.pdf')) return 'pdf';
  return null;
}

/** Формат по содержимому — когда имени нет (файл пришёл через «Открыть с помощью»). */
export async function sniffFormat(bytes) {
  const head = bytesToLatin1(bytes.subarray(0, 1024));
  if (head.startsWith('%PDF') || head.indexOf('%PDF-') >= 0) return 'pdf';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    // ZIP: это EPUB или упакованный FB2
    if (head.indexOf('mimetypeapplication/epub+zip') >= 0) return 'epub';
    try {
      const zip = await JSZip.loadAsync(bytes);
      const names = Object.keys(zip.files);
      if (names.some((n) => /META-INF\/container\.xml$/i.test(n))) return 'epub';
      if (names.some((n) => /\.fb2$/i.test(n))) return 'fb2zip';
    } catch {}
    return null;
  }
  if (/<\s*(\w+:)?FictionBook\b/i.test(head) || /<\?xml[^>]*\?>\s*<FictionBook/i.test(head)) return 'fb2';
  // Похоже на текст: нет нулевых байтов в начале
  for (let i = 0; i < Math.min(bytes.length, 4096); i++) {
    if (bytes[i] === 0 && !(bytes[0] === 0xff || bytes[0] === 0xfe)) return null;
  }
  return 'txt';
}

export async function parseBookBytes(bytes, format) {
  switch (format) {
    case 'txt':
      return parseTxtBytes(bytes);
    case 'epub':
      return parseEpubBytes(bytes);
    case 'fb2':
      return parseFb2Bytes(bytes);
    case 'fb2zip':
      return parseFb2ZipBytes(bytes);
    case 'pdf':
      return extractPdf(bytes);
    default:
      throw new Error(`Неизвестный формат: ${format}`);
  }
}

/** Подпись формата для бейджа в библиотеке. */
export function formatLabel(format) {
  return format === 'fb2zip' ? 'FB2' : (format || '?').toUpperCase();
}
