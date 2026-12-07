import JSZip from 'jszip';
import { decodeText } from './bytes';
import { BookBuilder } from './builder';
import { walkMarkup, getAttr, plainText } from './markup';

const BLOCK = new Set([
  'p', 'v', 'subtitle', 'title', 'text-author', 'epigraph', 'poem', 'stanza', 'cite', 'section',
  'empty-line', 'table', 'tr', 'annotation', 'date',
]);

function firstMatch(src, re) {
  const m = src.match(re);
  return m ? m[1] : '';
}

export function parseFb2Text(xml) {
  if (!/<\s*(\w+:)?FictionBook\b/i.test(xml)) throw new Error('Файл FB2 повреждён или не распознан');

  // Метаданные — из <title-info>
  const titleInfo = firstMatch(xml, /<title-info>([\s\S]*?)<\/title-info>/i);
  const title = plainText(firstMatch(titleInfo, /<book-title>([\s\S]*?)<\/book-title>/i)) || null;
  const authorBlock = firstMatch(titleInfo, /<author>([\s\S]*?)<\/author>/i);
  const author =
    [
      plainText(firstMatch(authorBlock, /<first-name>([\s\S]*?)<\/first-name>/i)),
      plainText(firstMatch(authorBlock, /<last-name>([\s\S]*?)<\/last-name>/i)),
    ]
      .filter(Boolean)
      .join(' ') ||
    plainText(firstMatch(authorBlock, /<nickname>([\s\S]*?)<\/nickname>/i)) ||
    null;

  // Тело без картинок (<binary> — это base64, мегабайты мусора)
  const bodyStart = xml.search(/<body[\s>]/i);
  const body = (bodyStart >= 0 ? xml.slice(bodyStart) : xml).replace(/<binary[\s\S]*?<\/binary>/gi, '');

  const b = new BookBuilder();
  let skipDepth = 0; // body name="notes" — сноски, не читаем
  let sectionDepth = 0;
  let titleCapture = null;

  walkMarkup(body, {
    onOpen: (n, attrs, self) => {
      if (n === 'body') {
        const name = getAttr(attrs, 'name');
        if (name && /notes|comments|footnotes/i.test(name)) skipDepth++;
        return;
      }
      if (skipDepth) return;
      if (n === 'section' && !self) sectionDepth++;
      if (n === 'title' && !self && sectionDepth > 0) titleCapture = { text: '', at: -1 };
      if (n === 'a' && /type\s*=\s*["']note["']/i.test(attrs) && !self) {
        // ссылка на сноску [1] — пропускаем
        skipDepth++;
        b._noteLink = true;
        return;
      }
      if (BLOCK.has(n)) b.breakParagraph();
      if (titleCapture && titleCapture.at < 0) titleCapture.at = b.position();
    },
    onClose: (n) => {
      if (n === 'body') {
        if (skipDepth) skipDepth--;
        return;
      }
      if (n === 'a' && b._noteLink) {
        b._noteLink = false;
        if (skipDepth) skipDepth--;
        return;
      }
      if (skipDepth) return;
      if (BLOCK.has(n)) b.breakParagraph();
      if (n === 'title' && titleCapture) {
        const t = titleCapture.text.replace(/\s+/g, ' ').trim();
        if (t) b.chapters.push({ title: t.slice(0, 120), index: titleCapture.at, level: Math.max(1, sectionDepth) });
        titleCapture = null;
      }
      if (n === 'section' && sectionDepth > 0) sectionDepth--;
    },
    onText: (t) => {
      if (skipDepth) return;
      if (titleCapture) titleCapture.text += t + ' ';
      b.text(t);
    },
  });

  const result = b.finish();
  if (!result.words.length) throw new Error('В FB2 не найден текст');
  // Склеиваем «Часть первая» + «Глава 1» на одной позиции
  const chapters = [];
  for (const c of result.chapters.sort((x, y) => x.index - y.index)) {
    const last = chapters[chapters.length - 1];
    if (last && last.index === c.index) last.title = `${last.title}. ${c.title}`.slice(0, 120);
    else chapters.push(c);
  }
  return { title, author, ...result, chapters, cover: readFb2Cover(xml, titleInfo) };
}

/** <coverpage><image l:href="#cover.jpg"/></coverpage> → <binary id="cover.jpg">base64</binary> */
function readFb2Cover(xml, titleInfo) {
  try {
    const coverpage = firstMatch(titleInfo, /<coverpage>([\s\S]*?)<\/coverpage>/i);
    const href = coverpage.match(/href\s*=\s*["']#?([^"']+)["']/i)?.[1];
    if (!href) return null;
    const esc = href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const bin = xml.match(new RegExp(`<binary\\b([^>]*\\bid\\s*=\\s*["']${esc}["'][^>]*)>([\\s\\S]*?)</binary>`, 'i'));
    if (!bin) return null;
    const mime = (bin[1].match(/content-type\s*=\s*["']([^"']+)["']/i)?.[1] || 'image/jpeg').toLowerCase();
    const base64 = bin[2].replace(/\s+/g, '');
    if (!base64 || base64.length > 4 * 1024 * 1024) return null;
    return { mime, base64 };
  } catch {
    return null;
  }
}

export function parseFb2Bytes(bytes) {
  return parseFb2Text(decodeText(bytes));
}

/** .fb2.zip — архив с одной книгой внутри (так раздают почти все библиотеки). */
export async function parseFb2ZipBytes(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const name = Object.keys(zip.files).find((k) => /\.fb2$/i.test(k) && !zip.files[k].dir);
  if (!name) throw new Error('В архиве нет файла .fb2');
  const inner = await zip.file(name).async('uint8array');
  return parseFb2Bytes(inner);
}
