import test from 'node:test';
import assert from 'node:assert/strict';
import { getFocusIndex, isMark, wordGroup, phraseAt, phraseFocusIndex, phraseDuration } from '../../src/utils/rsvp.js';

// Книга из строки, как её отдаёт парсер телефона: '|' — начало абзаца
function book(text) {
  const words = [];
  const breaks = new Set();
  text.split('|').forEach((para) => {
    const t = para.trim().split(/ +/).filter(Boolean);
    if (t.length) breaks.add(words.length);
    words.push(...t);
  });
  return { words, breaks };
}

// Что увидит читатель на телефоне: показы по порядку, как их перебирает step()
function shows({ words, breaks }, size = 1) {
  const out = [];
  for (let i = 0; i < words.length;) {
    const p = phraseAt(words, breaks, i, size);
    if (p.text) out.push(p.text);
    assert.ok(p.end > i, 'показ всегда продвигается вперёд');
    i = p.end;
  }
  return out;
}

test('телефон: опорная буква не сдвигается приклеенными знаками', () => {
  assert.equal(getFocusIndex('«слово!»'), 2);
  assert.equal(getFocusIndex('Привет'), 2);
  assert.equal(getFocusIndex('— Привет,'), 4);
  assert.equal(getFocusIndex('Он —'), 1);
  assert.equal(getFocusIndex('7'), 0);
  // во фразе опорной точкой становится слово, а не тире
  const p = 'Он — сказал';
  assert.notEqual(p.charAt(phraseFocusIndex(p)), '—');
  assert.equal(phraseFocusIndex('— Привет, — сказал'), 2 + getFocusIndex('Привет,'));
});

test('телефон: знаки показываются только вместе со словом', () => {
  assert.deepEqual(shows(book('| — Привет, — сказал он. — Как дела? | — Хорошо.')),
    ['— Привет, —', 'сказал', 'он.', '— Как', 'дела?', '— Хорошо.']);
  assert.deepEqual(shows(book('Он сказал : « Да » , и ушёл ( совсем ) ...')),
    ['Он', 'сказал:', '«Да»,', 'и', 'ушёл', '(совсем)...']);
  assert.deepEqual(shows(book('Конец. | * * * | — | Начало')), ['Конец.', 'Начало']);
  assert.deepEqual(shows(book('Он ушёл — | Она осталась')), ['Он', 'ушёл —', 'Она', 'осталась']);
  for (const t of shows(book('— « ( . , ! ? ; : … » ) — слово — , . | — — —'))) assert.equal(isMark(t), false);
  // книга, которая кончается знаками без слова, всё равно доходит до конца
  assert.deepEqual(shows(book('Всё. | * * *')), ['Всё.']);
});

test('телефон: режим 2–3 слов собирает слова со знаками и не рвёт их', () => {
  const b = book('Глазам больше не нужно бегать по строкам — и именно поэтому получается быстрее.');
  const two = shows(b, 2);
  assert.ok(two.includes('строкам — и') || two.some((t) => t.endsWith('строкам —')), two.join(' | '));
  for (const t of shows(b, 3)) for (const w of t.split(' ')) assert.ok(!isMark(w) || w === '—', t);
  // тире не стоит отдельной фразой и не начинает фразу после слова, к которому прилипло
  assert.ok(two.every((t) => !/^—$/.test(t)));
  // фраза не переходит через конец предложения и абзац
  assert.deepEqual(shows(book('Да. Нет | Может быть'), 3), ['Да.', 'Нет', 'Может быть']);
});

test('телефон: позиция на знаке показывает его слово целиком', () => {
  const { words, breaks } = book('| — Привет, мир');
  // позиция могла прийти с браслета или из сохранённого прогресса прямо на слово после тире
  const p = phraseAt(words, breaks, 1, 1);
  assert.deepEqual([p.start, p.end, p.text], [0, 2, '— Привет,']);
  assert.deepEqual(wordGroup(words, breaks, 0), { start: 0, end: 1, owner: 1, text: '— Привет,' });
  // отдельное «—» больше не получает полного времени показа
  const solo = phraseDuration({ words: ['Привет,'], wpm: 300, nextIsParagraphStart: false });
  const glued = phraseDuration({ words: ['— Привет,'], wpm: 300, nextIsParagraphStart: false });
  assert.ok(glued < solo * 1.5);
});
