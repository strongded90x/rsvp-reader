import { charWidth, textWidth, wordGroup, bufferEnd } from './rsvp.js'

// Five 24px rows fit across the short side of the rotated display.
var ROW_WIDTH = 380
var FONT = 22
var GAP = 7

export function bookRows(buf) {
  var rows = []
  var row = []
  var used = 0
  var i = buf.base
  var last = bufferEnd(buf)
  while (i < last) {
    // Слово вместе с приклеенными знаками («читает —», «— Привет»); знак без слова пропускаем
    var g = wordGroup(buf, i)
    var index = Math.max(g.start, i)
    i = Math.max(g.end, index) + 1
    if (g.owner < 0) continue
    var text = g.text
    var width = textWidth(text, FONT)
    if (width > ROW_WIDTH) {
      var end = 0
      width = charWidth('…') * FONT
      while (end < text.length) {
        var units = /[\uD800-\uDBFF]/.test(text.charAt(end)) ? 2 : 1
        var next = textWidth(text.substr(end, units), FONT)
        if (width + next > ROW_WIDTH) break
        width += next
        end += units
      }
      text = text.slice(0, end) + '…'
    }
    if (row.length && (buf.breaks[index] || used + width > ROW_WIDTH)) {
      rows.push(row)
      row = []
      used = 0
    }
    row.push({ index: index, end: i - 1, text: text, center: used + width / 2 })
    used += width + GAP
  }
  if (row.length) rows.push(row)
  return rows
}

export function findWord(rows, index) {
  for (var r = 0; r < rows.length; r++) {
    for (var c = 0; c < rows[r].length; c++) {
      // Позиция внутри показа (на приклеенном знаке) — это то же слово
      if (rows[r][c].end >= index) return { row: r, col: c }
    }
  }
  var last = rows.length - 1
  return last < 0 ? null : { row: last, col: rows[last].length - 1 }
}

export function moveWord(rows, pos, horizontal, direction) {
  var r = pos.row
  var c = pos.col
  if (horizontal) {
    c += direction
    if (c >= rows[r].length) { r++; c = 0 }
    if (c < 0 && r > 0) { r--; c = rows[r].length - 1 }
    if (r >= rows.length || c < 0) return pos
  } else {
    var center = rows[r][c].center
    r += direction
    if (r < 0 || r >= rows.length) return pos
    c = 0
    while (c + 1 < rows[r].length &&
      Math.abs(rows[r][c + 1].center - center) < Math.abs(rows[r][c].center - center)) c++
  }
  return { row: r, col: c }
}
