/**
 * PDF → текст на чистом JS.
 *
 * Без pdf.js и нативных модулей: работает в Expo Go, в собранном APK и в браузере.
 * Что умеет:
 *   - объекты и потоки объектов (PDF 1.5+), FlateDecode / ASCII85 / ASCIIHex
 *   - шрифты с ToUnicode (Word, Chrome, LibreOffice), простые шрифты с /Differences
 *     (в т.ч. кириллица afii100xx из LaTeX), WinAnsi
 *   - раскладка строк по координатам, переносы «сло-\nво», абзацы по интервалам и отступам
 *   - выкидывает номера страниц и повторяющиеся колонтитулы
 *   - главы — из закладок (Outlines) PDF
 * Чего не умеет: сканы без текстового слоя и зашифрованные PDF — для них понятная ошибка.
 */
import { inflate as pakoInflate, inflateRaw as pakoInflateRaw, Inflate as PakoInflate } from 'pako';
import { bytesToLatin1, latin1ToBytes, decodeUtf8, decodeUtf16 } from './bytes';
import { BookBuilder } from './builder';

// ---------------------------------------------------------------------------
// Лексер/парсер значений PDF
// ---------------------------------------------------------------------------

const WS_CODES = new Set([0, 9, 10, 12, 13, 32]);
const DELIMS = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

class Ref {
  constructor(num, gen) {
    this.num = num;
    this.gen = gen;
  }
}
class Name {
  constructor(name) {
    this.name = name;
  }
}
class Op {
  constructor(op) {
    this.op = op;
  }
}
class PdfString {
  constructor(bytes) {
    this.bytes = bytes; // latin1-строка «байтов»
  }
}

class Lexer {
  constructor(s, pos = 0, end = s.length) {
    this.s = s;
    this.pos = pos;
    this.end = end;
  }

  skipWs() {
    const s = this.s;
    while (this.pos < this.end) {
      const c = s.charCodeAt(this.pos);
      if (WS_CODES.has(c)) this.pos++;
      else if (c === 37) {
        // % комментарий до конца строки
        while (this.pos < this.end) {
          const d = s.charCodeAt(this.pos);
          if (d === 10 || d === 13) break;
          this.pos++;
        }
      } else break;
    }
  }

  readRegular() {
    const s = this.s;
    const start = this.pos;
    while (this.pos < this.end) {
      const c = s.charCodeAt(this.pos);
      if (WS_CODES.has(c) || DELIMS.has(s[this.pos])) break;
      this.pos++;
    }
    return s.slice(start, this.pos);
  }

  /** Возвращает следующее значение или undefined в конце. */
  next() {
    this.skipWs();
    if (this.pos >= this.end) return undefined;
    const s = this.s;
    const ch = s[this.pos];

    if (ch === '/') {
      this.pos++;
      const raw = this.readRegular();
      return new Name(raw.indexOf('#') >= 0 ? raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : raw);
    }
    if (ch === '(') return this.readLiteralString();
    if (ch === '<') {
      if (s[this.pos + 1] === '<') {
        this.pos += 2;
        return this.readDict();
      }
      return this.readHexString();
    }
    if (ch === '>' && s[this.pos + 1] === '>') {
      this.pos += 2;
      return new Op('>>');
    }
    if (ch === '[') {
      this.pos++;
      return this.readArray();
    }
    if (ch === ']') {
      this.pos++;
      return new Op(']');
    }
    if (ch === '{' || ch === '}' || ch === ')' || ch === '>') {
      this.pos++;
      return new Op(ch);
    }

    const word = this.readRegular();
    if (!word) {
      this.pos++;
      return new Op(ch);
    }
    const c0 = word.charCodeAt(0);
    if ((c0 >= 48 && c0 <= 57) || c0 === 43 || c0 === 45 || c0 === 46) {
      const num = parseFloat(word);
      if (Number.isNaN(num)) return new Op(word);
      // Возможно, это ссылка «12 0 R»
      if (/^\d+$/.test(word)) {
        const save = this.pos;
        this.skipWs();
        const gen = this.readRegular();
        if (/^\d+$/.test(gen)) {
          this.skipWs();
          if (this.s[this.pos] === 'R') {
            const after = this.s.charCodeAt(this.pos + 1);
            if (Number.isNaN(after) || WS_CODES.has(after) || DELIMS.has(this.s[this.pos + 1])) {
              this.pos++;
              return new Ref(num, parseInt(gen, 10));
            }
          }
        }
        this.pos = save;
      }
      return num;
    }
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return new Op(word);
  }

  readDict() {
    const dict = {};
    for (;;) {
      const key = this.next();
      if (key === undefined) break;
      if (key instanceof Op && key.op === '>>') break;
      if (!(key instanceof Name)) continue;
      const val = this.next();
      if (val instanceof Op && val.op === '>>') break;
      dict[key.name] = val;
    }
    return dict;
  }

  readArray() {
    const arr = [];
    for (;;) {
      const v = this.next();
      if (v === undefined) break;
      if (v instanceof Op && v.op === ']') break;
      arr.push(v);
    }
    return arr;
  }

  readLiteralString() {
    const s = this.s;
    this.pos++; // (
    let depth = 1;
    let out = '';
    while (this.pos < this.end) {
      const ch = s[this.pos++];
      if (ch === '\\') {
        const n = s[this.pos++];
        switch (n) {
          case 'n': out += '\n'; break;
          case 'r': out += '\r'; break;
          case 't': out += '\t'; break;
          case 'b': out += '\b'; break;
          case 'f': out += '\f'; break;
          case '(': out += '('; break;
          case ')': out += ')'; break;
          case '\\': out += '\\'; break;
          case '\r':
            if (s[this.pos] === '\n') this.pos++;
            break;
          case '\n':
            break;
          default:
            if (n >= '0' && n <= '7') {
              let oct = n;
              for (let k = 0; k < 2 && s[this.pos] >= '0' && s[this.pos] <= '7'; k++) oct += s[this.pos++];
              out += String.fromCharCode(parseInt(oct, 8) & 255);
            } else if (n !== undefined) out += n;
        }
      } else if (ch === '(') {
        depth++;
        out += ch;
      } else if (ch === ')') {
        depth--;
        if (depth === 0) break;
        out += ch;
      } else out += ch;
    }
    return new PdfString(out);
  }

