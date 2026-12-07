import JSZip from 'jszip';
import { BookBuilder } from './builder';
import { walkMarkup, getAttr, plainText, decodeEntities } from './markup';

const BLOCK = new Set([
  'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'tr', 'blockquote', 'section',
  'article', 'aside', 'header', 'footer', 'figure', 'figcaption', 'pre', 'dd', 'dt', 'dl', 'table',
  'body', 'hr', 'br', 'td', 'th', 'nav',
]);
const SKIP = new Set(['head', 'script', 'style', 'svg', 'math', 'title']);
const HEADING = new Set(['h1', 'h2', 'h3']);

function dirOf(path) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
}

/** «OEBPS/text/../images/a.xhtml» → «OEBPS/images/a.xhtml» */
function normalizePath(path) {
  const out = [];
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

function resolveHref(base, href) {
  let clean = (href || '').split('#')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {}
  return normalizePath(dirOf(base) + clean);
}

function findFile(zip, path) {
  return (
    zip.file(path) ||
    zip.file(Object.keys(zip.files).find((k) => k.toLowerCase() === path.toLowerCase()) || '\u0000')
  );
}

/** Метки оглавления: файл → название (из nav.xhtml в EPUB3 или toc.ncx в EPUB2). */
async function readToc(zip, opf, opfPath, manifest) {
  const map = new Map();
  const add = (file, label, level) => {
    if (!file || !label || map.has(file)) return;
    map.set(file, { label, level });
  };

  // EPUB 3: <item properties="nav">
  const navItem = manifest.find((it) => /\bnav\b/.test(it.properties || ''));
  if (navItem) {
    const navPath = resolveHref(opfPath, navItem.href);
    const f = findFile(zip, navPath);
    if (f) {
      const html = await f.async('string');
      const tocNav = html.match(/<nav[^>]*epub:type\s*=\s*["']toc["'][\s\S]*?<\/nav>/i)?.[0] || html;
      let depth = 0;
      let href = null;
      let text = '';
      walkMarkup(tocNav, {
        onOpen: (n, attrs) => {
          if (n === 'ol') depth++;
          if (n === 'a') {
            href = getAttr(attrs, 'href');
            text = '';
          }
        },
        onClose: (n) => {
          if (n === 'ol') depth--;
          if (n === 'a' && href) {
            add(resolveHref(navPath, href), text.replace(/\s+/g, ' ').trim(), Math.max(1, depth));
            href = null;
          }
        },
        onText: (t) => {
          if (href) text += t;
        },
      });
    }
  }

  // EPUB 2: toc.ncx
  if (!map.size) {
    const tocId = opf.match(/<spine[^>]*\btoc\s*=\s*["']([^"']+)["']/i)?.[1];
    const ncxItem =
      manifest.find((it) => it.id === tocId) ||
      manifest.find((it) => /ncx/.test(it.mediaType || '') || /\.ncx$/i.test(it.href));
    if (ncxItem) {
      const ncxPath = resolveHref(opfPath, ncxItem.href);
      const f = findFile(zip, ncxPath);
      if (f) {
        const ncx = await f.async('string');
        let depth = 0;
        const stack = [];
        walkMarkup(ncx, {
          onOpen: (n, attrs) => {
            if (n === 'navpoint') {
              depth++;
              stack.push({ label: '', src: null, depth });
            }
            if (n === 'content' && stack.length) stack[stack.length - 1].src = getAttr(attrs, 'src');
            if (n === 'text' && stack.length) stack[stack.length - 1].inText = true;
          },
          onClose: (n) => {
            if (n === 'text' && stack.length) stack[stack.length - 1].inText = false;
            if (n === 'navpoint') {
              const np = stack.pop();
              depth--;
              if (np?.src) add(resolveHref(ncxPath, np.src), np.label.replace(/\s+/g, ' ').trim(), np.depth);
            }
          },
          onText: (t) => {
            const top = stack[stack.length - 1];
            if (top?.inText) top.label += t;
          },
        });
      }
    }
  }
  return map;
}

function parseManifest(opf) {
  const items = [];
  const re = /<(?:\w+:)?item\b([^>]*)\/?>/gi;
  let m;
  while ((m = re.exec(opf))) {
    const a = m[1];
    items.push({
      id: getAttr(a, 'id'),
      href: getAttr(a, 'href'),
      mediaType: getAttr(a, 'media-type'),
      properties: getAttr(a, 'properties'),
    });
  }
  return items;
}

function parseSpine(opf) {
  const out = [];
  const spine = opf.match(/<(?:\w+:)?spine\b[\s\S]*?<\/(?:\w+:)?spine>/i)?.[0] || '';
  const re = /<(?:\w+:)?itemref\b([^>]*)\/?>/gi;
  let m;
  while ((m = re.exec(spine))) {
    const linear = getAttr(m[1], 'linear');
    out.push({ idref: getAttr(m[1], 'idref'), linear: linear !== 'no' });
  }
  return out;
}

function metaField(opf, name) {
  const m = opf.match(new RegExp(`<dc:${name}\\b[^>]*>([\\s\\S]*?)</dc:${name}>`, 'i'));
  return m ? decodeEntities(plainText(m[1])) || null : null;
}

export async function parseEpubBytes(bytes) {
  const zip = await JSZip.loadAsync(bytes);

  const container = findFile(zip, 'META-INF/container.xml');
  if (!container) throw new Error('EPUB повреждён: нет META-INF/container.xml');
  const containerXml = await container.async('string');
  const opfPath = normalizePath(containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i)?.[1] || '');
  const opfFile = opfPath && findFile(zip, opfPath);
  if (!opfFile) throw new Error('EPUB повреждён: не найден файл описания (OPF)');
  const opf = await opfFile.async('string');

  const manifest = parseManifest(opf);
  const byId = new Map(manifest.map((it) => [it.id, it]));
  const spine = parseSpine(opf);
  const toc = await readToc(zip, opf, opfPath, manifest);
  const useToc = toc.size >= 2;

  const b = new BookBuilder();
  for (const ref of spine) {
    const item = byId.get(ref.idref);
    if (!item?.href) continue;
    if (item.mediaType && !/html|xml/i.test(item.mediaType)) continue;
    const path = resolveHref(opfPath, item.href);
    const entry = findFile(zip, path);
    if (!entry) continue;
    let html;
    try {
      html = await entry.async('string');
    } catch {
      continue;
    }

    const tocEntry = toc.get(path);
    if (useToc && tocEntry) b.chapter(tocEntry.label, tocEntry.level);

    let skipDepth = 0;
    let heading = null;
    walkMarkup(html, {
      onOpen: (n, attrs, self) => {
        if (SKIP.has(n)) {
          skipDepth++; // для <x/> onClose тоже вызовется и уменьшит счётчик
          return;
        }
        if (skipDepth) return;
        if (BLOCK.has(n)) b.breakParagraph();
        // Сноски-цифры вида <sup><a>1</a></sup> не читаем
        if (n === 'sup') {
          skipDepth++;
          return;
        }
        if (!useToc && HEADING.has(n) && !self) {
          heading = { tag: n, text: '', at: b.position() };
        }
      },
      onClose: (n) => {
        if (SKIP.has(n) || n === 'sup') {
          if (skipDepth) skipDepth--;
          return;
        }
        if (skipDepth) return;
        if (heading && n === heading.tag) {
          const title = heading.text.replace(/\s+/g, ' ').trim();
          if (title) {
            b.breakParagraph();
            const level = n === 'h1' ? 1 : n === 'h2' ? 2 : 3;
            b.chapters.push({ title: title.slice(0, 120), index: heading.at, level });
          }
          heading = null;
        }
        if (BLOCK.has(n)) b.breakParagraph();
      },
      onText: (t) => {
        if (skipDepth) return;
        if (heading) heading.text += t;
        b.text(t);
      },
    });
    b.breakParagraph();
  }

  const result = b.finish();
  // Заголовки по h1–h3 могут повторяться — убираем дубли на одной позиции
  const seen = new Set();
  result.chapters = result.chapters
    .sort((x, y) => x.index - y.index)
    .filter((c) => {
      const key = `${c.index}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  if (!result.words.length) throw new Error('В EPUB не найден текст');

  let cover = null;
  try {
    cover = await readCover(zip, opf, opfPath, manifest);
  } catch {}

  return {
    title: metaField(opf, 'title'),
    author: metaField(opf, 'creator'),
    ...result,
    cover,
  };
}

const IMAGE_TYPE = /^image\/(jpeg|jpg|png|gif|webp)$/i;

/** Обложка: EPUB3 properties="cover-image", EPUB2 <meta name="cover">, либо картинка с «cover» в имени. */
async function readCover(zip, opf, opfPath, manifest) {
  const images = manifest.filter((it) => IMAGE_TYPE.test(it.mediaType || ''));
  let item = images.find((it) => /\bcover-image\b/.test(it.properties || ''));
  if (!item) {
    const metaTag = opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i)?.[0];
    const id = metaTag && getAttr(metaTag, 'content');
    if (id) item = images.find((it) => it.id === id) || images.find((it) => it.href === id);
  }
  if (!item) item = images.find((it) => /cover/i.test(`${it.id} ${it.href}`));
  if (!item) return null;
  const file = findFile(zip, resolveHref(opfPath, item.href));
  if (!file) return null;
  const base64 = await file.async('base64');
  // Слишком большие обложки (>3 МБ) не храним
  if (base64.length > 4 * 1024 * 1024) return null;
  return { mime: item.mediaType.toLowerCase().replace('jpg', 'jpeg'), base64 };
}
