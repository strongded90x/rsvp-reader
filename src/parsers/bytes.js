/**
 * Работа с байтами без Buffer/atob/TextDecoder — чтобы одинаково
 * работало в Hermes (Android/iOS), в браузере и в Node (для тестов).
 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64.length; i++) LOOKUP[B64.charCodeAt(i)] = i;
LOOKUP['-'.charCodeAt(0)] = 62; // base64url
LOOKUP['_'.charCodeAt(0)] = 63;

export function base64ToBytes(b64) {
  const clean = b64.replace(/[^A-Za-z0-9+/\-_]/g, '');
  const len = clean.length;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < len; i += 4) {
    const n =
      (LOOKUP[clean.charCodeAt(i)] << 18) |
      (LOOKUP[clean.charCodeAt(i + 1)] << 12) |
      ((i + 2 < len ? LOOKUP[clean.charCodeAt(i + 2)] : 0) << 6) |
      (i + 3 < len ? LOOKUP[clean.charCodeAt(i + 3)] : 0);
    if (o < outLen) out[o++] = (n >> 16) & 255;
    if (o < outLen) out[o++] = (n >> 8) & 255;
    if (o < outLen) out[o++] = n & 255;
  }
  return out;
}

export function bytesToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < len ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < len ? B64[n & 63] : '=';
  }
  return out;
}

/** Собирает строку из массива кодов порциями (fromCharCode.apply падает на больших массивах). */
function codesToString(codes, count) {
  let s = '';
  const CHUNK = 8192;
  for (let i = 0; i < count; i += CHUNK) {
    s += String.fromCharCode.apply(null, codes.subarray(i, Math.min(i + CHUNK, count)));
  }
  return s;
}

/** Каждый байт → символ с тем же кодом (latin1). Нужно для разбора PDF. */
export function bytesToLatin1(bytes) {
  return codesToString(bytes, bytes.length);
}

export function latin1ToBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 255;
  return out;
}

// --- UTF-8 ---

export function isValidUtf8(bytes, limit = bytes.length) {
  let i = 0;
  const n = Math.min(limit, bytes.length);
  let multibyte = 0;
  while (i < n) {
    const b = bytes[i];
    if (b < 0x80) { i++; continue; }
    let need;
    if (b >= 0xc2 && b <= 0xdf) need = 1;
    else if (b >= 0xe0 && b <= 0xef) need = 2;
    else if (b >= 0xf0 && b <= 0xf4) need = 3;
    else return false;
    if (i + need >= n && n < bytes.length) return true; // обрезано лимитом проверки
    for (let k = 1; k <= need; k++) {
      if (i + k >= bytes.length) return true; // обрезанный хвост файла — не повод отбрасывать
      if ((bytes[i + k] & 0xc0) !== 0x80) return false;
    }
    multibyte++;
    i += need + 1;
  }
  return true;
}

export function decodeUtf8(bytes, start = 0) {
  const out = new Uint16Array(bytes.length - start + 1);
  let o = 0;
  let i = start;
  const n = bytes.length;
  while (i < n) {
    const b = bytes[i++];
    if (b < 0x80) {
      out[o++] = b;
    } else if (b >= 0xc0 && b < 0xe0 && i < n) {
      out[o++] = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
    } else if (b >= 0xe0 && b < 0xf0 && i + 1 < n) {
      out[o++] = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    } else if (b >= 0xf0 && i + 2 < n) {
      let cp =
        ((b & 0x07) << 18) |
        ((bytes[i++] & 0x3f) << 12) |
        ((bytes[i++] & 0x3f) << 6) |
        (bytes[i++] & 0x3f);
      cp -= 0x10000;
      if (o + 2 > out.length) break;
      out[o++] = 0xd800 + (cp >> 10);
      out[o++] = 0xdc00 + (cp & 0x3ff);
    } else {
      out[o++] = 0xfffd;
    }
  }
  return codesToString(out, o);
}

