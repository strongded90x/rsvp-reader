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

/**
 * Режим «по несколько слов»: где кончается фраза, начатая со слова i.
 * Не перескакиваем через абзац и конец предложения, не собираем слишком длинные фразы.
 */
const MAX_PHRASE_CHARS = 18;

export function chunkEnd(words, breaks, i, size) {
  let end = i + 1;
  if (size <= 1) return end;
  let chars = words[i].length;
  while (end < i + size && end < words.length) {
    const prev = words[end - 1];
    if (breaks.has(end) || /[.!?…:;]["»”)]*$/.test(prev)) break;
    const next = words[end];
    if (chars + 1 + next.length > MAX_PHRASE_CHARS) break;
    chars += 1 + next.length;
    end++;
  }
  return end;
}

/**
 * Опорная буква для фразы: берём слово, на которое приходится ~треть фразы,
 * и ставим опору по обычному правилу внутри него.
 */
export function phraseFocusIndex(phrase) {
  if (phrase.indexOf(' ') < 0) return getFocusIndex(phrase);
  const target = phrase.length * 0.35;
  let start = 0;
  for (const w of phrase.split(' ')) {
    const end = start + w.length;
    if (target <= end || end >= phrase.length) return start + getFocusIndex(w);
    start = end + 1;
  }
  return getFocusIndex(phrase);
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
