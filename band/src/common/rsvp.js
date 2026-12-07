/**
 * Логика RSVP для браслета — та же, что в приложении на телефоне
 * (src/utils/rsvp.js), но без зависимостей и в простом JS для движка Vela.
 */

var EDGE = /^[«»„“”"'‘’‚(\[{¿¡*_—–-]+/
var TAIL = /[«»„“”"'‘’)\]}.,!?;:…*_—–-]+$/

export function focusIndex(word) {
  if (!word) return 0
  var m = word.match(EDGE)
  var lead = m ? m[0].length : 0
  var core = word.slice(lead).replace(TAIL, '')
  var len = core.length
  if (len === 0) return Math.floor((word.length - 1) / 2)
  var f = len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : len <= 13 ? 3 : 4
  return lead + f
}

export function wordDuration(word, wpm, paragraphEnd) {
  var base = 60000 / Math.max(60, wpm)
  var factor = 1
  var len = word.length
  if (len > 8) factor += 0.2
  if (len > 12) factor += 0.25
  if (len > 16) factor += 0.25
  if (/\d/.test(word)) factor += 0.3
  var last = word.replace(/[»"”’)\]]+$/, '').slice(-1)
  if (',;:—–'.indexOf(last) >= 0 && last) factor += 0.35
  if ('.!?…'.indexOf(last) >= 0 && last) factor += 0.7
  if (paragraphEnd) factor += 0.9
  return Math.round(base * factor)
}

// Ширина буквы в долях кегля — для подгонки слова под узкий экран браслета
var NARROW = /[ijlrtfI1!.,:;'|гіїr()\[\]-]/
var WIDE = /[mwMWшщжмюыфШЩЖМЮЫФДЦ@%]/
// Оценка для жирного шрифта — с запасом, лучше чуть мельче, чем обрезано
export function charWidth(ch) {
  if (ch === '—' || ch === '…') return 1.05
  if (NARROW.test(ch)) return 0.46
  if (WIDE.test(ch)) return 0.9
  return /[A-ZА-ЯЁ0-9]/.test(ch) ? 0.74 : 0.64
}

export function textWidth(s, size) {
  var w = 0
  for (var i = 0; i < s.length; i++) w += charWidth(s[i])
  return w * size
}

/**
 * Раскладка слова: опорная буква стоит в точке pivot, части слева и справа.
 * Если слово не влезает — уменьшаем кегль.
 */
export function layoutWord(word, screenW, pivot, maxSize, minSize) {
  var f = focusIndex(word)
  var before = word.slice(0, f)
  var focus = word.charAt(f) || ' '
  var after = word.slice(f + 1)
  var size = maxSize
  var pad = 10
  var fits = false
  for (; size >= minSize; size -= 2) {
    var fw = charWidth(focus) * size
    var lw = textWidth(before, size)
    var rw = textWidth(after, size)
    if (pivot - fw / 2 - lw >= pad && pivot + fw / 2 + rw <= screenW - pad) {
      fits = true
      break
    }
  }
  if (size < minSize) size = minSize
  var focusW = Math.ceil(charWidth(focus) * size) + 2
  return {
    before: before,
    focus: focus,
    after: after,
    size: size,
    leftW: Math.max(0, Math.round(pivot - focusW / 2)),
    focusW: focusW,
    fits: fits
  }
}

/**
 * Слово, которое не влезает даже мелким кеглем, показываем по частям:
 * «достопри-», «мечатель-», «ность». Номер слова при этом не меняется.
 */
export function wordPieces(word, screenW, pivot, minSize) {
  if (layoutWord(word, screenW, pivot, minSize, minSize).fits) return [word]
  for (var parts = 2; parts <= 6; parts++) {
    var n = Math.ceil(word.length / parts)
    var pieces = []
    for (var i = 0; i < word.length; i += n) {
      var piece = word.slice(i, i + n)
      pieces.push(i + n < word.length ? piece + '-' : piece)
    }
    var ok = true
    for (var k = 0; k < pieces.length; k++) {
      if (!layoutWord(pieces[k], screenW, pivot, minSize, minSize).fits) ok = false
    }
    if (ok) return pieces
  }
  return [word]
}

/**
 * Буфер слов: книга приходит с телефона кусками, храним «окно» вокруг позиции.
 * words[k] — слово с абсолютным номером base + k.
 */
export function newBuffer(book) {
  return {
    id: book.id,
    title: book.title || '',
    total: book.total || 0,
    base: book.from || 0,
    words: [],
    breaks: {}, // абсолютный номер слова → true, если с него начинается абзац
    complete: false
  }
}

export function addChunk(buf, chunk) {
  if (!buf || chunk.id !== buf.id) return false
  var words = chunk.words ? String(chunk.words).split(' ') : []
  var from = chunk.from
  var end = buf.base + buf.words.length
  if (buf.words.length === 0) {
    buf.base = from
    end = from
  }
  // Принимаем только продолжение (или повтор, который перекрывает хвост)
  if (from > end || from + words.length <= end) {
    if (from + words.length <= end) return true
    return false
  }
  var skip = end - from
  for (var i = skip; i < words.length; i++) buf.words.push(words[i])
  var br = chunk.breaks || []
  for (var j = 0; j < br.length; j++) buf.breaks[br[j]] = true
  if (chunk.last) buf.complete = true
  return true
}

/** Выбрасываем то, что давно прочитано, — памяти на браслете мало. */
export function trimBuffer(buf, idx, keepBehind) {
  var drop = idx - keepBehind - buf.base
  if (drop <= 200) return
  buf.words.splice(0, drop)
  var newBase = buf.base + drop
  var nb = {}
  for (var k in buf.breaks) {
    if (+k >= newBase) nb[k] = true
  }
  buf.breaks = nb
  buf.base = newBase
}

export function wordAt(buf, idx) {
  if (!buf) return ''
  var k = idx - buf.base
  return k >= 0 && k < buf.words.length ? buf.words[k] : ''
}

export function bufferEnd(buf) {
  return buf ? buf.base + buf.words.length : 0
}