  readHexString() {
    const s = this.s;
    this.pos++; // <
    const close = s.indexOf('>', this.pos);
    const end = close < 0 ? this.end : close;
    let hex = s.slice(this.pos, end).replace(/[^0-9a-fA-F]/g, '');
    this.pos = end + 1;
    if (hex.length % 2) hex += '0';
    let out = '';
    for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
    return new PdfString(out);
  }
}

// ---------------------------------------------------------------------------
// Документ: поиск объектов, потоки, разыменование
// ---------------------------------------------------------------------------

class PdfDoc {
  constructor(bytes) {
    this.bytes = bytes;
    this.s = bytesToLatin1(bytes);
    this.objects = new Map(); // num → { pos, start, end } | { pos, value }
    this.cache = new Map();
    this.scan();
  }

  scan() {
    const s = this.s;
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    const objStms = [];
    while ((m = re.exec(s))) {
      const num = parseInt(m[1], 10);
      const start = m.index + m[0].length;
      const prev = this.objects.get(num);
      if (!prev || prev.pos <= m.index) {
        this.objects.set(num, { pos: m.index, start });
      }
    }
    // Потоки объектов (/Type /ObjStm) — распаковываем и добавляем вложенные объекты
    for (const [num, entry] of Array.from(this.objects.entries())) {
      const head = s.slice(entry.start, entry.start + 200);
      if (head.indexOf('/ObjStm') < 0) continue;
      objStms.push(num);
    }
    for (const num of objStms) {
      try {
        const entry = this.objects.get(num);
        const obj = this.parseObjectAt(entry.start);
        if (!obj.stream) continue;
        const data = this.decodeStream(obj.dict, obj.stream);
        const text = bytesToLatin1(data);
        const n = this.resolve(obj.dict.N) | 0;
        const first = this.resolve(obj.dict.First) | 0;
        const lx = new Lexer(text, 0, first);
        const pairs = [];
        for (let i = 0; i < n; i++) {
          const onum = lx.next();
          const off = lx.next();
          if (typeof onum !== 'number' || typeof off !== 'number') break;
          pairs.push([onum, off]);
        }
        for (const [onum, off] of pairs) {
          const prev = this.objects.get(onum);
          if (prev && prev.pos > entry.pos) continue;
          const vlx = new Lexer(text, first + off);
          const value = vlx.next();
          this.objects.set(onum, { pos: entry.pos, value });
          this.cache.delete(onum);
        }
      } catch (e) {
        // битый поток объектов — пропускаем
      }
    }
  }

  parseObjectAt(start) {
    const lx = new Lexer(this.s, start);
    const value = lx.next();
    let stream = null;
    if (value && typeof value === 'object' && !(value instanceof Ref) && !Array.isArray(value)) {
      lx.skipWs();
      if (this.s.startsWith('stream', lx.pos)) {
        let p = lx.pos + 6;
        if (this.s[p] === '\r') p++;
        if (this.s[p] === '\n') p++;
        let len = this.resolve(value.Length);
        let end;
        if (typeof len === 'number' && len >= 0 && this.s.startsWith('endstream', this.skipEol(p + len))) {
          end = p + len;
        } else {
          end = this.s.indexOf('endstream', p);
          if (end < 0) end = this.s.length;
          // обрезаем перевод строки перед endstream
          if (this.s[end - 1] === '\n') end--;
          if (this.s[end - 1] === '\r') end--;
        }
        stream = { start: p, end };
      }
    }
    return { dict: value, stream };
  }

  skipEol(p) {
    while (p < this.s.length && WS_CODES.has(this.s.charCodeAt(p))) p++;
    return p;
  }

  /** Возвращает { dict/value, stream } по номеру объекта. */
  getObject(num) {
    if (this.cache.has(num)) return this.cache.get(num);
    const entry = this.objects.get(num);
    let result = { dict: null, stream: null };
    if (entry) {
      if ('value' in entry) result = { dict: entry.value, stream: null };
      else {
        try {
          result = this.parseObjectAt(entry.start);
        } catch {
          result = { dict: null, stream: null };
        }
      }
    }
    this.cache.set(num, result);
    return result;
  }

  resolve(v, depth = 0) {
    if (v instanceof Ref && depth < 16) return this.resolve(this.getObject(v.num).dict, depth + 1);
    return v;
  }

  /** Байты потока объекта (с декодированием фильтров). */
  streamBytes(refOrNum) {
    const num = refOrNum instanceof Ref ? refOrNum.num : refOrNum;
    const obj = this.getObject(num);
    if (!obj.stream) return null;
    return this.decodeStream(obj.dict, obj.stream);
  }

  decodeStream(dict, stream) {
    let data = this.bytes.subarray(stream.start, stream.end);
    let filters = this.resolve(dict.Filter);
    if (!filters) return data;
    if (!Array.isArray(filters)) filters = [filters];
    let parms = this.resolve(dict.DecodeParms);
    if (!Array.isArray(parms)) parms = [parms];
    filters.forEach((f, i) => {
      const name = this.resolve(f)?.name;
      const p = this.resolve(parms[i]);
      if (name === 'FlateDecode' || name === 'Fl') data = inflate(data, p, this);
      else if (name === 'ASCIIHexDecode' || name === 'AHx') data = asciiHex(data);
      else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data);
      else if (name === 'LZWDecode' || name === 'LZW') data = lzw(data);
      else throw new Error(`unsupported filter ${name}`);
    });
    return data;
  }
}

