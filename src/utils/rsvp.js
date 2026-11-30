/**
 * Опорная буква (ORP — optimal recognition point): глаз фиксируется чуть левее центра слова.
 *   1 буква  → 0,  2–5 → 1,  6–9 → 2,  10–13 → 3,  14+ → 4
 * Кавычки и скобки в начале слова не считаем: у «Привет» опорная — «р», а не «П».
 */
const EDGE_PUNCT = /^[«»„“”"'‘’‚(\[{¿¡*_—–-]+/;
const TAIL_PUNCT = /[«»„“”"'‘’)\]}.,!?;:…*_—–-]+$/;

export function getFocusIndex(word) {
  if (!word) return 0;
  const lead = (word.match(EDGE_PUNCT) || [''])[0].length;
  const core = word.slice(lead).replace(TAIL_PUNCT, '');
  const len = core.length;
  if (len === 0) return Math.floor((word.length - 1) / 2);
  let f;
  if (len <= 1) f = 0;
  else if (len <= 5) f = 1;
  else if (len <= 9) f = 2;
  else if (len <= 13) f = 3;
  else f = 4;
  return lead + f;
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
