// Снимки интерфейса для страницы проекта: headless Edge + демо-библиотека в отдельном профиле.
//   node tools/shots.mjs <папка>      → library.png, reader.png, settings.png, dark/light/sepia.png, frames/NN.png
// Данные пользователя не трогаются: временный профиль браузера, интерфейс из build/app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'build', 'shots'));
const APP = path.join(ROOT, 'build', 'app');
const W = 1280, H = 800, DPR = 2;
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--web'], { stdio: 'inherit' });

// --- раздача интерфейса ---
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const f = path.join(APP, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/`;

// --- Edge ---
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rsvp-shots-'));
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(edge, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 50; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    if (targets.some((t) => t.type === 'page')) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0;
const pend = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (pend.has(d.id)) pend.get(d.id)(d), pend.delete(d.id);
};
const call = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function js(expr) {
  const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result.result.value;
}
async function shot(name) {
  await sleep(120);
  const r = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
}
async function key(k, extra = {}) {
  const codes = { ArrowRight: 39, Escape: 27, ' ': 32, Enter: 13 };
  for (const type of ['rawKeyDown', 'keyUp'])
    await call('Input.dispatchKeyEvent', { type, key: k, windowsVirtualKeyCode: codes[k] || 0, ...extra });
}

await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
await call('Page.navigate', { url });
await sleep(1500);

// --- демо-библиотека: книги в общественном достоянии, разный прогресс ---
const DEMO = [
  ['Капитанская дочка', 'А. С. Пушкин', 31000, 0.64],
  ['Шинель', 'Н. В. Гоголь', 9800, 1],
  ['Белые ночи', 'Ф. М. Достоевский', 23500, 0.18],
  ['Дама с собачкой', 'А. П. Чехов', 6100, 0],
  ['Алые паруса', 'А. С. Грин', 27000, 0.42],
  ['Бедная Лиза', 'Н. М. Карамзин', 5200, 0],
];
await js(`(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('rsvp-desktop', 1); r.onsuccess = () => res(r.result); });
  const demo = ${JSON.stringify(DEMO)};
  const t = db.transaction(['books', 'content'], 'readwrite');
  const now = Date.now();
  demo.forEach(([title, author, n, p], i) => {
    const id = 'demo' + i;
    t.objectStore('books').put({ id, title, author, format: 'fb2', addedAt: now - (i + 2) * 864e5, lastOpenedAt: p > 0 && p < 1 ? now - (i + 1) * 36e5 : undefined, wordCount: n, chapterCount: 0, cover: null });
    t.objectStore('content').put({ v: 3, text: Array(n).fill('слово').join(' '), breaks: [0], chapters: [] }, id);
    if (p) localStorage.setItem('rsvp:progress:' + id, JSON.stringify({ idx: Math.floor(n * p) - 1, total: n, finished: p === 1 }));
  });
  await new Promise((r) => (t.oncomplete = r));
  const today = new Date(); const k = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const daily = {}; for (let i = 0; i < 9; i++) { const d = new Date(today); d.setDate(d.getDate() - i); daily[k(d)] = i ? 2500 + (i * 731) % 2400 : 2140; }
  localStorage.setItem('rsvp:stats', JSON.stringify({ total: 48210, ms: 7.2e6, finished: 1, daily }));
  return true;
})()`);

// книга-инструкция: последняя открытая, стоим на «Глазам не нужно бегать…»
const welcome = await js(`(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('rsvp-desktop', 1); r.onsuccess = () => res(r.result); });
  const books = await new Promise((res) => { const q = db.transaction('books').objectStore('books').getAll(); q.onsuccess = () => res(q.result); });
  const b = books.find((x) => !x.id.startsWith('demo'));
  const c = await new Promise((res) => { const q = db.transaction('content').objectStore('content').get(b.id); q.onsuccess = () => res(q.result); });
  const words = c.text.split(' ');
  const idx = words.indexOf('Глазам');
  localStorage.setItem('rsvp:progress:' + b.id, JSON.stringify({ idx, total: words.length }));
  localStorage.setItem('rsvp:last', b.id);
  const t = db.transaction('books', 'readwrite'); t.objectStore('books').put({ ...b, lastOpenedAt: Date.now() });
  await new Promise((r) => (t.oncomplete = r));
  return { id: b.id, idx };
})()`);
console.log('книга-инструкция:', welcome);

await call('Page.reload');
await sleep(1500);
await shot('library.png');

// читалка на паузе с текстом вокруг
await key('Enter');
await sleep(900);
await shot('reader.png');

// кадры для анимации: панели спрятаны (как во время чтения), текст вокруг виден всегда
await js(`document.querySelector('[data-act=context]').click(), true`); // pause → always
await sleep(500);
await js(`document.body.classList.add('idle'), true`);
await sleep(700);
const words = [];
for (let i = 0; i < 12; i++) {
  await shot(`frames/${String(i).padStart(2, '0')}.png`);
  words.push(await js(`document.querySelector('#word').textContent`));
  await key('ArrowRight', { modifiers: 8 }); // Shift+→ — на одно слово
  await sleep(520);
  await js(`document.body.classList.add('idle'), true`);
}
fs.writeFileSync(path.join(OUT, 'frames', 'words.json'), JSON.stringify(words));
await js(`document.body.classList.remove('idle'), document.querySelector('[data-act=context]').click(), document.querySelector('[data-act=context]').click(), true`); // always → off → pause (порядок: off, pause, always)

// настройки поверх читалки
await js(`document.querySelector('[data-act=settings]') ? true : false`);
await key('Escape');
await sleep(400);
await js(`document.querySelector('[data-act=settings]').click(), true`);
await sleep(600);
await shot('settings.png');

// светлая и сепия: читалка
for (const theme of ['dark', 'light', 'sepia']) {
  await js(`document.querySelector('[data-set=theme] [data-v=${theme}]').click(), document.querySelector('[data-act=settings-close]').click(), true`);
  await key('Enter');
  await sleep(900);
  await shot(`${theme}.png`);
  await key('Escape');
  await sleep(400);
  await js(`document.querySelector('[data-act=settings]').click(), true`);
  await sleep(300);
}

ws.close();
proc.kill();
server.close();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
console.log('снимки:', OUT, words.join(' '));
