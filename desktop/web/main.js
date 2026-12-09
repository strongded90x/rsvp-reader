// RSVP Reader для Windows — интерфейс.
import { phraseFocusIndex, lastLE } from '../../src/utils/rsvp.js';
import { formatLabel } from '../../src/parsers/index.js';
import * as store from './store.js';
import { Player } from './player.js';
import { isNative, onNative, ready, setTheme, toggleFullscreen, isFullscreen } from './platform.js';
import { base64ToBytes } from '../../src/parsers/bytes.js';
import { WELCOME_TITLE, WELCOME_TEXT } from './welcome.js';

const $ = (s) => document.querySelector(s);
const PIVOT = 0.42; // опорная буква — чуть левее центра, как на телефоне
const fmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

let settings = store.getSettings();
let view = 'library';
let reader = null; // { book, content, player }

// ============================================================================
// Тема и настройки
// ============================================================================

const darkQuery = matchMedia('(prefers-color-scheme: dark)');

function applySettings() {
  const theme = settings.theme === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : settings.theme;
  document.body.classList.remove('theme-dark', 'theme-light', 'theme-sepia');
  document.body.classList.add(`theme-${theme}`);
  const root = document.documentElement.style;
  root.setProperty('--word-font', `var(--word-${settings.font})`);
  root.setProperty('--size', `${settings.size}px`);
  const cs = getComputedStyle(document.body);
  setTheme(cs.getPropertyValue('--bg').trim(), cs.getPropertyValue('--fg').trim(), theme === 'dark');
  measureCache.clear();
  if (reader) {
    renderWord(reader.player.phraseAt(reader.player.idx));
    updateToolbar();
  }
  renderSettingsPreview();
}
darkQuery.addEventListener('change', () => settings.theme === 'auto' && applySettings());

function setSetting(k, v) {
  settings = { ...settings, [k]: v };
  store.saveSettings(settings);
  applySettings();
  syncSettingsUI();
  if (k === 'context' && reader) renderContext(true);
  if (k === 'chunk' && reader) reader.player.seek(reader.player.idx);
}

// ============================================================================
// Укладка слова: опорная буква точно в точке фиксации
// ============================================================================

const canvas = document.createElement('canvas').getContext('2d');
const measureCache = new Map();
function measure(text, font) {
  if (!text) return 0;
  const key = font + '\u0001' + text;
  let w = measureCache.get(key);
  if (w === undefined) {
    canvas.font = font;
    w = canvas.measureText(text).width;
    if (measureCache.size > 5000) measureCache.clear();
    measureCache.set(key, w);
  }
  return w;
}

