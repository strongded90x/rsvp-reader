/**
 * Логика RSVP для браслета — та же, что в приложении на телефоне
 * (src/utils/rsvp.js), но без зависимостей и в простом JS для движка Vela.
 */

// Буква или цифра (латиница, кириллица, греческий и т. д.). Токен без них — «знак».
var LETTER = /[0-9A-Za-z\u00AA\u00B5\u00BA\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u03FF\u0400-\u052F\u0531-\u0587\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0EFF\u10A0-\u10FF\u1E00-\u1FFF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/

// Опорная буква считается по самому слову: кавычки, скобки, тире и пробелы
// по краям (в том числе приклеенные знаки — «— Привет,») не учитываются.
export function focusIndex(word) {
  if (!word) return 0
  var lead = 0
  while (lead < word.length && !LETTER.test(word.charAt(lead))) lead++
  var end = word.length
  while (end > lead && !LETTER.test(word.charAt(end - 1))) end--
  var len = end - lead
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
var NARROW = /[ ijlrtfI1!.,:;'|гіїr()\[\]-]/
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

// Длина строки учитывает скругления капсулы и метрики жирного шрифта.
var LINE_WIDTH = 440
var MIN_SIZE = 18
var MAX_SIZE = 108

// --- Знаки препинания ------------------------------------------------------------
// Слово показываем целиком, вместе со своими знаками («Привет,», «(да)», «кто-то!»).
// Токен без букв и цифр (отдельное «—», «»», «...», «(») сам на экран не выходит:
// он приклеивается к соседнему слову своего абзаца и показывается только вместе с ним.

export function isMark(token) {
  return !!token && !LETTER.test(token)
}

// Чистое оформление («*», «* * *», «___»): к слову не приклеиваем и не показываем
var DECOR = /^[*_~•·#=|\\]+$/
var DASH = /^[\u2014\u2013\u2012\u2015\u2010\u2011-]+$/
// Тянутся к следующему слову
var OPENERS = '\u00AB\u201E\u201A([{\u00BF\u00A1\u2116'
// Прямые и «английские» кавычки: открывают или закрывают — смотрим по месту
var AMBIG = '"\'\u201C\u201D\u2018\u2019`'
// После конца фразы (или двоеточия) тире/кавычка начинают новую реплику
var PHRASE_END = /[.!?\u2026:]["'\u00BB\u201C\u201D\u2019)\]]*$/
// Без пробела к слову: закрывающие знаки после него, открывающие — перед ним
var TIGHT_AFTER = '.,!?;:\u2026\u00BB)]}"\'\u201C\u201D\u2018\u2019`%'
var TIGHT_BEFORE = '\u00AB\u201E\u201A([{\u00BF\u00A1"\'\u201C\u201D\u2018\u2019`'
// Длиннее серии знаков не разбираем (защита от «. . . . .» на страницу)
var MAX_RUN = 8

// 1 — к следующему слову, -1 — к предыдущему, 0 — всё равно (оформление)
function leaning(buf, j) {
  var t = wordAt(buf, j)
  if (DECOR.test(t)) return 0
  var c = t.charAt(0)
  if (OPENERS.indexOf(c) >= 0) return 1
  if (DASH.test(t) || AMBIG.indexOf(c) >= 0) {
    if (buf.breaks[j]) return 1
    var prev = wordAt(buf, j - 1)
    return !prev || PHRASE_END.test(prev) ? 1 : -1
  }
  return -1
}

function isWordAt(buf, j) {
  var t = wordAt(buf, j)
  return !!t && !isMark(t)
}

// Серия знаков вокруг j и владелец каждого: индекс слова или -1 (показать не с кем)
function markRun(buf, j) {
  var base = buf.base
  var end = bufferEnd(buf)
  var a = j
  var b = j
  while (a > base && j - a < MAX_RUN && isMark(wordAt(buf, a - 1))) a--
  while (b + 1 < end && b - j < MAX_RUN && isMark(wordAt(buf, b + 1))) b++
  var L = a - 1
  var R = b + 1
  // Абзац не пересекаем: назад — пока не встретится начало абзаца,
  // вперёд — только если следующее слово в том же абзаце
  var lastBack = a - 1
  if (isWordAt(buf, L)) while (lastBack < b && !buf.breaks[lastBack + 1]) lastBack++
  var firstFwd = b + 1
  if (isWordAt(buf, R) && !buf.breaks[R]) {
    firstFwd = b
    while (firstFwd > a && !buf.breaks[firstFwd]) firstFwd--
  }
  // Порядок сохраняем: сначала знаки к предыдущему слову, потом — к следующему
  var split = a
  while (split <= b && split <= lastBack && !(leaning(buf, split) === 1 && split >= firstFwd)) split++
  var owner = []
  for (var k = a; k <= b; k++) owner.push(k < split ? L : k >= firstFwd ? R : -1)
  return { a: a, b: b, owner: owner }
}

/**
 * Что показать на месте токена i: слово вместе с приклеенными знаками.
 * start…end — токены, которые показываются вместе (время на них одно),
 * owner — само слово (-1, если это знак, которому не к кому приклеиться: его пропускаем).
 */
export function wordGroup(buf, i) {
  var t = wordAt(buf, i)
  if (!t) return null
  var o = i
  if (isMark(t)) {
    var run = markRun(buf, i)
    o = run.owner[i - run.a]
    if (o < 0) return { start: i, end: i, owner: -1, text: '' }
  }
  var start = o
  var end = o
  if (isMark(wordAt(buf, o - 1))) {
    var left = markRun(buf, o - 1)
    while (start - 1 >= left.a && left.owner[start - 1 - left.a] === o) start--
  }
  if (isMark(wordAt(buf, o + 1))) {
    var right = markRun(buf, o + 1)
    while (end + 1 <= right.b && right.owner[end + 1 - right.a] === o) end++
  }
  var text = wordAt(buf, o)
  for (var p = o - 1; p >= start; p--) {
    var s = wordAt(buf, p)
    if (DECOR.test(s)) continue
    text = s + (TIGHT_BEFORE.indexOf(s.charAt(s.length - 1)) >= 0 ? '' : ' ') + text
  }
  for (var q = o + 1; q <= end; q++) {
    var u = wordAt(buf, q)
    if (DECOR.test(u)) continue
    text += (TIGHT_AFTER.indexOf(u.charAt(0)) >= 0 ? '' : ' ') + u
  }
  return { start: start, end: end, owner: o, text: text }
}

// lineWidth/maxSize/minSize — у каждого вида показа на браслете своя ширина строки
export function layoutWord(word, lineWidth, maxSize) {
  var lw = lineWidth || LINE_WIDTH
  var size = Math.min(maxSize || MAX_SIZE, Math.floor(lw / Math.max(1, textWidth(word, 1))))
  var f = focusIndex(word)
  return { before: word.slice(0, f), focus: word.charAt(f), after: word.slice(f + 1), size: size }
}

// На минимальном кегле очень длинный токен читается последовательными частями.
// Исходная позиция и буквы сохраняются, служебный дефис не добавляется.
export function wordPieces(word, lineWidth, minSize) {
  var lw = lineWidth || LINE_WIDTH
  var ms = minSize || MIN_SIZE
  if (textWidth(word, ms) <= lw) return [word]
  var parts = []
  var part = ''
  var width = 0
  for (var i = 0; i < word.length; i++) {
    var ch = word.charAt(i)
    if (/[\uD800-\uDBFF]/.test(ch) && i + 1 < word.length) ch += word.charAt(++i)
    var advance = textWidth(ch, ms)
    if (width + advance > lw && part) {
      parts.push(part)
      part = ''
      width = 0
    }
    part += ch
    width += advance
  }
  parts.push(part)
  return parts
}

// Кегль задаётся классом (f14…f96), а не динамическим inline-стилем: на железе Vela
// динамические style-привязки ненадёжны. Берём ближайший класс не больше нужного кегля.
var FONT_BUCKETS = [14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96]
export function fontClass(size) {
  var b = FONT_BUCKETS[0]
  for (var i = 0; i < FONT_BUCKETS.length; i++) if (FONT_BUCKETS[i] <= size) b = FONT_BUCKETS[i]
  return 'f' + b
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
