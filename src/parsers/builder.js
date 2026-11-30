/**
 * BookBuilder — общий «накопитель» текста для всех парсеров.
 * Парсер кормит его кусками текста, разрывами абзацев и заголовками глав,
 * а на выходе получаем единый формат книги:
 *   { words: string[], paragraphBreaks: number[], chapters: {title, index, level}[] }
 */

const MAX_WORD = 22; // длиннее — режем на части, иначе слово не влезает в экран
const CHUNK = 12;

export function splitLongWord(w) {
  if (w.length <= MAX_WORD || /^(https?:|www\.)/i.test(w)) return [w];
  // Сначала пробуем по дефисам/тире: «северо-западно-восточный»
  const parts = w.replace(/([-—–/])/g, '$1\u0000').split('\u0000').filter(Boolean);
  if (parts.length > 1 && parts.every((p) => p.length <= MAX_WORD)) return parts;
  const out = [];
  let rest = w;
  while (rest.length > MAX_WORD) {
    out.push(rest.slice(0, CHUNK) + '-');
    rest = rest.slice(CHUNK);
  }
  out.push(rest);
  return out;
}

const WS = /[\s\u00a0\u2000-\u200b\u2028\u2029\u202f\u205f\u3000]+/;

export class BookBuilder {
  constructor() {
    this.words = [];
    this.paragraphBreaks = [];
    this.chapters = [];
    this.buf = [];
  }

  text(s) {
    if (s) this.buf.push(s);
  }

  breakParagraph() {
    if (!this.buf.length) return;
    const raw = this.buf.join('');
    this.buf = [];
    const tokens = raw.replace(/\u00ad/g, '').split(WS);
    let first = true;
    for (const t of tokens) {
      if (!t) continue;
      if (first) {
        if (this.paragraphBreaks[this.paragraphBreaks.length - 1] !== this.words.length) {
          this.paragraphBreaks.push(this.words.length);
        }
        first = false;
      }
      for (const piece of splitLongWord(t)) this.words.push(piece);
    }
  }

  /** Индекс слова, которое будет добавлено следующим (с учётом ещё не сброшенного буфера). */
  position() {
    if (!this.buf.length) return this.words.length;
    const pending = this.buf.join('').split(WS).filter(Boolean).length;
    return this.words.length + pending;
  }

  /** Отметить начало главы на текущей позиции. */
  chapter(title, level = 1) {
    this.breakParagraph();
    const clean = (title || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const index = this.words.length;
    const last = this.chapters[this.chapters.length - 1];
    if (last && last.index === index) {
      // Две главы в одной точке («Часть 1» + «Глава 1») — склеиваем
      if (last.title !== clean) last.title = `${last.title}. ${clean}`.slice(0, 120);
      return;
    }
    this.chapters.push({ title: clean.slice(0, 120), index, level });
  }

  finish() {
    this.breakParagraph();
    // Главы за концом текста не нужны
    const chapters = this.chapters.filter((c) => c.index < this.words.length);
    return { words: this.words, paragraphBreaks: this.paragraphBreaks, chapters };
  }
}

/** Текст → книга. Абзацы — по пустым строкам; если пустых строк почти нет — по переводам строк. */
const CHAPTER_LINE =
  /^\s*((глава|часть|книга|раздел|пролог|эпилог|chapter|part|book|prologue|epilogue)(?![а-яёa-z])[^\n]{0,60}|[IVXLC]{1,6}\.?|\d{1,3}\.)\s*$/i;

export function buildFromPlainText(raw) {
  const text = raw.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const nonEmpty = lines.filter((l) => l.trim()).length;
  const blank = lines.length - nonEmpty;
  // Если пустых строк мало — значит каждый абзац записан одной строкой
  const linePerParagraph = blank < nonEmpty * 0.1;

  const b = new BookBuilder();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      b.breakParagraph();
      continue;
    }
    if (trimmed.length <= 64 && CHAPTER_LINE.test(trimmed)) {
      b.chapter(trimmed);
      b.text(trimmed);
      b.breakParagraph();
      continue;
    }
    b.text(trimmed + ' ');
    if (linePerParagraph) b.breakParagraph();
  }
  return b.finish();
}