export function encodeUtf8(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

export function decodeUtf16(bytes, start, littleEndian) {
  const count = Math.floor((bytes.length - start) / 2);
  const out = new Uint16Array(count);
  for (let k = 0; k < count; k++) {
    const i = start + k * 2;
    out[k] = littleEndian ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
  }
  return codesToString(out, count);
}

// --- Однобайтные кириллические кодировки ---

// windows-1251, байты 0x80–0xBF (0xC0–0xFF — это сплошной диапазон А–я)
const CP1251_HIGH = [
  0x0402, 0x0403, 0x201a, 0x0453, 0x201e, 0x2026, 0x2020, 0x2021, 0x20ac, 0x2030, 0x0409, 0x2039, 0x040a, 0x040c, 0x040b, 0x040f,
  0x0452, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x0098, 0x2122, 0x0459, 0x203a, 0x045a, 0x045c, 0x045b, 0x045f,
  0x00a0, 0x040e, 0x045e, 0x0408, 0x00a4, 0x0490, 0x00a6, 0x00a7, 0x0401, 0x00a9, 0x0404, 0x00ab, 0x00ac, 0x00ad, 0x00ae, 0x0407,
  0x00b0, 0x00b1, 0x0406, 0x0456, 0x0491, 0x00b5, 0x00b6, 0x00b7, 0x0451, 0x2116, 0x0454, 0x00bb, 0x0458, 0x0405, 0x0455, 0x0457,
];

export function decodeCp1251(bytes, start = 0) {
  const out = new Uint16Array(bytes.length - start);
  for (let i = start; i < bytes.length; i++) {
    const b = bytes[i];
    out[i - start] = b < 0x80 ? b : b >= 0xc0 ? 0x0410 + (b - 0xc0) : CP1251_HIGH[b - 0x80];
  }
  return codesToString(out, out.length);
}

// KOI8-R: 0xC0–0xFF
const KOI8_TAIL =
  'юабцдефгхийклмнопярстужвьызшэщчъЮАБЦДЕФГХИЙКЛМНОПЯРСТУЖВЬЫЗШЭЩЧЪ';

export function decodeKoi8r(bytes, start = 0) {
  let s = '';
  const parts = [];
  for (let i = start; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) s += String.fromCharCode(b);
    else if (b >= 0xc0) s += KOI8_TAIL[b - 0xc0];
    else if (b === 0xa3) s += 'ё';
    else if (b === 0xb3) s += 'Ё';
    else s += ' ';
    if (s.length > 4096) { parts.push(s); s = ''; }
  }
  parts.push(s);
  return parts.join('');
}

/**
 * Угадываем кодировку текста: BOM → объявление в XML → валидный UTF-8 → cp1251/koi8-r.
 */
export function decodeText(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return decodeUtf8(bytes, 3);
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return decodeUtf16(bytes, 2, true);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16(bytes, 2, false);

  const head = bytesToLatin1(bytes.subarray(0, 4096));
  const declared =
    head.slice(0, 256).match(/encoding\s*=\s*["']([\w\-]+)["']/i) ||
    head.match(/<meta[^>]+charset\s*=\s*["']?([\w\-]+)/i);
  if (declared) {
    const enc = declared[1].toLowerCase();
    if (enc.includes('1251')) return decodeCp1251(bytes);
    if (enc.includes('koi8')) return decodeKoi8r(bytes);
    if (enc.includes('utf-8') || enc.includes('utf8')) return decodeUtf8(bytes);
  }

  if (isValidUtf8(bytes)) return decodeUtf8(bytes);
  return looksLikeKoi8(bytes) ? decodeKoi8r(bytes) : decodeCp1251(bytes);
}

/**
 * В cp1251 строчные буквы (0xE0–0xFF) встречаются намного чаще заглавных (0xC0–0xDF).
 * В KOI8-R — наоборот. Простой и надёжный признак.
 */
function looksLikeKoi8(bytes) {
  let lowerCp = 0;
  let upperCp = 0;
  const n = Math.min(bytes.length, 200000);
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b >= 0xe0) lowerCp++;
    else if (b >= 0xc0) upperCp++;
  }
  return upperCp > lowerCp * 1.5;
}