function layoutInto(el, text, width, pivotX) {
  const [pre, orp, post] = el.children;
  const f = phraseFocusIndex(text);
  pre.textContent = text.slice(0, f);
  orp.textContent = text.charAt(f);
  post.textContent = text.slice(f + 1);
  // getComputedStyle().font пуст при font-kerning: none — собираем строку шрифта сами
  const cs = getComputedStyle(pre);
  const fontPre = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const fontOrp = `${getComputedStyle(orp).fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const wPre = measure(pre.textContent, fontPre);
  const wOrp = measure(orp.textContent, fontOrp);
  const wPost = measure(post.textContent, fontPre);
  const margin = width * 0.05;
  // Не влезает — уменьшаем масштабом вокруг опорной буквы (она остаётся на месте)
  const k = Math.min(1, (pivotX - margin) / Math.max(1, wPre + wOrp / 2), (width - pivotX - margin) / Math.max(1, wOrp / 2 + wPost));
  const ox = wPre + wOrp / 2;
  el.style.setProperty('--x', `${pivotX - ox}px`);
  el.style.setProperty('--ox', `${ox}px`);
  el.style.setProperty('--k', k.toFixed(4));
}

const wordEl = $('#word');
const stageEl = $('#stage');
let stageW = 0;

function layoutStage() {
  stageW = stageEl.clientWidth;
  stageEl.style.setProperty('--tick', `${stageW * PIVOT - stageW * 0.12}px`);
}

function renderWord(p) {
  if (!stageW) layoutStage();
  layoutInto(wordEl, p.text, stageW, stageW * PIVOT);
}

new ResizeObserver(() => {
  layoutStage();
  if (reader) renderWord(reader.player.phraseAt(reader.player.idx));
  renderSettingsPreview();
}).observe(stageEl);

// ============================================================================
// Библиотека
// ============================================================================

function hue(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

function coverEl(book) {
  const d = document.createElement('div');
  d.className = 'cover';
  if (book.cover) {
    const img = new Image();
    img.src = book.cover;
    img.alt = '';
    img.decoding = 'async';
    d.append(img);
  } else {
    const h = hue(book.title || '');
    d.classList.add('gen');
    d.style.background = `linear-gradient(160deg, hsl(${h} 32% 42%), hsl(${(h + 40) % 360} 38% 22%))`;
    d.innerHTML = '<div class="g-title"></div><div class="g-author"></div><div class="g-fmt"></div>';
    d.querySelector('.g-title').textContent = book.title;
    d.querySelector('.g-author').textContent = book.author || '';
    d.querySelector('.g-fmt').textContent = formatLabel(book.format);
  }
  return d;
}

function progressOf(book) {
  const p = store.getProgress(book.id);
  const pct = p.finished ? 100 : book.wordCount ? Math.min(100, ((p.idx + 1) / book.wordCount) * 100) : 0;
  return { pct: p.idx > 0 || p.finished ? pct : 0, left: Math.max(0, book.wordCount - (p.idx || 0)), finished: !!p.finished };
}

const timeLeft = (words) => {
  const min = Math.round((words / settings.wpm) * 1.15);
  if (min < 1) return '< 1 мин';
  if (min < 60) return `${min} мин`;
  return `${Math.floor(min / 60)} ч ${min % 60 ? `${min % 60} мин` : ''}`.trim();
};

let books = [];

async function renderLibrary() {
  books = await store.listBooks();
  // сегодня
  const st = store.getStats();
  const today = st.daily[store.dayKey()] || 0;
  const s = store.streak(st.daily);
  const goal = settings.goal;
  $('#today').innerHTML =
    `<b>${fmt(today)}</b> слов сегодня` +
    (goal ? `<span class="goal"><i style="width:${Math.min(100, (today / goal) * 100)}%"></i></span>${fmt(goal)}` : '') +
    (s ? ` · 🔥 ${s}` : '');

  // продолжить
  const last = books.find((b) => b.id === store.lastBookId()) || books.find((b) => b.lastOpenedAt);
  const cont = $('#continue');
  if (last && books.length) {
    const pr = progressOf(last);
    cont.hidden = false;
    cont.innerHTML = '';
    cont.append(coverEl(last));
    const body = document.createElement('div');
    body.className = 'c-body';
    body.innerHTML = `<div class="c-label">Продолжить · Enter</div><div class="c-title"></div><div class="c-meta"></div><div class="c-bar"><i style="width:${pr.pct}%"></i></div>`;
    body.querySelector('.c-title').textContent = last.title;
    body.querySelector('.c-meta').textContent = pr.finished
      ? 'Прочитана ✓'
      : `${pr.pct.toFixed(0)}% · ≈ ${timeLeft(pr.left)} до конца`;
    cont.append(body);
    const go = document.createElement('div');
    go.className = 'c-go';
    go.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
    cont.append(go);
    cont.onclick = () => openBook(last.id);
  } else cont.hidden = true;

  $('#search').hidden = books.length < 8;
  $('#empty').hidden = books.length > 0;
  renderGrid();
}

function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const grid = $('#grid');
  grid.innerHTML = '';
  const list = q ? books.filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(q)) : books;
  list.forEach((b, i) => {
    const el = document.createElement('div');
    el.className = 'book';
    el.style.animationDelay = `${Math.min(i, 12) * 25}ms`;
    const pr = progressOf(b);
    el.append(coverEl(b));
    el.insertAdjacentHTML(
      'beforeend',
      `<div class="b-title"></div><div class="b-meta"></div>${pr.pct ? `<div class="b-bar"><i style="width:${pr.pct}%"></i></div>` : ''}<button class="b-more" title="Ещё"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button>`
    );
    el.querySelector('.b-title').textContent = b.title;
    el.querySelector('.b-meta').textContent = [b.author, pr.finished ? '✓' : pr.pct ? `${pr.pct.toFixed(0)}%` : `${fmt(b.wordCount)} слов`]
      .filter(Boolean)
      .join(' · ');
    el.onclick = (e) => {
      if (e.target.closest('.b-more')) {
        e.stopPropagation();
        bookMenu(b, e.clientX, e.clientY);
      } else openBook(b.id);
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      bookMenu(b, e.clientX, e.clientY);
    };
    grid.append(el);
  });
}
$('#search').addEventListener('input', renderGrid);

function bookMenu(book, x, y) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = '<button data-a="open">Открыть</button><button data-a="rename">Переименовать</button><button data-a="restart">Читать сначала</button><button data-a="del" class="danger">Удалить</button>';
  m.style.left = `${Math.min(x, innerWidth - 200)}px`;
  m.style.top = `${Math.min(y, innerHeight - 180)}px`;
  m.onclick = async (e) => {
    const a = e.target.dataset.a;
    closeMenu();
    if (a === 'open') openBook(book.id);
    if (a === 'restart') {
      store.setProgress(book.id, 0, { finished: false });
      openBook(book.id);
    }
    if (a === 'rename') {
      const t = prompt('Новое название', book.title);
      if (t && t.trim()) {
        await store.updateBook(book.id, { title: t.trim() });
        renderLibrary();
      }
    }
    if (a === 'del' && confirm(`Удалить «${book.title}»?`)) {
      await store.deleteBook(book.id);
      renderLibrary();
    }
  };
  document.body.append(m);
  setTimeout(() => addEventListener('mousedown', closeMenuOutside), 0);
}
function closeMenuOutside(e) {
  if (!e.target.closest('.menu')) closeMenu();
}
function closeMenu() {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  removeEventListener('mousedown', closeMenuOutside);
}

// ============================================================================
// Импорт: файлы, вставка, ссылки, «Открыть с помощью»
// ============================================================================

let busyCount = 0;
function busy(text) {
  busyCount++;
  $('#busy-text').textContent = text;
  $('#busy').hidden = false;
  return () => {
    if (--busyCount <= 0) {
      busyCount = 0;
      $('#busy').hidden = true;
    }
  };
}

let toastTimer;
function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

async function importTask(label, fn, open = true) {
  const done = busy(label);
  try {
    const book = await fn();
    if (open && book) openBook(book.id);
    else renderLibrary();
    return book;
  } catch (e) {
    console.warn(e);
    toast(e.message || 'Не удалось открыть');
    return null;
  } finally {
    done();
  }
}

async function importFiles(fileList) {
  const files = [...fileList];
  let first = null;
  for (const f of files) {
    const book = await importTask(`Открываем «${f.name}»…`, async () => store.addBookFromBytes(new Uint8Array(await f.arrayBuffer()), f.name), false);
    if (book && !first) first = book;
  }
  if (first) openBook(first.id);
}

const isUrl = (s) => /^(https?:\/\/|www\.)\S+$/i.test(s.trim());

async function importPasted(text) {
  const t = text.trim();
  if (!t) return;
  if (isUrl(t)) return importTask('Загружаем страницу…', () => store.addBookFromUrl(t));
  if (t.split(/\s+/).length < 3) return toast('Слишком мало текста');
  return importTask('Сохраняем текст…', () => store.addBookFromText(t));
}

$('#file').addEventListener('change', (e) => {
  importFiles(e.target.files);
  e.target.value = '';
});

// перетаскивание
let dragDepth = 0;
addEventListener('dragenter', (e) => {
  if (![...e.dataTransfer.types].includes('Files')) return;
  dragDepth++;
  $('#drop').hidden = false;
});
addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $('#drop').hidden = true;
  }
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('#drop').hidden = true;
  if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
  else {
    const t = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (t) importPasted(t);
  }
});

// Ctrl+V в библиотеке
addEventListener('paste', (e) => {
  if (view !== 'library' || !$('#paste').hidden || e.target.closest('input, textarea')) return;
  if (e.clipboardData.files.length) return importFiles(e.clipboardData.files);
  const t = e.clipboardData.getData('text/plain');
  if (t) importPasted(t);
});

// окно «Вставить»
function openPaste() {
  $('#paste').hidden = false;
  $('#paste-text').value = '';
  $('#paste-count').textContent = '';
  setTimeout(() => $('#paste-text').focus(), 30);
}
$('#paste-text').addEventListener('input', (e) => {
  const v = e.target.value.trim();
  $('#paste-count').textContent = !v ? '' : isUrl(v) ? 'Ссылка — загрузим статью' : `${fmt(v.split(/\s+/).length)} слов`;
});
$('#paste-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.ctrlKey) pasteGo();
});
function pasteGo() {
  const v = $('#paste-text').value;
  $('#paste').hidden = true;
  importPasted(v);
}

// «Открыть с помощью» и повторный запуск exe с файлом
onNative((m) => {
  if (m.e === 'file') {
    importTask(`Открываем «${m.name}»…`, () => store.addBookFromBytes(base64ToBytes(m.data), m.name));
  } else if (m.e === 'error') toast(m.message);
});

// ============================================================================
// Читалка
// ============================================================================

const contextEl = $('#context');
let ctxRange = null;
let statsTimer = null;
let idleTimer = null;

async function openBook(id) {
  const book = await store.getBook(id);
  if (!book) return;
  closeReader();
  const done = busy('Открываем…');
  let content;
  try {
    content = await store.loadContent(book);
  } catch (e) {
    toast(e.message);
    done();
    return;
  }
  done();
  store.setLastBookId(id);
  store.updateBook(id, { lastOpenedAt: Date.now() });

  const prog = store.getProgress(id);
  let start = prog.idx || 0;
  if (prog.total && prog.total !== content.words.length) start = Math.round((start / prog.total) * content.words.length);
  start = Math.max(0, Math.min(start, content.words.length - 1));

  const player = new Player({
    content,
    getWpm: () => settings.wpm,
    getChunk: () => settings.chunk,
    getRamp: () => settings.ramp,
    onShow: (p) => onShow(p),
    onState: (playing) => onPlayState(playing),
    onFinish: () => onFinish(),
  });
  reader = { book, content, player, finished: !!prog.finished };

  $('#r-book').textContent = book.title;
  $('#finish').hidden = true;
  wordEl.hidden = false;
  showView('reader');
  layoutStage();
  player.show(start);
  renderContext(true);
  updateToolbar();
  statsTimer = setInterval(flushStats, 5000);
}

function closeReader() {
  if (!reader) return;
  reader.player.pause();
  flushStats();
  saveProgress();
  clearInterval(statsTimer);
  reader = null;
  ctxRange = null;
  document.body.classList.remove('playing', 'idle');
}

function saveProgress(extra) {
  if (!reader) return;
  store.setProgress(reader.book.id, reader.player.idx, { total: reader.content.words.length, ...(extra || {}) });
}

function flushStats(finished = 0) {
  if (!reader) return;
  const { words, ms } = reader.player.takeStats();
  store.addStats(words, ms, finished);
  saveProgress();
}

function chapterAt(i) {
  const ch = reader.content.chapters;
  if (!ch.length) return -1;
  return lastLE(ch.map((c) => c.index), i);
}

function onShow(p) {
  renderWord(p);
  const total = reader.content.words.length;
  const pct = ((p.start + 1) / total) * 100;
  $('#progress-fill').style.width = `${pct}%`;
  const ci = chapterAt(p.start);
  $('#r-chapter').textContent = ci >= 0 ? reader.content.chapters[ci].title : '';
  $('#r-meta').textContent = `${pct.toFixed(pct < 10 ? 1 : 0)}% · ≈ ${timeLeft(total - p.start)}`;
  highlightContext(p);
}

function onPlayState(playing) {
  document.body.classList.toggle('playing', playing);
  renderContext();
  if (playing) armIdle();
  else {
    clearTimeout(idleTimer);
    document.body.classList.remove('idle');
    flushStats();
  }
}

function onFinish() {
  const first = !reader.finished;
  reader.finished = true;
  flushStats(first ? 1 : 0);
  saveProgress({ finished: true });
  wordEl.hidden = true;
  $('#finish').hidden = false;
}

function armIdle() {
  clearTimeout(idleTimer);
  document.body.classList.remove('idle');
  if (reader && reader.player.playing) idleTimer = setTimeout(() => document.body.classList.add('idle'), 1600);
}
addEventListener('mousemove', () => view === 'reader' && armIdle());

function updateToolbar() {
  $('#wpm').textContent = `${settings.wpm} сл/мин`;
  $('#chunk-btn').textContent = settings.chunk === 1 ? '1 слово' : `до ${settings.chunk}`;
  $('#ctx-btn').textContent = { off: 'Текст: скрыт', pause: 'Текст: на паузе', always: 'Текст: всегда' }[settings.context];
}

// --- контекст ---

function contextVisible() {
  return reader && settings.context !== 'off' && (settings.context === 'always' || !reader.player.playing);
}

function computeRange(i) {
  const arr = reader.content.breaksArr;
  const k = lastLE(arr, i);
  let start = k >= 0 ? arr[k] : 0;
  if (k > 0) start = arr[k - 1]; // предыдущий абзац тоже — для контекста сверху
  start = Math.max(start, i - 220);
  let end = Math.min(reader.content.words.length, i + 400);
  const nextAfter = arr.find((b) => b > i + 200);
  if (nextAfter && nextAfter < end) end = nextAfter;
  return [start, end];
}

function renderContext(force) {
  if (!reader) return;
  const vis = contextVisible();
  contextEl.classList.toggle('off', !vis);
  if (!vis) return;
  const i = reader.player.idx;
  if (!force && ctxRange && i >= ctxRange[0] && i < ctxRange[1] - 30) {
    highlightContext(reader.player.phraseAt(i));
    return;
  }
  ctxRange = computeRange(i);
  const [a, b] = ctxRange;
  const { words, breaks } = reader.content;
  let html = '<div class="context-inner"><p>';
  for (let j = a; j < b; j++) {
    if (j > a && breaks.has(j)) html += '</p><p>';
    html += `<span class="w" data-i="${j}">${escapeHtml(words[j])}</span> `;
  }
  html += '</p></div>';
  contextEl.innerHTML = html;
  highlightContext(reader.player.phraseAt(i), true);
}

const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

let lastHl = [];
function highlightContext(p, instant) {
  if (!reader || contextEl.classList.contains('off')) return;
  if (!ctxRange || p.start < ctxRange[0] || p.start >= ctxRange[1] - 30) return renderContext(true);
  lastHl.forEach((el) => el.classList.remove('cur'));
  lastHl = [];
  const inner = contextEl.firstChild;
  for (let j = p.start; j < p.end; j++) {
    const el = inner.querySelector(`[data-i="${j}"]`);
    if (el) {
      el.classList.add('cur');
      lastHl.push(el);
    }
  }
  const cur = lastHl[0];
  if (!cur) return;
  // текущая строка всегда на одной высоте — и в начале книги тоже
  const y = cur.offsetTop - contextEl.clientHeight * 0.3;
  if (instant) {
    inner.style.transition = 'none';
    inner.style.transform = `translateY(${-y}px)`;
    void inner.offsetHeight;
    inner.style.transition = '';
  } else inner.style.transform = `translateY(${-y}px)`;
}

contextEl.addEventListener('click', (e) => {
  const w = e.target.closest('.w');
  if (w && reader) reader.player.seek(+w.dataset.i);
});

// --- навигация ---

function step(delta) {
  if (!reader) return;
  const pl = reader.player;
  $('#finish').hidden = true;
  wordEl.hidden = false;
  pl.seek(pl.idx + delta);
}

function paragraph(dir) {
  const arr = reader.content.breaksArr;
  const i = reader.player.idx;
  const k = lastLE(arr, i);
  let t;
  if (dir > 0) t = k + 1 < arr.length ? arr[k + 1] : reader.content.words.length - 1;
  else {
    const ps = k >= 0 ? arr[k] : 0;
    t = i - ps <= 2 && k > 0 ? arr[k - 1] : ps;
  }
  reader.player.seek(t);
}

function chapter(dir) {
  const ch = reader.content.chapters;
  if (!ch.length) return paragraph(dir);
  const ci = chapterAt(reader.player.idx);
  const t = dir > 0 ? ch[Math.min(ch.length - 1, ci + 1)] : ch[Math.max(0, reader.player.idx - (ch[ci]?.index || 0) < 5 ? ci - 1 : ci)];
  if (t) reader.player.seek(t.index);
}

function speed(delta) {
  setSetting('wpm', Math.max(100, Math.min(1200, settings.wpm + delta)));
  updateToolbar();
  toast(`${settings.wpm} слов/мин`, 900);
}

function cycleContext() {
  const order = ['off', 'pause', 'always'];
  setSetting('context', order[(order.indexOf(settings.context) + 1) % 3]);
  updateToolbar();
}

function cycleChunk(v) {
  setSetting('chunk', v || (settings.chunk % 3) + 1);
  updateToolbar();
}

// прогресс-бар: клик — перемотка, подсказка — глава
const progressEl = $('#progress');
progressEl.addEventListener('mousemove', (e) => {
  if (!reader) return;
  const r = progressEl.getBoundingClientRect();
  const f = (e.clientX - r.left) / r.width;
  const i = Math.floor(f * reader.content.words.length);
  const ci = chapterAt(i);
  const tip = $('#progress-tip');
  tip.textContent = `${(f * 100).toFixed(0)}%${ci >= 0 ? ` · ${reader.content.chapters[ci].title}` : ''}`;
  tip.style.left = `${Math.max(60, Math.min(r.width - 60, e.clientX - r.left))}px`;
});
progressEl.addEventListener('click', (e) => {
  if (!reader) return;
  const r = progressEl.getBoundingClientRect();
  step(Math.floor(((e.clientX - r.left) / r.width) * reader.content.words.length) - reader.player.idx);
});

// клик по слову — пуск/пауза, двойной — весь экран, колесо — по словам
stageEl.addEventListener('click', () => reader && reader.player.toggle());
stageEl.addEventListener('dblclick', () => toggleFullscreen());
$('#reader').addEventListener(
  'wheel',
  (e) => {
    if (!reader || e.target.closest('.context')) {
      if (reader && e.target.closest('.context') && !reader.player.playing) step(e.deltaY > 0 ? 3 : -3);
      return;
    }
    e.preventDefault();
    const p = reader.player;
    if (e.deltaY > 0) step(p.end - p.idx);
    else step(p.prevStart() - p.idx);
  },
  { passive: false }
);

// --- оглавление ---

function openToc() {
  if (!reader) return;
  const list = $('#toc-list');
  const ch = reader.content.chapters;
  const total = reader.content.words.length;
  const cur = chapterAt(reader.player.idx);
  list.innerHTML = ch.length ? '' : '<p style="color:var(--muted);padding:0 12px">В этой книге нет глав. Перематывайте полосой внизу.</p>';
  ch.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = `l${Math.min(3, c.level || 1)}${i === cur ? ' cur' : ''}`;
    b.innerHTML = '<span></span><em></em>';
    b.querySelector('span').textContent = c.title;
    b.querySelector('em').textContent = `${Math.round((c.index / total) * 100)}%`;
    b.onclick = () => {
      closeToc();
      reader.player.seek(c.index);
    };
    list.append(b);
  });
  $('#toc').hidden = false;
  list.querySelector('.cur')?.scrollIntoView({ block: 'center' });
}
const closeToc = () => ($('#toc').hidden = true);

// ============================================================================
// Настройки
// ============================================================================

function syncSettingsUI() {
  document.querySelectorAll('.seg').forEach((seg) => {
    const k = seg.dataset.set;
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(settings[k]) === b.dataset.v));
  });
  document.querySelectorAll('input[type=range][data-set]').forEach((r) => (r.value = settings[r.dataset.set]));
  $('#size-val').textContent = settings.size;
  $('#wpm-val').textContent = settings.wpm;
}

document.querySelectorAll('.seg').forEach((seg) =>
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const raw = b.dataset.v;
    const v = raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? +raw : raw;
    setSetting(seg.dataset.set, v);
  })
);
document.querySelectorAll('input[type=range][data-set]').forEach((r) =>
  r.addEventListener('input', () => {
    setSetting(r.dataset.set, +r.value);
    updateToolbar();
  })
);

function renderSettingsPreview() {
  const box = $('#set-preview');
  if ($('#settings').hidden) return;
  let el = box.querySelector('.word');
  if (!el) {
    el = document.createElement('div');
    el.className = 'word';
    el.innerHTML = '<span class="pre"></span><span class="orp"></span><span class="post"></span>';
    box.append(el);
  }
  el.style.fontSize = `${Math.min(settings.size, 64)}px`;
  layoutInto(el, 'литература', box.clientWidth, box.clientWidth * PIVOT);
}

function openSettings() {
  $('#settings').hidden = false;
  syncSettingsUI();
  renderSettingsPreview();
}

// ============================================================================
// Переходы, кнопки, клавиатура
// ============================================================================

function showView(v) {
  view = v;
  $('#library').hidden = v !== 'library';
  $('#reader').hidden = v !== 'reader';
  if (v === 'library') renderLibrary();
}

function goLibrary() {
  closeReader();
  closeToc();
  showView('library');
}

const actions = {
  open: () => $('#file').click(),
  paste: openPaste,
  'paste-go': pasteGo,
  'paste-close': () => ($('#paste').hidden = true),
  settings: openSettings,
  'settings-close': () => ($('#settings').hidden = true),
  back: goLibrary,
  toggle: () => reader && reader.player.toggle(),
  back10: () => step(-10),
  fwd10: () => step(10),
  'para-back': () => paragraph(-1),
  'para-fwd': () => paragraph(1),
  slower: () => speed(-25),
  faster: () => speed(25),
  chunk: () => cycleChunk(),
  context: cycleContext,
  toc: openToc,
  'toc-close': closeToc,
  fullscreen: () => toggleFullscreen(),
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && actions[b.dataset.act]) {
    e.stopPropagation();
    actions[b.dataset.act]();
  }
});
document.querySelectorAll('.modal').forEach((m) => m.addEventListener('mousedown', (e) => e.target === m && (m.hidden = true)));

addEventListener('keydown', (e) => {
  const typing = e.target.closest && e.target.closest('input, textarea');
  const modal = [...document.querySelectorAll('.modal')].find((m) => !m.hidden);
  if (e.key === 'Escape') {
    if (modal) return (modal.hidden = true);
    if (!$('#toc').hidden) return closeToc();
    if (isFullscreen()) return toggleFullscreen(false);
    if (view === 'reader') return reader && reader.player.playing ? reader.player.pause() : goLibrary();
  }
  if (typing || modal) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'o') return e.preventDefault(), actions.open();
  if (e.ctrlKey && e.key === ',') return e.preventDefault(), openSettings();
  if (e.key === 'F11' || (!e.ctrlKey && e.key.toLowerCase() === 'f') || e.key.toLowerCase() === 'а') return e.preventDefault(), toggleFullscreen();

  if (view === 'library') {
    if (e.key === 'Enter') {
      const last = books.find((b) => b.id === store.lastBookId()) || books[0];
      if (last) openBook(last.id);
    }
    return;
  }
  if (!reader) return;
  const k = e.key;
  const handled = {
    ' ': () => reader.player.toggle(),
    ArrowLeft: () => (e.ctrlKey ? paragraph(-1) : e.shiftKey ? step(reader.player.prevStart() - reader.player.idx) : step(-10)),
    ArrowRight: () => (e.ctrlKey ? paragraph(1) : step(e.shiftKey ? reader.player.end - reader.player.idx : 10)),
    ArrowUp: () => speed(25),
    ArrowDown: () => speed(-25),
    '[': () => chapter(-1),
    ']': () => chapter(1),
    х: () => chapter(-1),
    ъ: () => chapter(1),
    Home: () => reader.player.seek(0),
    c: cycleContext,
    с: cycleContext,
    t: openToc,
    е: openToc,
    1: () => cycleChunk(1),
    2: () => cycleChunk(2),
    3: () => cycleChunk(3),
  }[k.length === 1 ? k.toLowerCase() : k];
  if (handled) {
    e.preventDefault();
    handled();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && reader) {
    reader.player.pause();
    flushStats();
  }
});
addEventListener('beforeunload', () => {
  flushStats();
  saveProgress();
});

// ============================================================================
// Старт
// ============================================================================

(async function init() {
  applySettings();
  if (!localStorage.getItem('rsvp:welcome')) {
    localStorage.setItem('rsvp:welcome', '1');
    try {
      const b = await store.addBookFromText(WELCOME_TEXT, WELCOME_TITLE);
      await store.updateBook(b.id, { author: 'RSVP Reader' });
    } catch (e) {
      console.warn(e);
    }
  }
  await renderLibrary();
  ready();
  if (!isNative) document.title = 'RSVP Reader';
})();

// своё контекстное меню только у книг; в полях ввода — обычное (вставить/копировать)
addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input, textarea, .context')) e.preventDefault();
});
