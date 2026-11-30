import { decodeText } from './bytes';
import { buildFromPlainText } from './builder';

export function parseTxtBytes(bytes) {
  const text = decodeText(bytes);
  const result = buildFromPlainText(text);
  if (!result.words.length) throw new Error('Файл пустой');
  return { title: null, author: null, ...result };
}
