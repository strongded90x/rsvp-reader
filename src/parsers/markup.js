/**
 * Потоковый разбор HTML/XHTML/FB2 без DOM.
 * Идём по тегам и тексту строго в порядке документа — поэтому порядок абзацев,
 * подзаголовков и стихов сохраняется (старый FB2-парсер его терял).
 */

const NAMED = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", mdash: '—', ndash: '–',
  laquo: '«', raquo: '»', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘',
  rsquo: '’', sbquo: '‚', shy: '\u00ad', copy: '©', reg: '®', deg: '°', middot: '·',
  bull: '•', minus: '−', times: '×', thinsp: ' ', ensp: ' ', emsp: ' ', zwnj: '', zwj: '',
  euro: '€', sect: '§', para: '¶', iexcl: '¡', iquest: '¿', trade: '™', prime: '′', Prime: '″',
};

export function decodeEntities(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return String.fromCodePoint(cp);
      } catch {
        return '';
      }
    }
    return NAMED[e] !== undefined ? NAMED[e] : m;
  });
}

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)|</gi;

/**
 * Вызывает onOpen(name, attrs, selfClosing), onClose(name), onText(text) по порядку.
 * name — в нижнем регистре и без префикса пространства имён.
 */
export function walkMarkup(src, { onOpen, onClose, onText }) {
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(src))) {
    if (m[1] !== undefined) {
      onText && onText(m[1]);
    } else if (m[3] !== undefined) {
      const name = m[3].toLowerCase().replace(/^.*:/, '');
      if (m[2] === '/') onClose && onClose(name);
      else {
        const self = m[5] === '/';
        onOpen && onOpen(name, m[4] || '', self);
        if (self) onClose && onClose(name);
      }
    } else if (m[6] !== undefined) {
      onText && onText(decodeEntities(m[6]));
    }
  }
}

// Компиляция RegExp на телефоне (Hermes) дорогая — держим по одному на имя атрибута
const ATTR_RE = new Map();

export function getAttr(attrs, name) {
  if (!attrs || attrs.indexOf(name) < 0) return null;
  let re = ATTR_RE.get(name);
  if (!re) {
    re = new RegExp(`(?:^|\\s)(?:[\\w-]+:)?${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    ATTR_RE.set(name, re);
  }
  const m = attrs.match(re);
  if (!m) return null;
  return decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
}

/** Достаём весь текст внутри фрагмента (для заголовков, метаданных). */
export function plainText(fragment) {
  let out = '';
  walkMarkup(fragment || '', {
    onText: (t) => {
      out += t;
    },
    onOpen: (n) => {
      if (n === 'p' || n === 'br' || n === 'div') out += ' ';
    },
  });
  return out.replace(/\s+/g, ' ').trim();
}
