import test from 'node:test';
import assert from 'node:assert/strict';
import { focusIndex, wordPieces, wordGroup, isMark, layoutWord, fontClass, newBuffer, addChunk, trimBuffer, wordAt, bufferEnd } from '../src/common/rsvp.js';

// Книга из строки: '|' — начало абзаца
function book(text, base = 0) {
  const words = [];
  const breaks = {};
  text.split('|').forEach((para) => {
    const t = para.trim().split(/ +/).filter(Boolean);
    if (t.length) breaks[base + words.length] = true;
    words.push(...t);
  });
  return { base, words, breaks };
}

// Что увидит читатель: показы по порядку, как их перебирает браслет
function shows(buf) {
  const out = [];
  for (let i = buf.base; i < buf.base + buf.words.length;) {
    const g = wordGroup(buf, i);
    if (g.text) out.push(g.text);
    i = g.end + 1;
  }
  return out;
}

test('опорная буква и исходная пунктуация', () => {
  assert.equal(focusIndex('«слово!»'), 2);
  assert.equal(focusIndex('я'), 0);
  // приклеенные знаки и пробел не сдвигают опорную букву
  assert.equal(focusIndex('— Он'), 3);
  assert.equal(focusIndex('Он —'), 1);
  assert.equal(focusIndex('— Привет,'), 4);
  assert.equal(isMark('—'), true);
  assert.equal(isMark('»,'), true);
  assert.equal(isMark('кто-нибудь!'), false);
  assert.equal(isMark('1984'), false);
});

test('знаки показываются вместе со словом, но никогда отдельно', () => {
  // свои знаки слова на месте
  // после конца фразы тире открывает следующую часть
  assert.deepEqual(shows(book('«Кто-нибудь!» — крикнул он. (Тихо.)')),
    ['«Кто-нибудь!»', '— крикнул', 'он.', '(Тихо.)']);
  // тире в начале реплики — к следующему слову, посреди фразы — к предыдущему
  assert.deepEqual(shows(book('| — Привет, — сказал он. — Как дела? | — Хорошо.')),
    ['— Привет, —', 'сказал', 'он.', '— Как', 'дела?', '— Хорошо.']);
  // оторванные пробелом кавычки, скобки и точки прилипают к своему слову
  assert.deepEqual(shows(book('Он сказал : « Да » , и ушёл ( совсем ) ...')),
    ['Он', 'сказал:', '«Да»,', 'и', 'ушёл', '(совсем)...']);
  // после двоеточия тире открывает прямую речь
  assert.deepEqual(shows(book('Он сказал: — Иди.')), ['Он', 'сказал:', '— Иди.']);
  // оформление «* * *» не показывается вовсе, знак без слов в абзаце — тоже
  assert.deepEqual(shows(book('Конец. | * * * | — | Начало')), ['Конец.', 'Начало']);
  // ни один показ не состоит из одних знаков
  for (const t of shows(book('— « ( . , ! ? ; : … » ) — слово — , . | — — —'))) assert.equal(isMark(t), false);
});

test('знак не уходит в соседний абзац', () => {
  // тире в конце абзаца остаётся со своим словом, а не с первым словом следующего
  assert.deepEqual(shows(book('Он ушёл — | Она осталась')), ['Он', 'ушёл —', 'Она', 'осталась']);
  const buf = book('Он ушёл — | Она осталась', 40);
  const g = wordGroup(buf, 42);
  assert.deepEqual([g.start, g.end, g.owner], [41, 42, 41]);
});

test('позиция на знаке показывает его слово, абсолютные номера сохраняются', () => {
  const buf = book('она читает — книгу', 70);
  for (const i of [71, 72]) {
    const g = wordGroup(buf, i);
    assert.deepEqual([g.start, g.end, g.owner, g.text], [71, 72, 71, 'читает —']);
  }
  assert.equal(wordGroup(buf, 74), null);
  // начало буфера после обрезки: знак, чьё слово уже выброшено, тянется вперёд
  const cut = book('— книгу', 100);
  cut.breaks = {};
  assert.equal(wordGroup(cut, 100).text, '— книгу');
});

test('масштабирование вдоль капсулы и части длинного слова', () => {
  const word = 'достопримечательность';
  assert.deepEqual(wordPieces(word), [word]);
  assert.ok(layoutWord(word).size < layoutWord('он').size);
  const long = 'электрификация'.repeat(30);
  const pieces = wordPieces(long);
  assert.ok(pieces.length > 1);
  assert.equal(pieces.join(''), long);
  assert.ok(pieces.every(part => layoutWord(part).size >= 18));
});

test('виды показа: своя ширина строки и кегль классом', () => {
  assert.equal(fontClass(96), 'f96');
  assert.equal(fontClass(200), 'f96');
  assert.equal(fontClass(50), 'f48');
  assert.equal(fontClass(5), 'f14');
  const word = 'достопримечательность';
  // узкий прямой вид (180 px) — кегль меньше, чем вдоль экрана (440 px)
  assert.ok(layoutWord(word, 180, 60).size < layoutWord(word, 440, 96).size);
  assert.ok(layoutWord('он', 440, 96).size <= 96);
  // в узкой строке длинное слово режется на части, все буквы на месте
  const pieces = wordPieces(word, 180, 14);
  assert.equal(pieces.join(''), word);
  assert.ok(pieces.every(part => layoutWord(part, 180, 60).size >= 14));
});

test('стык, перекрытие, повтор и разрыв буфера', () => {
  const buf = newBuffer({ id: 'a', from: 10 });
  const append = (from, words, last = false) => addChunk(buf, { id: 'a', from, words, last });
  assert.ok(append(10, 'а б'));
  assert.ok(append(12, 'в г'));
  assert.ok(append(11, 'б в'));
  assert.equal(append(15, 'е'), false);
  assert.ok(append(13, 'г д', true));
  assert.equal(buf.complete, true);
  assert.deepEqual(buf.words, ['а', 'б', 'в', 'г', 'д']);
  assert.equal(bufferEnd(buf), 15);
});

test('обрезка сохраняет абсолютные позиции и абзацы', () => {
  const buf = newBuffer({ id: 'a', from: 100 });
  addChunk(buf, { id: 'a', from: 100, words: Array.from({length: 450}, (_, i) => 'w' + i).join(' '), breaks: [110, 410] });
  trimBuffer(buf, 450, 60);
  assert.equal(buf.base, 390);
  assert.equal(wordAt(buf, 450), 'w350');
  assert.equal(bufferEnd(buf), 550);
  assert.deepEqual(buf.breaks, {410: true});
});