function inflate(data, parms, doc) {
  let out;
  try {
    out = pakoInflate(data);
  } catch {
    // Повреждённый хвост — берём сколько удалось распаковать
    const inf = new PakoInflate();
    try {
      inf.push(data, true);
    } catch {}
    out = inf.result instanceof Uint8Array ? inf.result : null;
    if (!out) {
      try {
        out = pakoInflateRaw(data.subarray(2));
      } catch {
        out = new Uint8Array(0);
      }
    }
  }
  const predictor = parms ? doc.resolve(parms.Predictor) : 0;
  if (predictor >= 10) {
    const colors = doc.resolve(parms.Colors) || 1;
    const columns = doc.resolve(parms.Columns) || 1;
    const bpc = doc.resolve(parms.BitsPerComponent) || 8;
    out = pngUnpredict(out, Math.ceil((colors * bpc * columns) / 8), Math.max(1, Math.ceil((colors * bpc) / 8)));
  }
  return out;
}

function pngUnpredict(data, rowLen, bpp) {
  const rows = Math.floor(data.length / (rowLen + 1));
  const out = new Uint8Array(rows * rowLen);
  let prev = new Uint8Array(rowLen);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (rowLen + 1)];
    const row = data.subarray(r * (rowLen + 1) + 1, (r + 1) * (rowLen + 1));
    const cur = out.subarray(r * rowLen, (r + 1) * rowLen);
    for (let i = 0; i < rowLen; i++) {
      const left = i >= bpp ? cur[i - bpp] : 0;
      const up = prev[i];
      const ul = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (type === 1) v += left;
      else if (type === 2) v += up;
      else if (type === 3) v += (left + up) >> 1;
      else if (type === 4) {
        const p = left + up - ul;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - ul);
        v += pa <= pb && pa <= pc ? left : pb <= pc ? up : ul;
      }
      cur[i] = v & 255;
    }
    prev = cur;
  }
  return out;
}

function asciiHex(data) {
  const s = bytesToLatin1(data).replace(/[^0-9a-fA-F>]/g, '');
  const end = s.indexOf('>');
  let hex = end >= 0 ? s.slice(0, end) : s;
  if (hex.length % 2) hex += '0';
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function ascii85(data) {
  const s = bytesToLatin1(data).replace(/\s+/g, '').replace(/^<~/, '');
  const end = s.indexOf('~>');
  const src = end >= 0 ? s.slice(0, end) : s;
  const out = [];
  let group = [];
  for (const ch of src) {
    if (ch === 'z' && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) {
      let n = 0;
      for (const g of group) n = n * 85 + g;
      out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      group = [];
    }
  }
  if (group.length) {
    const len = group.length;
    while (group.length < 5) group.push(84);
    let n = 0;
    for (const g of group) n = n * 85 + g;
    const bytes = [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    out.push(...bytes.slice(0, len - 1));
  }
  return new Uint8Array(out);
}

function lzw(data) {
  const out = [];
  let dict = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < 256; i++) dict.push([i]);
    dict.push(null, null);
  };
  reset();
  let codeLen = 9;
  let bitBuf = 0;
  let bitCount = 0;
  let prev = null;
  for (let i = 0; i < data.length; i++) {
    bitBuf = (bitBuf << 8) | data[i];
    bitCount += 8;
    while (bitCount >= codeLen) {
      const code = (bitBuf >> (bitCount - codeLen)) & ((1 << codeLen) - 1);
      bitCount -= codeLen;
      if (code === 256) {
        reset();
        codeLen = 9;
        prev = null;
        continue;
      }
      if (code === 257) return new Uint8Array(out);
      let entry = dict[code];
      if (!entry && prev) entry = prev.concat(prev[0]);
      if (!entry) return new Uint8Array(out);
      out.push(...entry);
      if (prev) dict.push(prev.concat(entry[0]));
      prev = entry;
      if (dict.length + 1 >= 1 << codeLen && codeLen < 12) codeLen++;
    }
  }
  return new Uint8Array(out);
}

// ---------------------------------------------------------------------------
// Шрифты и кодировки
// ---------------------------------------------------------------------------

// WinAnsi 0x80–0x9F
const WIN_ANSI_80 = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0, 0x017d, 0,
  0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];

const GLYPHS = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&',
  quotesingle: "'", quoteright: '’', quoteleft: '‘', parenleft: '(', parenright: ')', asterisk: '*', plus: '+',
  comma: ',', hyphen: '-', minus: '−', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3',
  four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<',
  equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']',
  asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~',
  endash: '–', emdash: '—', quotedblleft: '“', quotedblright: '”', quotedblbase: '„', quotesinglbase: '‚',
  guillemotleft: '«', guillemotright: '»', guilsinglleft: '‹', guilsinglright: '›', ellipsis: '…',
  bullet: '•', degree: '°', copyright: '©', registered: '®', section: '§', paragraph: '¶', dagger: '†',
  daggerdbl: '‡', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', nbspace: ' ', afii61352: '№',
  exclamdown: '¡', questiondown: '¿', periodcentered: '·', multiply: '×', divide: '÷', trademark: '™',
  dotlessi: 'ı', germandbls: 'ß', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', oslash: 'ø', Oslash: 'Ø',
};

