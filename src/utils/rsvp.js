/**
 * Выбор индекса "опорной буквы" в слове — классическая формула RSVP/Spritz:
 * глаз фиксируется чуть левее центра слова. Для слов разной длины:
 *   1 буква  → 0
 *   2-5 букв → 1
 *   6-9 букв → 2
 *   10-13    → 3
 *   14+      → 4
 *
 * Возвращает индекс символа (0-based) внутри слова.
 */
export function getFocusIndex(word) {
  const len = word.length;
  if (len <= 1) return 0;
  if (len <= 5) return 1;
  if (len <= 9) return 2;
  if (len <= 13) return 3;
  return 4;
}

/**
 * Длительность показа слова в миллисекундах с учётом контекста.
 * Базово: 60000 / wpm. Слово удлиняется, если:
 * - оно длинное (>8 символов)
 * - заканчивается на . ! ? — конец предложения
 * - следующее слово начинает новый абзац (пауза-дыхание)
 */
export function wordDuration({ word, wpm, nextIsParagraphStart }) {
  const base = 60000 / Math.max(60, wpm);
  let factor = 1;

  if (word.length > 8) factor += 0.25;
  if (word.length > 12) factor += 0.25;

  const lastChar = word.slice(-1);
  if (',;:'.includes(lastChar)) factor += 0.3;
  if ('.!?…'.includes(lastChar)) factor += 0.6;

  if (nextIsParagraphStart) factor += 0.8;

  return Math.round(base * factor);
}
