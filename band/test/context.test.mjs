import test from 'node:test'
import assert from 'node:assert/strict'
import { bookRows, findWord, moveWord } from '../src/common/context.js'

test('выбор по словам и строкам сохраняет абсолютную позицию в буфере', () => {
  const rows = bookRows({
    base: 70, words: ['она', 'читает', '—', 'книгу', 'а', 'я', 'письмо'],
    breaks: { 74: true }
  })
  const at = pos => rows[pos.row][pos.col].index
  const first = findWord(rows, 70)
  assert.deepEqual(moveWord(rows, first, true, -1), first)
  // «—» (72) показывается вместе с «читает» (71) и выбирается вместе с ним
  assert.equal(at(findWord(rows, 72)), 71)
  assert.equal(rows[0][1].text, 'читает —')
  const nextLine = moveWord(rows, findWord(rows, 73), true, 1)
  assert.equal(at(nextLine), 74)
  assert.equal(at(moveWord(rows, nextLine, true, -1)), 73)
  assert.equal(at(moveWord(rows, findWord(rows, 73), false, 1)), 76)
  assert.equal(at(moveWord(rows, findWord(rows, 76), true, 1)), 76)
})

test('длинное слово сокращается в отрывке, но сохраняет индекс исходного слова', () => {
  const word = 'сверх'.repeat(18)
  const buf = { base: 420, words: ['начало', word, 'конец'], breaks: {} }
  const rows = bookRows(buf)
  const pos = findWord(rows, 421)
  assert.equal(rows[pos.row][pos.col].index, 421)
  assert.ok(rows[pos.row][pos.col].text.endsWith('…'))
  assert.equal(buf.words[1], word)
  assert.equal(findWord(bookRows({ base: 0, words: ['—'], breaks: {} }), 0), null)
})