function glyphToUnicode(name) {
  if (!name) return '';
  if (GLYPHS[name] !== undefined) return GLYPHS[name];
  if (name.length === 1) return name;
  let m = name.match(/^uni([0-9A-Fa-f]{4,})$/);
  if (m) {
    let out = '';
    for (let i = 0; i + 4 <= m[1].length; i += 4) out += String.fromCharCode(parseInt(m[1].substr(i, 4), 16));
    return out;
  }
  m = name.match(/^u([0-9A-Fa-f]{4,6})$/);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = name.match(/^afii(\d{5})$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 10017 && n <= 10022) return String.fromCharCode(0x0410 + n - 10017);
    if (n === 10023) return 'Ё';
    if (n >= 10024 && n <= 10049) return String.fromCharCode(0x0416 + n - 10024);
    if (n >= 10065 && n <= 10070) return String.fromCharCode(0x0430 + n - 10065);
    if (n === 10071) return 'ё';
    if (n >= 10072 && n <= 10097) return String.fromCharCode(0x0436 + n - 10072);
  }
  // «a.sc», «one.oldstyle», «f_i»
  const base = name.split('.')[0];
  if (base !== name) return glyphToUnicode(base);
  if (name.indexOf('_') > 0) return name.split('_').map(glyphToUnicode).join('');
  // «A», «Adieresis» и подобные — берём первую букву как приближение
  if (/^[A-Za-z][a-z]+$/.test(name) && name.length < 12) return name[0];
  return '';
}

function utf16beString(bytes) {
  // bytes — latin1-строка
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
  }
  return out;
}

/** Строки метаданных/закладок: UTF-16BE с BOM или PDFDocEncoding (≈ latin1). */
function pdfTextString(v) {
  if (!(v instanceof PdfString)) return '';
  const b = v.bytes;
  if (b.charCodeAt(0) === 0xfe && b.charCodeAt(1) === 0xff) return utf16beString(b.slice(2));
  if (b.charCodeAt(0) === 0xef && b.charCodeAt(1) === 0xbb && b.charCodeAt(2) === 0xbf) {
    return decodeUtf8(latin1ToBytes(b.slice(3)));
  }
  return b;
}

function parseCMap(text) {
  const map = new Map();
  let codeBytes = 0;
  const cs = /begincodespacerange([\s\S]*?)endcodespacerange/g;
  let m;
  while ((m = cs.exec(text))) {
    const hexes = m[1].match(/<([0-9a-fA-F]+)>/g) || [];
    for (const h of hexes) codeBytes = Math.max(codeBytes, (h.length - 2) / 2);
  }
  const hexToStr = (h) => {
    let out = '';
    for (let i = 0; i + 4 <= h.length; i += 4) out += String.fromCharCode(parseInt(h.substr(i, 4), 16));
    if (h.length % 4 === 2) out += String.fromCharCode(parseInt(h.slice(-2), 16));
    return out;
  };
  const bfchar = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = bfchar.exec(text))) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g;
    let p;
    while ((p = re.exec(m[1]))) {
      map.set(parseInt(p[1], 16), hexToStr(p[2]));
      if (!codeBytes) codeBytes = p[1].length / 2;
    }
  }
  const bfrange = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrange.exec(text))) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g;
    let p;
    while ((p = re.exec(m[1]))) {
      const lo = parseInt(p[1], 16);
      const hi = Math.min(parseInt(p[2], 16), lo + 65535);
      if (!codeBytes) codeBytes = p[1].length / 2;
      if (p[4] !== undefined) {
        const dst = p[4];
        const prefix = dst.slice(0, -4);
        const lastCode = parseInt(dst.slice(-4), 16);
        for (let c = lo; c <= hi; c++) {
          map.set(c, hexToStr(prefix) + String.fromCharCode(lastCode + (c - lo)));
        }
      } else {
        const items = p[5].match(/<([0-9a-fA-F]*)>/g) || [];
        items.forEach((it, i) => map.set(lo + i, hexToStr(it.slice(1, -1))));
      }
    }
  }
  return { map, codeBytes: codeBytes || 1 };
}

class FontInfo {
  constructor(doc, ref) {
    const dict = doc.resolve(ref) || {};
    const subtype = doc.resolve(dict.Subtype)?.name;
    this.twoByte = subtype === 'Type0';
    this.toUnicode = null;
    this.encoding = null;
    this.widths = null;
    this.firstChar = 0;
    this.defaultWidth = this.twoByte ? 1000 : 500;
    this.isType3 = subtype === 'Type3';
    this.fontMatrixScale = 1;

    if (dict.ToUnicode) {
      try {
        const bytes = doc.streamBytes(dict.ToUnicode);
        if (bytes) {
          const cmap = parseCMap(bytesToLatin1(bytes));
          if (cmap.map.size) {
            this.toUnicode = cmap.map;
            if (this.twoByte) this.twoByte = cmap.codeBytes >= 2;
          }
        }
      } catch {}
    }

    if (this.twoByte) {
      const desc = doc.resolve((doc.resolve(dict.DescendantFonts) || [])[0]) || {};
      const dw = doc.resolve(desc.DW);
      if (typeof dw === 'number') this.defaultWidth = dw;
      const w = doc.resolve(desc.W);
      if (Array.isArray(w)) {
        this.cidWidths = new Map();
        for (let i = 0; i < w.length; ) {
          const first = doc.resolve(w[i]);
          const second = doc.resolve(w[i + 1]);
          if (Array.isArray(second)) {
            second.forEach((wv, k) => this.cidWidths.set(first + k, doc.resolve(wv)));
            i += 2;
          } else {
            const width = doc.resolve(w[i + 2]);
            for (let c = first; c <= second && c - first < 65536; c++) this.cidWidths.set(c, width);
            i += 3;
          }
        }
      }
      // Identity-H без ToUnicode расшифровать нельзя — но попробуем как UCS-2
      const enc = doc.resolve(dict.Encoding);
      this.ucs2Guess = !this.toUnicode && enc?.name && /UCS2|UTF16/i.test(enc.name);
    } else {
      this.firstChar = doc.resolve(dict.FirstChar) || 0;
      const widths = doc.resolve(dict.Widths);
      if (Array.isArray(widths)) this.widths = widths.map((x) => doc.resolve(x));
      if (this.isType3) {
        const fm = doc.resolve(dict.FontMatrix);
        if (Array.isArray(fm)) this.fontMatrixScale = (doc.resolve(fm[0]) || 0.001) * 1000;
      }
      this.encoding = buildSimpleEncoding(doc, doc.resolve(dict.Encoding));
    }
  }

