// Буква или цифра (латиница, кириллица, греческий и т. д.). Токен без них — «знак».
const LETTER = /[0-9A-Za-z\u00AA\u00B5\u00BA\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u03FF\u0400-\u052F\u0531-\u0587\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u10A0-\u10FF\u1E00-\u1FFF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

/**
 * Опорная буква (ORP — optimal recognition point): глаз фиксируется чуть левее центра слова.
 *   1 буква  → 0,  2–5 → 1,  6–9 → 2,  10–13 → 3,  14+ → 4
 * Кавычки, скобки, тире и пробелы по краям не считаем: у «Привет» и «— Привет,» опорная — «и».
 */
export function getFocusIndex(word) {
  if (!word) return 0;
  let lead = 0;
  while (lead < word.length && !LETTER.test(word.charAt(lead))) lead++;
  let end = word.length;
  while (end > lead && !LETTER.test(word.charAt(end - 1))) end--;
  const len = end - lead;
  if (len === 0) return Math.floor((word.length - 1) / 2);
  let f;
  if (len <= 1) f = 0;
  else if (len <= 5) f = 1;
  else if (len <= 9) f = 2;
  else if (len <= 13) f = 3;
  else f = 4;
  return lead + f;
}

// --- Знаки препинания ---------------------------------------------------------------
// Слово показываем целиком, вместе со своими знаками («Привет,», «(да)»). Токен без букв
// и цифр (отдельное «—», «»», «...», «(») сам на экран не выходит: он приклеивается к
// соседнему слову своего абзаца и показывается только вместе с ним. Та же логика —
// на браслете (band/src/common/rsvp.js).

export function isMark(token) {
  return !!token && !LETTER.test(token);
}

// Чистое оформление («*», «* * *», «___»): к слову не приклеиваем и не показываем
const DECOR = /^[*_~•·#=|\\]+$/;
const DASH = /^[\u2014\u2013\u2012\u2015\u2010\u2011-]+$/;
// Тянутся к следующему слову
const OPENERS = '\u00AB\u201E\u201A([{\u00BF\u00A1\u2116';
// Прямые и «английские» кавычки: открывают или закрывают — смотрим по месту
const AMBIG = '"\'\u201C\u201D\u2018\u2019`';
// После конца фразы (или двоеточия) тире/кавычка начинают новую реплику
const PHRASE_END = /[.!?\u2026:]["'\u00BB\u201C\u201D\u2019)\]]*$/;
// Без пробела к слову: закрывающие знаки после него, открывающие — перед ним
const TIGHT_AFTER = '.,!?;:\u2026\u00BB)]}"\'\u201C\u201D\u2018\u2019`%';
const TIGHT_BEFORE = '\u00AB\u201E\u201A([{\u00BF\u00A1"\'\u201C\u201D\u2018\u2019`';
// Длиннее серии знаков не разбираем (защита от «. . . . .» на страницу)
const MAX_RUN = 8;

const isWordAt = (words, j) => j >= 0 && j < words.length && !isMark(words[j]);
const isMarkAt = (words, j) => j >= 0 && j < words.length && isMark(words[j]);

// 1 — к следующему слову, -1 — к предыдущему, 0 — всё равно (оформление)
function leaning(words, breaks, j) {
  const t = words[j];
  if (DECOR.test(t)) return 0;
  const c = t.charAt(0);
  if (OPENERS.includes(c)) return 1;
  if (DASH.test(t) || AMBIG.includes(c)) {
    if (breaks.has(j)) return 1;
    const prev = words[j - 1];
    return !prev || PHRASE_END.test(prev) ? 1 : -1;
  }
  return -1;
}

// Серия знаков вокруг j и владелец каждого: индекс слова или -1 (показать не с кем)
function markRun(words, breaks, j) {
  let a = j;
  let b = j;
  while (j - a < MAX_RUN && isMarkAt(words, a - 1)) a--;
  while (b - j < MAX_RUN && isMarkAt(words, b + 1)) b++;
  const L = a - 1;
  const R = b + 1;
  // Абзац не пересекаем: назад — пока не встретится начало абзаца,
  // вперёд — только если следующее слово в том же абзаце
  let lastBack = a - 1;
  if (isWordAt(words, L)) while (lastBack < b && !breaks.has(lastBack + 1)) lastBack++;
  let firstFwd = b + 1;
  if (isWordAt(words, R) && !breaks.has(R)) {
    firstFwd = b;
    while (firstFwd > a && !breaks.has(firstFwd)) firstFwd--;
  }
  // Порядок сохраняем: сначала знаки к предыдущему слову, потом — к следующему
  let split = a;
  while (split <= b && split <= lastBack && !(leaning(words, breaks, split) === 1 && split >= firstFwd)) split++;
  const owner = [];
  for (let k = a; k <= b; k++) owner.push(k < split ? L : k >= firstFwd ? R : -1);
  return { a, b, owner };
}

/**
 * Что показать на месте токена i: слово вместе с приклеенными знаками.
 * start…end (включительно) — токены одного показа, owner — само слово
 * (-1 — знак, которому не к кому приклеиться: его пропускаем).
 */
export function wordGroup(words, breaks, i) {
  const t = words[i];
  if (!t) return null;
  let o = i;
  if (isMark(t)) {
    const run = markRun(words, breaks, i);
    o = run.owner[i - run.a];
    if (o < 0) return { start: i, end: i, owner: -1, text: '' };
  }
  let start = o;
  let end = o;
  if (isMarkAt(words, o - 1)) {
    const left = markRun(words, breaks, o - 1);
    while (start - 1 >= left.a && left.owner[start - 1 - left.a] === o) start--;
  }
  if (isMarkAt(words, o + 1)) {
    const right = markRun(words, breaks, o + 1);
    while (end + 1 <= right.b && right.owner[end + 1 - right.a] === o) end++;
  }
  let text = words[o];
  for (let p = o - 1; p >= start; p--) {
    const s = words[p];
    if (DECOR.test(s)) continue;
    text = s + (TIGHT_BEFORE.includes(s.charAt(s.length - 1)) ? '' : ' ') + text;
  }
  for (let q = o + 1; q <= end; q++) {
    const u = words[q];
    if (DECOR.test(u)) continue;
    text += (TIGHT_AFTER.includes(u.charAt(0)) ? '' : ' ') + u;
  }
  return { start, end, owner: o, text };
}

/**
 * Сколько показывать слово (мс). База — 60000 / wpm, дальше надбавки:
 * длинное слово, цифры, запятая/двоеточие, конец предложения, конец абзаца.
 */
export function wordDuration({ word, wpm, nextIsParagraphStart }) {
  const base = 60000 / Math.max(60, wpm);
  let factor = 1;

  const len = word.length;
  if (len > 8) factor += 0.2;
  if (len > 12) factor += 0.25;
  if (len > 16) factor += 0.25;
  if (/\d/.test(word)) factor += 0.3;

  const trimmed = word.replace(/[»"”’)\]]+$/, '');
  const last = trimmed.slice(-1);
  if (',;:'.includes(last) || last === '—' || last === '–') factor += 0.35;
  if ('.!?…'.includes(last)) factor += 0.7;

  if (nextIsParagraphStart) factor += 0.9;

  return Math.round(base * factor);
}

/** Бинарный поиск: последний элемент массива ≤ value (индекс), или -1. */
export function lastLE(sorted, value) {
  let lo = 0;
  let hi = sorted.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= value) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/**
 * Что показать, начиная с токена i (режим 1–3 слов): слова вместе с приклеенными знаками.
 * Возвращает { start, end, parts, text }: токены start…end-1 показываются разом,
 * parts — слова со знаками, text — строка для экрана. Знаки без слова пропускаются молча.
 * Не перескакиваем через абзац и конец предложения, не собираем слишком длинные фразы.
 */
const MAX_PHRASE_CHARS = 18;
const SENTENCE_END = /[.!?\u2026:;]["\u00BB\u201D)]*$/;

export function phraseAt(words, breaks, i, size) {
  const parts = [];
  let start = i;
  let j = i;
  let chars = 0;
  while (j < words.length) {
    const g = wordGroup(words, breaks, j);
    if (parts.length) {
      if (parts.length >= size || breaks.has(j)) break;
      if (SENTENCE_END.test(parts[parts.length - 1])) break;
      if (g.text && chars + 1 + g.text.length > MAX_PHRASE_CHARS) break;
    }
    if (g.text) {
      if (!parts.length) start = Math.min(g.start, j);
      chars += (parts.length ? 1 : 0) + g.text.length;
      parts.push(g.text);
    }
    j = Math.max(g.end, j) + 1;
  }
  if (!parts.length) start = i;
  return { start, end: j, parts, text: parts.join(' ') };
}

/**
 * Опорная буква для фразы: берём слово, на которое приходится ~треть фразы,
 * и ставим опору по обычному правилу внутри него.
 */
export function phraseFocusIndex(phrase) {
  if (phrase.indexOf(' ') < 0) return getFocusIndex(phrase);
  const target = phrase.length * 0.35;
  let start = 0;
  let fallback = -1;
  for (const w of phrase.split(' ')) {
    const end = start + w.length;
    // Приклеенный знак («—») опорной точкой не бывает — берём ближайшее слово
    if (!isMark(w)) {
      if (fallback < 0 || target > start) fallback = start + getFocusIndex(w);
      if (target <= end) return fallback;
    }
    start = end + 1;
  }
  return fallback >= 0 ? fallback : getFocusIndex(phrase);
}

/** Сколько показывать фразу из нескольких слов. */
export function phraseDuration({ words, wpm, nextIsParagraphStart }) {
  if (words.length === 1) return wordDuration({ word: words[0], wpm, nextIsParagraphStart });
  let ms = 0;
  words.forEach((w, k) => {
    ms += wordDuration({ word: w, wpm, nextIsParagraphStart: k === words.length - 1 && nextIsParagraphStart });
  });
  // Группа читается чуть экономнее, чем те же слова по одному
  return Math.round(ms * 0.9);
}
