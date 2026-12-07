/**
 * HTML-страница → книга. «Режим чтения» без DOM:
 * размечаем абзацы по их контейнерам, находим контейнер с самым «плотным» текстом
 * (как Readability), выкидываем меню, подвалы, рекламу и списки ссылок.
 */
import { decodeText } from './bytes';
import { BookBuilder } from './builder';
import { walkMarkup, getAttr, plainText, decodeEntities } from './markup';

const SKIP = new Set([
  'script', 'style', 'noscript', 'svg', 'math', 'head', 'nav', 'footer', 'aside', 'form',
  'button', 'select', 'textarea', 'iframe', 'template', 'figure', 'video', 'audio', 'canvas',
]);
const CONTAINERS = new Set(['div', 'article', 'section', 'main', 'body', 'td', 'header']);
const PARA = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'li', 'blockquote', 'pre', 'dd']);
const JUNK_CLASS =
  /(comment|sidebar|footer|header|menu|nav|share|social|related|promo|advert|banner|cookie|subscribe|popup|modal|breadcrumb|tags|meta|author-info|recommend|widget|sponsor)/i;
const TAIL_SECTIONS =
  /^(references|see also|notes|external links|further reading|bibliography|примечания|литература|ссылки|см\. также|источники|комментарии)$/i;
const GOOD_CLASS =/(article|content|post|entry|story|text|body|main|blog|news)/i;

function metaContent(html, prop) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)\\s*=\\s*["']${prop}["'][^>]*>`,
    'i'
  );
  const tag = html.match(re)?.[0];
  return tag ? (getAttr(tag, 'content') || '').trim() : '';
}

/** «Заголовок статьи — Название сайта» → «Заголовок статьи» */
function cleanTitle(t) {
  if (!t) return t;
  const m = t.match(/^(.{15,}?)\s+[-—–|·]\s+[^-—–|·]{2,40}$/);
  return (m ? m[1] : t).trim();
}

export function extractArticle(html, url = '') {
  const title = cleanTitle(
    metaContent(html, 'og:title') ||
    plainText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '') ||
    plainText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
    null
  );
  const author = metaContent(html, 'author') || metaContent(html, 'article:author') || siteName(html, url);

  // 1) Проходим документ, собирая абзацы с цепочкой контейнеров-предков
  const containers = []; // { id, score, junk, good }
  const stack = []; // открытые контейнеры (id)
  const tagStack = [];
  const paras = []; // { text, linkChars, tag, chain }
  let skip = 0;
  let cur = null;
  let inLink = 0;

  walkMarkup(html, {
    onOpen: (n, attrs, self) => {
      if (SKIP.has(n)) {
        skip++; // для <x/> onClose вызовется и уменьшит
        return;
      }
      if (skip) return;
      if (CONTAINERS.has(n) && !self) {
        const cls = `${getAttr(attrs, 'class') || ''} ${getAttr(attrs, 'id') || ''} ${getAttr(attrs, 'role') || ''}`;
        const itemprop = getAttr(attrs, 'itemprop') || '';
        const c = {
          id: containers.length,
          score: 0,
          junk: JUNK_CLASS.test(cls) && !GOOD_CLASS.test(cls),
          good: GOOD_CLASS.test(cls) || n === 'article' || n === 'main' || /articleBody/i.test(itemprop),
        };
        containers.push(c);
        stack.push(c.id);
        tagStack.push(n);
      }
      if (PARA.has(n) && !self) {
        if (cur) finishPara();
        cur = { text: '', linkChars: 0, tag: n, chain: stack.slice() };
      }
      if (n === 'br' && cur) cur.text += ' ';
      if (n === 'a' && !self) inLink++;
    },
    onClose: (n) => {
      if (SKIP.has(n)) {
        if (skip) skip--;
        return;
      }
      if (skip) return;
      if (n === 'a' && inLink) inLink--;
      if (PARA.has(n) && cur && cur.tag === n) finishPara();
      if (CONTAINERS.has(n)) {
        const k = tagStack.lastIndexOf(n);
        if (k >= 0) {
          stack.splice(k);
          tagStack.splice(k);
        }
      }
    },
    onText: (t) => {
      if (skip) return;
      if (!cur) {
        // «Голый» текст прямо в div (бывает на старых сайтах) — тоже абзац
        if (t.trim().length < 80) return;
        cur = { text: '', linkChars: 0, tag: 'div', chain: stack.slice() };
      }
      cur.text += t;
      if (inLink) cur.linkChars += t.length;
    },
  });
  if (cur) finishPara();

  function finishPara() {
    const text = decodeEntities(cur.text).replace(/\s+/g, ' ').trim();
    if (text) paras.push({ ...cur, text });
    cur = null;
  }

  // 2) Очки контейнерам: длинные абзацы с запятыми — признак статьи
  for (const p of paras) {
    if (p.tag !== 'p' && p.tag !== 'div' && p.tag !== 'pre') continue;
    if (p.text.length < 25) continue;
    if (p.linkChars > p.text.length * 0.5) continue;
    const pts = 1 + (p.text.match(/,/g) || []).length + Math.min(3, Math.floor(p.text.length / 100));
    const chain = p.chain;
    if (chain.length) containers[chain[chain.length - 1]].score += pts;
    if (chain.length > 1) containers[chain[chain.length - 2]].score += pts / 2;
    if (chain.length > 2) containers[chain[chain.length - 3]].score += pts / 4;
  }
  let best = null;
  for (const c of containers) {
    const s = c.score * (c.junk ? 0.2 : 1) * (c.good ? 1.25 : 1);
    if (!best || s > best.s) best = { id: c.id, s };
  }

  // 3) Берём абзацы из лучшего контейнера
  const b = new BookBuilder();
  if (title) {
    b.text(title);
    b.breakParagraph();
  }
  const chosen = paras.filter((p) => {
    if (best && best.s > 0 && !p.chain.includes(best.id)) return false;
    if (p.linkChars > p.text.length * 0.6 && p.tag !== 'h2' && p.tag !== 'h3') return false;
    if (p.chain.some((id) => containers[id].junk && id !== best?.id && !p.chain.includes(best?.id))) return false;
    return true;
  });
  let prevTitle = title ? title.toLowerCase() : '';
  for (const p of chosen) {
    if (/^h[1-4]$/.test(p.tag)) {
      // Служебные хвосты статей (Википедия и блоги) не читаем
      if (TAIL_SECTIONS.test(p.text.replace(/\[.*?\]/g, '').trim())) break;
      if (p.text.toLowerCase() === prevTitle) continue; // заголовок дублирует title
      b.chapter(p.text, p.tag === 'h1' || p.tag === 'h2' ? 1 : 2);
      prevTitle = '';
    }
    b.text(p.text);
    b.breakParagraph();
  }
  const result = b.finish();
  if (result.words.length < 30) {
    throw new Error(
      'На странице не нашлось текста статьи. Возможно, сайт показывает его только после входа или через JavaScript.'
    );
  }
  return { title, author, ...result };
}

function siteName(html, url) {
  const og = metaContent(html, 'og:site_name');
  if (og) return og;
  const m = (url || '').match(/^https?:\/\/(?:www\.)?([^/:?#]+)/i);
  return m ? m[1] : null;
}

export function parseHtmlBytes(bytes, url) {
  return extractArticle(decodeText(bytes), url);
}
