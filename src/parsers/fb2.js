import { XMLParser } from 'fast-xml-parser';
import { readTextFile, textToWords } from './utils';

const parser = new XMLParser({
  ignoreAttributes: false,
  preserveOrder: false,
  trimValues: true,
  // Возвращаем массив, даже если элемент один
  isArray: (name) => ['section', 'p', 'v', 'subtitle', 'body'].includes(name),
});

function collectText(node) {
  // Рекурсивно собираем весь текст из узла FB2, сохраняя абзацы (\n\n).
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join('\n\n');

  let out = '';
  for (const key of Object.keys(node)) {
    if (key.startsWith('@_') || key === '#text') continue;
    const child = node[key];
    if (key === 'p' || key === 'v' || key === 'subtitle' || key === 'title') {
      // каждый параграф/строка стиха отделяется \n\n
      const arr = Array.isArray(child) ? child : [child];
      for (const c of arr) {
        out += collectText(c) + '\n\n';
      }
    } else {
      out += collectText(child);
    }
  }
  if (node['#text']) out += node['#text'];
  return out;
}

export async function parseFb2(path) {
  const raw = await readTextFile(path);
  const doc = parser.parse(raw);

  const fb = doc?.FictionBook || doc?.fictionbook;
  if (!fb) throw new Error('Файл FB2 повреждён или не распознан');

  // Метаданные
  const titleInfo = fb?.description?.['title-info'] || {};
  const title = collectText(titleInfo['book-title'])?.trim() || null;

  let author = null;
  const a = titleInfo.author;
  if (a) {
    const aNode = Array.isArray(a) ? a[0] : a;
    const first = collectText(aNode['first-name'])?.trim() || '';
    const last = collectText(aNode['last-name'])?.trim() || '';
    author = [first, last].filter(Boolean).join(' ') || null;
  }

  // Основной текст
  const bodies = fb.body ? (Array.isArray(fb.body) ? fb.body : [fb.body]) : [];
  const bodyText = bodies.map(collectText).join('\n\n');

  const { words, paragraphBreaks } = textToWords(bodyText);

  return { title, author, words, paragraphBreaks };
}
