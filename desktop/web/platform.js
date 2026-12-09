// Мост к оболочке Windows (WebView2). В обычном браузере всё работает без неё,
// кроме загрузки статей с чужих сайтов (CORS) — там сеть идёт через C#.
import { base64ToBytes } from '../../src/parsers/bytes.js';

const wv = typeof window !== 'undefined' && window.chrome && window.chrome.webview;
export const isNative = !!wv;

let seq = 0;
const pending = new Map();
const listeners = new Set();

if (wv) {
  wv.addEventListener('message', (e) => {
    const m = e.data;
    if (m && m.re !== undefined && pending.has(m.re)) {
      pending.get(m.re)(m);
      pending.delete(m.re);
    } else if (m) {
      listeners.forEach((fn) => fn(m));
    }
  });
}

function call(cmd, args = {}) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    wv.postMessage({ cmd, id, ...args });
  });
}

/** Сообщения от оболочки: открытие файла из Проводника и т. п. */
export function onNative(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Сказать оболочке, что интерфейс готов принимать файлы. */
export function ready() {
  if (wv) wv.postMessage({ cmd: 'ready' });
}

export async function fetchBytes(url) {
  if (wv) {
    const r = await call('fetch', { url });
    if (r.error) throw new Error(r.error);
    return base64ToBytes(r.data);
  }
  let resp;
  try {
    resp = await fetch(url);
  } catch {
    throw new Error('Браузер не дал скачать страницу (ограничение CORS). В приложении для Windows это работает.');
  }
  if (!resp.ok) throw new Error(`Сайт ответил ошибкой ${resp.status}`);
  return new Uint8Array(await resp.arrayBuffer());
}

/** Цвет заголовка окна под тему, чтобы окно выглядело цельным. */
export function setTheme(bg, fg, dark) {
  if (wv) wv.postMessage({ cmd: 'theme', bg, fg, dark: dark ? 'true' : 'false' });
}

export function openExternal(url) {
  if (wv) wv.postMessage({ cmd: 'open', url });
  else window.open(url, '_blank', 'noopener');
}

// Весь экран: в оболочке — нативно (окно без рамки на весь монитор), в браузере — Fullscreen API
let nativeFull = false;
onNative((m) => {
  if (m.e === 'fullscreen') {
    nativeFull = !!m.on;
    document.body.classList.toggle('fullscreen', nativeFull);
  }
});

export function isFullscreen() {
  return wv ? nativeFull : !!document.fullscreenElement;
}

export function toggleFullscreen(on = !isFullscreen()) {
  if (wv) return wv.postMessage({ cmd: 'fullscreen', on: on ? 'true' : 'false' });
  if (!on) document.fullscreenElement && document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
