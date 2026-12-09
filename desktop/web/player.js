// Движок показа слов. Время считается от общей «метрономной» линии (performance.now),
// поэтому задержки таймера не накапливаются и темп ровный на всей книге.
import { phraseAt, phraseDuration } from '../../src/utils/rsvp.js';

const RAMP_WORDS = 6;

export class Player {
  constructor({ content, onShow, onState, onFinish, getWpm, getChunk, getRamp }) {
    this.c = content;
    this.onShow = onShow;
    this.onState = onState;
    this.onFinish = onFinish;
    this.getWpm = getWpm;
    this.getChunk = getChunk;
    this.getRamp = getRamp;
    this.idx = 0;
    this.end = 1;
    this.playing = false;
    this.timer = null;
    this.ramp = RAMP_WORDS;
    this.nextAt = 0;
    // статистика: слова и чистое время чтения
    this.readWords = 0;
    this.activeMs = 0;
    this.activeSince = 0;
  }

  get total() {
    return this.c.words.length;
  }

  /** Показ с токена i: слова вместе с приклеенными знаками препинания (общая логика с телефоном). */
  phraseAt(i) {
    return phraseAt(this.c.words, this.c.breaks, i, this.getChunk());
  }

  /** Начало предыдущего показа (одно слово назад, знаки не считаются). */
  prevStart(i = this.idx) {
    const cur = this.phraseAt(i).start;
    for (let j = Math.min(i, cur) - 1; j >= 0; j--) {
      const s = phraseAt(this.c.words, this.c.breaks, j, 1).start;
      if (s < cur && phraseAt(this.c.words, this.c.breaks, j, 1).parts.length) return s;
    }
    return 0;
  }

  show(i = this.idx) {
    this.idx = Math.max(0, Math.min(this.total - 1, i));
    const p = this.phraseAt(this.idx);
    this.end = p.end;
    this.onShow(p);
  }

  play() {
    if (this.playing) return;
    if (this.idx >= this.total - 1) this.show(0);
    this.playing = true;
    this.ramp = this.getRamp() ? 0 : RAMP_WORDS;
    this.activeSince = performance.now();
    this.nextAt = performance.now();
    this.onState(true);
    this.schedule();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    clearTimeout(this.timer);
    this.timer = null;
    this.activeMs += performance.now() - this.activeSince;
    this.activeSince = 0;
    this.onState(false);
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  schedule() {
    const p = this.phraseAt(this.idx);
    let ms = phraseDuration({
      words: p.parts.length ? p.parts : [''],
      wpm: this.getWpm(),
      nextIsParagraphStart: this.c.breaks.has(p.end),
    });
    if (this.ramp < RAMP_WORDS) {
      ms *= 1 + (RAMP_WORDS - this.ramp) * 0.12;
      this.ramp++;
    }
    this.nextAt += ms;
    const delay = Math.max(0, this.nextAt - performance.now());
    this.timer = setTimeout(() => this.advance(p.end), delay);
  }

  advance(next) {
    if (!this.playing) return;
    this.readWords += next - this.idx;
    if (next >= this.total) {
      this.pause();
      this.onFinish();
      return;
    }
    // если окно было свёрнуто и таймер «проспал» — не догоняем рывком
    if (performance.now() - this.nextAt > 400) this.nextAt = performance.now();
    this.show(next);
    this.schedule();
  }

  /** Переход к слову; если читаем — продолжаем с него с лёгким разгоном. */
  seek(i) {
    const was = this.playing;
    clearTimeout(this.timer);
    this.show(i);
    if (was) {
      this.ramp = this.getRamp() ? Math.floor(RAMP_WORDS / 2) : RAMP_WORDS;
      this.nextAt = performance.now();
      this.schedule();
    }
  }

  /** Сколько прочитано с прошлого вызова (для статистики). */
  takeStats() {
    let ms = this.activeMs;
    if (this.playing) {
      const now = performance.now();
      ms += now - this.activeSince;
      this.activeSince = now;
    }
    const out = { words: this.readWords, ms };
    this.readWords = 0;
    this.activeMs = 0;
    return out;
  }

  destroy() {
    this.pause();
  }
}
