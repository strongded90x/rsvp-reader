import { readTextFile, textToWords } from './utils';

export async function parseTxt(path) {
  const raw = await readTextFile(path);
  const { words, paragraphBreaks } = textToWords(raw);
  return {
    title: null,
    author: null,
    words,
    paragraphBreaks,
  };
}