  /** Разбивает строку байтов на коды символов. */
  codes(bytes) {
    const out = [];
    if (this.twoByte) {
      for (let i = 0; i + 1 < bytes.length; i += 2) out.push((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
    } else {
      for (let i = 0; i < bytes.length; i++) out.push(bytes.charCodeAt(i));
    }
    return out;
  }

  toText(code) {
    if (this.toUnicode) {
      const t = this.toUnicode.get(code);
      if (t !== undefined) return t;
    }
    if (this.twoByte) return this.ucs2Guess ? String.fromCharCode(code) : '\ufffd';
    const t = this.encoding[code];
    return t === undefined ? String.fromCharCode(code) : t;
  }

  width(code) {
    if (this.twoByte) {
      const w = this.cidWidths?.get(code);
      return (typeof w === 'number' ? w : this.defaultWidth) / 1000;
    }
    if (this.widths) {
      const w = this.widths[code - this.firstChar];
      if (typeof w === 'number') return (w * this.fontMatrixScale) / 1000;
    }
    return this.defaultWidth / 1000;
  }
}

function buildSimpleEncoding(doc, enc) {
  const table = new Array(256);
  for (let i = 0; i < 256; i++) {
    if (i >= 0x80 && i < 0xa0) table[i] = WIN_ANSI_80[i - 0x80] ? String.fromCharCode(WIN_ANSI_80[i - 0x80]) : '';
    else table[i] = String.fromCharCode(i);
  }
  table[0xa0] = ' ';
  table[0xad] = '-';
  if (enc && !(enc instanceof Name) && typeof enc === 'object') {
    const diffs = doc.resolve(enc.Differences);
    if (Array.isArray(diffs)) {
      let code = 0;
      for (const d of diffs) {
        const v = doc.resolve(d);
        if (typeof v === 'number') code = v;
        else if (v instanceof Name) {
          table[code & 255] = glyphToUnicode(v.name);
          code++;
        }
      }
    }
  }
  return table;
}

// ---------------------------------------------------------------------------
// Извлечение текста со страницы
// ---------------------------------------------------------------------------

function mul(m1, m2) {
  // m1 × m2 (матрицы PDF [a b c d e f])
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

const IDENTITY = [1, 0, 0, 1, 0, 0];

function pageRuns(doc, page, fontCache) {
  const runs = [];
  const resources = inherited(doc, page, 'Resources') || {};
  const fontsDict = doc.resolve(resources.Font) || {};
  const xobjects = doc.resolve(resources.XObject) || {};

  const getFont = (name) => {
    const ref = fontsDict[name];
    if (!ref) return null;
    const key = ref instanceof Ref ? `r${ref.num}` : null;
    if (key && fontCache.has(key)) return fontCache.get(key);
    let f;
    try {
      f = new FontInfo(doc, ref);
    } catch {
      f = null;
    }
    if (key) fontCache.set(key, f);
    return f;
  };

  let contents = doc.resolve(page.Contents);
  if (!contents) return runs;
  if (!Array.isArray(contents)) contents = [page.Contents];
  const chunks = [];
  for (const c of contents) {
    try {
      const b = c instanceof Ref ? doc.streamBytes(c) : null;
      if (b) chunks.push(bytesToLatin1(b));
    } catch {}
  }
  runContent(doc, chunks.join('\n'), getFont, xobjects, IDENTITY, runs, 0);
  return runs;
}

function runContent(doc, content, getFont, xobjects, baseCtm, runs, depth) {
  const lx = new Lexer(content);
  const operands = [];
  let ctm = baseCtm.slice();
  const stack = [];
  let tm = IDENTITY.slice();
  let tlm = IDENTITY.slice();
  let font = null;
  let fontSize = 12;
  let charSpacing = 0;
  let wordSpacing = 0;
  let hScale = 1;
  let leading = 0;
  let rise = 0;

  const showString = (str) => {
    if (!font || !(str instanceof PdfString)) return;
    const codes = font.codes(str.bytes);
    let text = '';
    const trm = mul([fontSize * hScale, 0, 0, fontSize, 0, rise], mul(tm, ctm));
    const x0 = trm[4];
    const y0 = trm[5];
    const size = Math.hypot(trm[2], trm[3]) || Math.abs(fontSize);
    let adv = 0;
    for (const code of codes) {
      text += font.toText(code);
      let w = font.width(code) * fontSize + charSpacing;
      if (!font.twoByte && code === 32) w += wordSpacing;
      adv += w * hScale;
    }
    tm = mul([1, 0, 0, 1, adv, 0], tm);
    const end = mul([1, 0, 0, 1, 0, 0], mul(tm, ctm));
    runs.push({ text, x: x0, y: y0, xEnd: end[4], size });
  };

  for (;;) {
    const tok = lx.next();
    if (tok === undefined) break;
    if (!(tok instanceof Op)) {
      operands.push(tok);
      continue;
    }
    const op = tok.op;
    const a = operands;
    switch (op) {
      case 'q':
        stack.push(ctm.slice());
        break;
      case 'Q':
        if (stack.length) ctm = stack.pop();
        break;
      case 'cm':
        if (a.length >= 6) ctm = mul(a.slice(-6), ctm);
        break;
      case 'BT':
        tm = IDENTITY.slice();
        tlm = IDENTITY.slice();
        break;
      case 'Tf':
        if (a.length >= 2) {
          font = a[a.length - 2] instanceof Name ? getFont(a[a.length - 2].name) : null;
          fontSize = a[a.length - 1];
        }
        break;
      case 'Tc':
        charSpacing = a[a.length - 1] || 0;
        break;
      case 'Tw':
        wordSpacing = a[a.length - 1] || 0;
        break;
      case 'Tz':
        hScale = (a[a.length - 1] || 100) / 100;
        break;
      case 'TL':
        leading = a[a.length - 1] || 0;
        break;
      case 'Ts':
        rise = a[a.length - 1] || 0;
        break;
      case 'Td':
      case 'TD':
        if (a.length >= 2) {
          const tx = a[a.length - 2];
          const ty = a[a.length - 1];
          if (op === 'TD') leading = -ty;
          tlm = mul([1, 0, 0, 1, tx, ty], tlm);
          tm = tlm.slice();
        }
        break;
      case 'Tm':
        if (a.length >= 6) {
          tlm = a.slice(-6);
          tm = tlm.slice();
        }
        break;
      case 'T*':
        tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
        tm = tlm.slice();
        break;
      case 'Tj':
        showString(a[a.length - 1]);
        break;
      case "'":
        tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
        tm = tlm.slice();
        showString(a[a.length - 1]);
        break;
      case '"':
        wordSpacing = a[0] || 0;
        charSpacing = a[1] || 0;
        tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
        tm = tlm.slice();
        showString(a[a.length - 1]);
        break;
      case 'TJ': {
        const arr = a[a.length - 1];
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (typeof item === 'number') {
              tm = mul([1, 0, 0, 1, (-item / 1000) * fontSize * hScale, 0], tm);
            } else showString(item);
          }
        }
        break;
      }
      case 'Do': {
        // Вложенные формы (XObject /Form) тоже могут содержать текст
        const nm = a[a.length - 1];
        if (nm instanceof Name && depth < 4) {
          const ref = xobjects[nm.name];
          const xo = ref instanceof Ref ? doc.getObject(ref.num) : null;
          if (xo?.dict && doc.resolve(xo.dict.Subtype)?.name === 'Form' && xo.stream) {
            try {
              const res = doc.resolve(xo.dict.Resources) || {};
              const fonts = doc.resolve(res.Font) || {};
              const fm = doc.resolve(xo.dict.Matrix);
              const formCtm = Array.isArray(fm) ? mul(fm, ctm) : ctm;
              const subGetFont = (name) => (fonts[name] ? new FontInfo(doc, fonts[name]) : getFont(name));
              runContent(
                doc,
                bytesToLatin1(doc.decodeStream(xo.dict, xo.stream)),
                subGetFont,
                doc.resolve(res.XObject) || {},
                formCtm,
                runs,
                depth + 1
              );
            } catch {}
          }
        }
        break;
      }
      case 'BI': {
        // Встроенная картинка: пропускаем бинарные данные до EI
        const idPos = content.indexOf('ID', lx.pos);
        if (idPos >= 0) {
          const re = /\sEI(\s|$)/g;
          re.lastIndex = idPos + 3;
          const m = re.exec(content);
          lx.pos = m ? m.index + 3 : content.length;
        }
        break;
      }
      default:
        break;
    }
    operands.length = 0;
  }
}

function inherited(doc, node, key) {
  let cur = node;
  for (let i = 0; cur && i < 32; i++) {
    if (cur[key] !== undefined) return doc.resolve(cur[key]);
    cur = doc.resolve(cur.Parent);
  }
  return undefined;
}

/** Склеиваем отрезки текста в строки. */
function runsToLines(runs) {
  const lines = [];
  let line = null;
  for (const r of runs) {
    if (!r.text) continue;
    const size = r.size || 10;
    if (line && Math.abs(r.y - line.y) < size * 0.45 && r.x > line.xEnd - size * 2.5) {
      const gap = r.x - line.xEnd;
      if (gap > size * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(r.text)) line.text += ' ';
      line.text += r.text;
      line.xEnd = Math.max(line.xEnd, r.xEnd);
      line.size = Math.max(line.size, size);
    } else {
      if (line) lines.push(line);
      line = { text: r.text, x: r.x, y: r.y, xEnd: r.xEnd, size };
    }
  }
  if (line) lines.push(line);
  for (const l of lines) {
    l.text = l.text
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\ufb01/g, 'fi')
      .replace(/\ufb02/g, 'fl')
      .replace(/\ufb00/g, 'ff')
      .replace(/\ufb03/g, 'ffi')
      .replace(/\ufb04/g, 'ffl')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return lines.filter((l) => l.text);
}

function median(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function mostCommon(values, step) {
  const counts = new Map();
  let best = null;
  let bestCount = 0;
  for (const v of values) {
    const k = Math.round(v / step);
    const c = (counts.get(k) || 0) + 1;
    counts.set(k, c);
    if (c > bestCount || (c === bestCount && k < best)) {
      bestCount = c;
      best = k;
    }
  }
  return best === null ? 0 : best * step;
}

// ---------------------------------------------------------------------------
// Страницы и закладки
// ---------------------------------------------------------------------------

function collectPages(doc) {
  const pages = [];
  const seen = new Set();
  const walk = (ref, depth) => {
    if (depth > 64) return;
    if (ref instanceof Ref) {
      if (seen.has(ref.num)) return;
      seen.add(ref.num);
    }
    const node = doc.resolve(ref);
    if (!node || typeof node !== 'object') return;
    const type = doc.resolve(node.Type)?.name;
    const kids = doc.resolve(node.Kids);
    if (type === 'Pages' || (Array.isArray(kids) && type !== 'Page')) {
      for (const k of kids || []) walk(k, depth + 1);
    } else {
      pages.push({ node, num: ref instanceof Ref ? ref.num : -1 });
    }
  };

  const root = findCatalog(doc);
  if (root?.Pages) walk(root.Pages, 0);
  if (!pages.length) {
    // Запасной путь — все /Type /Page в порядке появления в файле
    const nums = Array.from(doc.objects.keys()).sort(
      (a, b) => doc.objects.get(a).pos - doc.objects.get(b).pos
    );
    for (const n of nums) {
      const d = doc.getObject(n).dict;
      if (d && typeof d === 'object' && doc.resolve(d.Type)?.name === 'Page') pages.push({ node: d, num: n });
    }
  }
  return pages;
}

function findCatalog(doc) {
  // trailer /Root или /Type /Catalog
  const s = doc.s;
  const trailerIdx = s.lastIndexOf('trailer');
  if (trailerIdx >= 0) {
    const lx = new Lexer(s, trailerIdx + 7);
    const t = lx.next();
    if (t && t.Root) {
      const root = doc.resolve(t.Root);
      if (root) return root;
    }
  }
  for (const n of doc.objects.keys()) {
    const d = doc.getObject(n).dict;
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      if (doc.resolve(d.Type)?.name === 'Catalog') return d;
      if (d.Root && doc.resolve(d.Type)?.name === 'XRef') {
        const root = doc.resolve(d.Root);
        if (root) return root;
      }
    }
  }
  return null;
}

function isEncrypted(doc) {
  const s = doc.s;
  const t = s.lastIndexOf('trailer');
  if (t >= 0 && /\/Encrypt\s/.test(s.slice(t, t + 2000))) return true;
  for (const n of doc.objects.keys()) {
    const d = doc.getObject(n).dict;
    if (d && typeof d === 'object' && doc.resolve(d.Type)?.name === 'XRef' && d.Encrypt) return true;
  }
  return false;
}

function lookupNameTree(doc, node, key, depth = 0) {
  node = doc.resolve(node);
  if (!node || depth > 32) return null;
  const names = doc.resolve(node.Names);
  if (Array.isArray(names)) {
    for (let i = 0; i + 1 < names.length; i += 2) {
      const k = doc.resolve(names[i]);
      if (k instanceof PdfString && k.bytes === key) return doc.resolve(names[i + 1]);
    }
  }
  const kids = doc.resolve(node.Kids);
  if (Array.isArray(kids)) {
    for (const kid of kids) {
      const r = lookupNameTree(doc, kid, key, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

function outlineEntries(doc, catalog, pageIndexByNum) {
  const out = [];
  if (!catalog) return out;
  const outlines = doc.resolve(catalog.Outlines);
  if (!outlines) return out;

  const destToPage = (dest) => {
    dest = doc.resolve(dest);
    if (dest instanceof PdfString || dest instanceof Name) {
      const key = dest instanceof Name ? dest.name : dest.bytes;
      const dests = doc.resolve(catalog.Dests);
      let target = dests && dest instanceof Name ? doc.resolve(dests[key]) : null;
      if (!target) {
        const namesRoot = doc.resolve(catalog.Names);
        if (namesRoot?.Dests) target = lookupNameTree(doc, namesRoot.Dests, key);
      }
      if (target && !Array.isArray(target)) target = doc.resolve(target.D);
      dest = target;
    }
    if (Array.isArray(dest) && dest[0] instanceof Ref) return pageIndexByNum.get(dest[0].num);
    if (Array.isArray(dest) && typeof dest[0] === 'number') return dest[0];
    return undefined;
  };

  const seen = new Set();
  const walk = (ref, level) => {
    let cur = ref;
    let guard = 0;
    while (cur && guard++ < 5000) {
      if (cur instanceof Ref) {
        if (seen.has(cur.num)) break;
        seen.add(cur.num);
      }
      const item = doc.resolve(cur);
      if (!item) break;
      const title = pdfTextString(doc.resolve(item.Title));
      let page = item.Dest !== undefined ? destToPage(item.Dest) : undefined;
      const action = doc.resolve(item.A);
      if (page === undefined && action && doc.resolve(action.S)?.name === 'GoTo') page = destToPage(action.D);
      if (title && page !== undefined) out.push({ title, page, level });
      if (item.First && level < 3) walk(item.First, level + 1);
      cur = item.Next;
    }
  };
  walk(outlines.First, 1);
  return out;
}

// ---------------------------------------------------------------------------
// Главная функция
// ---------------------------------------------------------------------------

export function extractPdf(bytes) {
  const head = bytesToLatin1(bytes.subarray(0, 1024));
  if (head.indexOf('%PDF') < 0) throw new Error('Это не PDF-файл');

  const doc = new PdfDoc(bytes);
  if (isEncrypted(doc)) {
    throw new Error('PDF зашифрован (защита от копирования). Снимите защиту или сохраните его как EPUB/TXT.');
  }

  const pages = collectPages(doc);
  if (!pages.length) throw new Error('В PDF не найдено ни одной страницы');

  const fontCache = new Map();
  const pageLines = pages.map(({ node }) => {
    try {
      return runsToLines(pageRuns(doc, node, fontCache));
    } catch {
      return [];
    }
  });

  // Колонтитулы: одинаковые первая/последняя строки на многих страницах
  const edgeKey = (t) => t.replace(/\d+/g, '#').toLowerCase();
  const counts = new Map();
  for (const lines of pageLines) {
    const seen = new Set();
    for (const l of [lines[0], lines[1], lines[lines.length - 1], lines[lines.length - 2]]) {
      if (!l) continue;
      const k = edgeKey(l.text);
      if (seen.has(k)) continue;
      seen.add(k);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  const threshold = Math.max(3, pages.length * 0.3);
  const isPageNumber = (t) => /^[-–—\s]*(\d{1,4}|[ivxlc]{1,6})[-–—\s]*$/i.test(t) || /^(стр\.?|page)\s*\d+/i.test(t);

  for (let p = 0; p < pageLines.length; p++) {
    const lines = pageLines[p];
    const edgeIdx = new Set([0, 1, lines.length - 1, lines.length - 2]);
    pageLines[p] = lines.filter((l, i) => {
      if (!edgeIdx.has(i)) return true;
      if (isPageNumber(l.text)) return false;
      if (pages.length >= 4 && counts.get(edgeKey(l.text)) >= threshold && l.text.length < 120) return false;
      return true;
    });
  }

  // Типичный межстрочный интервал и размер шрифта по всему документу
  const gaps = [];
  const sizes = [];
  for (const lines of pageLines) {
    for (let i = 1; i < lines.length; i++) {
      const g = lines[i - 1].y - lines[i].y;
      if (g > 0) gaps.push(g / lines[i].size);
    }
    for (const l of lines) sizes.push(l.size);
  }
  const typicalGap = median(gaps) || 1.2;
  const bodySize = median(sizes) || 10;

  const b = new BookBuilder();
  const pageStartWord = [];
  let pendingHyphen = false;
  let prevLine = null;

  for (let p = 0; p < pageLines.length; p++) {
    const lines = pageLines[p];
    // «Левое поле» страницы — самый частый x начала строки
    const leftX = mostCommon(lines.map((l) => l.x), 2);
    const lineLens = lines.map((l) => l.xEnd - l.x).filter((w) => w > 0);
    const fullWidth = lineLens.length ? Math.max(...lineLens) : 0;
    pageStartWord.push(b.position());

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      let newPara = false;
      if (prevLine) {
        const samePage = i > 0;
        const gap = samePage ? (prevLine.y - l.y) / l.size : typicalGap;
        const indent = l.x - leftX > l.size * 0.9 && l.x - leftX < fullWidth * 0.5;
        const prevShort = fullWidth > 0 && prevLine.xEnd - prevLine.x < fullWidth * 0.75;
        const prevEnds = /[.!?…:»"”)]$/.test(prevLine.text);
        const sizeJump = Math.abs(l.size - prevLine.size) > bodySize * 0.15;
        if (samePage && gap > typicalGap * 1.45) newPara = true;
        else if (indent && (prevEnds || prevShort)) newPara = true;
        else if (prevEnds && prevShort) newPara = true;
        else if (sizeJump) newPara = true;
      }

      let text = l.text;
      if (newPara) {
        if (pendingHyphen) b.text(' ');
        pendingHyphen = false;
        b.breakParagraph();
      }

      // Перенос слова: «сло-» + «во»
      if (/[A-Za-zА-Яа-яЁё]-$/.test(text) || /\u00ad$/.test(text)) {
        b.text(text.replace(/[-\u00ad]$/, ''));
        pendingHyphen = true;
      } else {
        if (pendingHyphen && !/^[a-zа-яё]/.test(text)) b.text('-');
        b.text(text + ' ');
        pendingHyphen = false;
      }
      prevLine = l;
    }
  }
  if (pendingHyphen) b.text(' ');

  // Главы из закладок
  const pageIndexByNum = new Map();
  pages.forEach((pg, i) => pageIndexByNum.set(pg.num, i));
  const outline = outlineEntries(doc, findCatalog(doc), pageIndexByNum);

  const result = b.finish();
  const chapters = [];
  for (const o of outline) {
    if (o.page === undefined || o.page < 0 || o.page >= pageStartWord.length) continue;
    const index = Math.min(pageStartWord[o.page], Math.max(0, result.words.length - 1));
    chapters.push({ title: o.title.replace(/\s+/g, ' ').trim().slice(0, 120), index, level: o.level });
  }
  chapters.sort((x, y) => x.index - y.index);
  result.chapters = chapters;

  // Проверка качества: скан или «немые» шрифты
  const sample = result.words.slice(0, 3000).join(' ');
  const bad = (sample.match(/[\ufffd\ue000-\uf8ff]/g) || []).length;
  if (result.words.length < 20) {
    throw new Error('В этом PDF нет текстового слоя — похоже, это скан. Нужен PDF с текстом или EPUB/FB2.');
  }
  if (bad > sample.length * 0.1) {
    throw new Error('Шрифты этого PDF не содержат таблицы символов, текст не извлекается. Попробуйте EPUB/FB2 версию книги.');
  }

  // Метаданные
  let title = null;
  let author = null;
  try {
    const t = doc.s.lastIndexOf('trailer');
    let info = null;
    if (t >= 0) {
      const tr = new Lexer(doc.s, t + 7).next();
      info = tr && doc.resolve(tr.Info);
    }
    if (!info) {
      for (const n of doc.objects.keys()) {
        const d = doc.getObject(n).dict;
        if (d && typeof d === 'object' && doc.resolve(d.Type)?.name === 'XRef' && d.Info) {
          info = doc.resolve(d.Info);
          break;
        }
      }
    }
    if (info) {
      title = pdfTextString(doc.resolve(info.Title)).trim() || null;
      author = pdfTextString(doc.resolve(info.Author)).trim() || null;
      // Мусорные заголовки от генераторов («Microsoft Word - doc1.docx», «untitled»)
      if (title && /^(microsoft word|untitled|без названия|document\d*$)/i.test(title)) title = null;
    }
  } catch {}

  return { title, author, ...result };
}

// для тестов
export const __internals = { Lexer, parseCMap, glyphToUnicode, latin1ToBytes, decodeUtf16 };
