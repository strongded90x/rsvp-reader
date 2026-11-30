import { parseTxt } from './txt';
import { parseEpub } from './epub';
import { parseFb2 } from './fb2';
import { parsePdf } from './pdf';

// Реэкспорт утилит для обратной совместимости
export { textToWords, readTextFile } from './utils';

/**
 * Единый интерфейс парсера.
 * На выходе: { title, author, words: string[], paragraphBreaks: Set<number> }
 */
export function detectFormat(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.fb2')) return 'fb2';
  if (lower.endsWith('.pdf')) return 'pdf';
  return null;
}

export async function parseBook(localPath, format) {
  switch (format) {
    case 'txt':
      return parseTxt(localPath);
    case 'epub':
      return parseEpub(localPath);
    case 'fb2':
      return parseFb2(localPath);
    case 'pdf':
      return parsePdf(localPath);
    default:
      throw new Error(`Неизвестный формат: ${format}`);
  }
}
