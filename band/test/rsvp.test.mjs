import test from 'node:test';
import assert from 'node:assert/strict';
import { focusIndex, wordPieces, displayWord, layoutWord, newBuffer, addChunk, trimBuffer, wordAt, bufferEnd } from '../src/common/rsvp.js';

test('опорная буква и исходная пунктуация', () => {
  assert.equal(focusIndex('«слово!»'), 2);
  assert.equal(displayWord('«кто-нибудь!»'), 'кто-нибудь');
  assert.equal(displayWord('—'), '');
  assert.equal(focusIndex('я'), 0);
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
