import React, { useEffect, useRef, useState, useCallback, useMemo, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  AppState,
  ScrollView,
  Modal,
  FlatList,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';

// Keep-awake с мягким откатом (в вебе может не быть)
let activateKeepAwakeAsync = null;
let deactivateKeepAwake = null;
try {
  // eslint-disable-next-line global-require
  const KeepAwake = require('expo-keep-awake');
  activateKeepAwakeAsync = KeepAwake.activateKeepAwakeAsync;
  deactivateKeepAwake = KeepAwake.deactivateKeepAwake;
} catch {}

import { useThemeMode } from '../theme/ThemeContext';
import { loadBookContent, getProgress, setProgress, updateBook } from '../storage/library';
import {
  addStats,
  setLastBookId,
  estimateRemainingMs,
  formatDuration,
  formatNumber,
  getStats,
  dayKey,
} from '../storage/stats';
import { getFocusIndex, lastLE, phraseAt, phraseFocusIndex, phraseDuration } from '../utils/rsvp';
import bandAPI from '../band/native';
import { createBandReader } from '../band/bridge';
import { useSwipe } from '../utils/useSwipe';
import { hapticTap, hapticBump, hapticSuccess } from '../utils/haptics';

const KEEP_AWAKE_TAG = 'rsvp-reader-reading';
const RAMP_WORDS = 6; // сколько слов разгоняемся после старта
const PIVOT = 0.4; // где по ширине стоит опорная буква (доля от ширины)
const CHAR_W = 0.6; // средняя ширина символа в долях кегля — для подгонки длинных слов
const NBSP = String.fromCharCode(160);

// Примерная ширина буквы в долях кегля — чтобы опорная буква не стояла в «окошке» с щелями
const NARROW = /[ijlrtfI1!.,:;'|гіїrfjlt()\[\]-]/;
const WIDE = /[mwMWшщжмюыфШЩЖМЮЫФДЦ@%]/;
function charWidth(ch) {
  if (NARROW.test(ch)) return 0.42;
  if (WIDE.test(ch)) return 0.82;
  return /[A-ZА-ЯЁ0-9]/.test(ch) ? 0.68 : 0.58;
}

export default function ReaderScreen({ route, navigation }) {
  const { book, band: openOnBand } = route.params;
  const { colors, settings, setWpm, fontFamily, setSetting } = useThemeMode();
  const { wpm, fontSize, showFocusLetter, countdown: useCountdown, rampUp } = settings;
  // Текст вокруг слова: 'off' — скрыт, 'pause' — только на паузе, 'always' — и во время чтения
  const contextMode = settings.contextMode || (settings.showContext === false ? 'off' : 'pause');
  const chunkSize = settings.chunkSize || 1;
  const trainer = !!settings.trainer;
  const dailyGoal = settings.dailyGoal || 0;
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [content, setContent] = useState(null); // { words, breaks:Set, breaksArr, chapters }
  const [idx, setIdx] = useState(0);
  const [mode, setMode] = useState('idle'); // 'idle' | 'countdown' | 'playing'
  const [count, setCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);

  const bandRef = useRef(null);
  const bandAutoRef = useRef(false); // открыли кнопкой ⌚ — запуск на браслете уже сделан
  const [bandActive, setBandActive] = useState(false);
  const contentRef = useRef(null);
  const idxRef = useRef(0);
  const modeRef = useRef('idle');
  const timerRef = useRef(null);
  const countdownRef = useRef(null);
  const wpmRef = useRef(wpm);
  const rampRef = useRef(RAMP_WORDS);
  const rampUpRef = useRef(rampUp);
  const chunkRef = useRef(chunkSize);
  // Цель на день: сколько слов было прочитано сегодня до открытия книги
  const todayBaseRef = useRef(null);
  const sessionWordsRef = useRef(0);
  const goalShownRef = useRef(false);
  const [toast, setToast] = useState(null);
  const wasFinishedRef = useRef(false);

  // Статистика: считаем только время, когда слова реально шли
  const activeSinceRef = useRef(0);
  const pendingMsRef = useRef(0);
  const pendingWordsRef = useRef(0);
  const sessionCountedRef = useRef(false);
  const lastSavedIdxRef = useRef(-1);

  wpmRef.current = wpm;
  rampUpRef.current = rampUp;
  chunkRef.current = chunkSize;

  const showToast = useCallback((text) => setToast({ text, key: Date.now() }), []);

  useEffect(() => {
    getStats().then((st) => {
      todayBaseRef.current = st.daily?.[dayKey()]?.words || 0;
      if (dailyGoal && todayBaseRef.current >= dailyGoal) goalShownRef.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Кнопка оглавления в шапке ---
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={() => {
            hapticTap();
            pause();
            setTocOpen(true);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={{ paddingHorizontal: 6 }}
          accessibilityLabel="Оглавление и навигация"
        >
          <Text style={{ color: colors.text, fontSize: 22 }}>☰</Text>
        </TouchableOpacity>
      ),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, colors]);

  useEffect(() => {
    setLastBookId(book.id);
    updateBook(book.id, { lastOpenedAt: Date.now() });
  }, [book.id]);

  // --- Загрузка книги ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const parsed = await loadBookContent(book);
        if (cancelled) return;
        const words = parsed.words;
        if (!words.length) throw new Error('В книге не найден текст');
        const breaksArr = (parsed.paragraphBreaks || []).slice().sort((a, b) => a - b);
        const data = {
          words,
          breaks: new Set(breaksArr),
          breaksArr,
          chapters: parsed.chapters || [],
        };
        contentRef.current = data;

        const progress = await getProgress(book.id);
        let start = progress.wordIndex || 0;
        // Книгу разобрали заново и слов стало другое число — переносим позицию пропорционально
        const oldTotal = progress.total || book.wordCount;
        if (start > 0 && oldTotal && oldTotal !== words.length) {
          start = Math.round((start / oldTotal) * words.length);
        }
        start = Math.max(0, Math.min(start, words.length - 1));
        wasFinishedRef.current = !!progress.finished;
        if (book.wordCount !== words.length || book.chapterCount !== data.chapters.length) {
          updateBook(book.id, { wordCount: words.length, chapterCount: data.chapters.length });
        }

        idxRef.current = start;
        setIdx(start);
        setContent(data);
      } catch (e) {
        if (!cancelled) setError(e?.message || String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [book]);

  // --- Сохранение прогресса и статистики ---
  const saveProgress = useCallback(
    (extra) => {
      const data = contentRef.current;
      if (!data) return;
      if (!extra && lastSavedIdxRef.current === idxRef.current) return;
      lastSavedIdxRef.current = idxRef.current;
      setProgress(book.id, idxRef.current, { total: data.words.length, ...(extra || {}) });
    },
    [book.id]
  );

  const flushActive = () => {
    if (activeSinceRef.current) {
      pendingMsRef.current += Date.now() - activeSinceRef.current;
      activeSinceRef.current = ['playing', 'band'].includes(modeRef.current) ? Date.now() : 0;
    }
  };

  const flushStats = useCallback((extra = {}) => {
    flushActive();
    const words = pendingWordsRef.current;
    const ms = pendingMsRef.current;
    if (!words && !ms && !extra.booksFinished) return;
    const sessions = !sessionCountedRef.current && words > 0 ? 1 : 0;
    if (sessions) sessionCountedRef.current = true;
    pendingWordsRef.current = 0;
    pendingMsRef.current = 0;
    addStats({ words, ms, sessions, ...extra });
  }, []);

  useEffect(() => {
    const id = setInterval(() => saveProgress(), 3000);
    return () => {
      clearInterval(id);
      saveProgress();
      flushStats();
    };
  }, [saveProgress, flushStats]);

  // --- Движок воспроизведения ---
  const clearTimers = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (countdownRef.current) clearTimeout(countdownRef.current);
    timerRef.current = null;
    countdownRef.current = null;
  };

  const setModeBoth = (m) => {
    modeRef.current = m;
    setMode(m);
  };

  const pause = useCallback(() => {
    bandRef.current?.pause();
    const wasPlaying = modeRef.current === 'playing';
    clearTimers();
    if (wasPlaying) flushActive();
    activeSinceRef.current = 0;
    setModeBoth('idle');
    setCount(0);
    if (wasPlaying) saveProgress();
  }, [saveProgress]);

  const finish = useCallback(() => {
    pause();
    setFinished(true);
    hapticSuccess();
    const firstTime = !wasFinishedRef.current;
    wasFinishedRef.current = true;
    saveProgress({ finished: true });
    flushStats(firstTime ? { booksFinished: 1 } : {});
  }, [pause, saveProgress, flushStats]);

  const checkGoal = () => {
    if (!dailyGoal || goalShownRef.current || todayBaseRef.current == null) return;
    if (todayBaseRef.current + sessionWordsRef.current >= dailyGoal) {
      goalShownRef.current = true;
      hapticSuccess();
      showToast(`🎯 Цель на сегодня выполнена: ${formatNumber(dailyGoal)} слов!`);
    }
  };

  const step = useCallback(() => {
    const data = contentRef.current;
    if (!data || modeRef.current !== 'playing') return;
    const i = idxRef.current;
    // Слова показываются вместе с приклеенными знаками; знак без слова — пропускается без паузы
    const { end, parts } = phraseAt(data.words, data.breaks, i, chunkRef.current);
    let ms = parts.length
      ? phraseDuration({ words: parts, wpm: wpmRef.current, nextIsParagraphStart: data.breaks.has(end) })
      : 0;
    if (parts.length && rampRef.current < RAMP_WORDS) {
      ms *= 1 + (RAMP_WORDS - rampRef.current) * 0.12;
      rampRef.current++;
    }
    timerRef.current = setTimeout(() => {
      if (modeRef.current !== 'playing') return;
      pendingWordsRef.current += end - i;
      sessionWordsRef.current += end - i;
      checkGoal();
      if (end >= data.words.length) {
        finish();
        return;
      }
      idxRef.current = end;
      setIdx(end);
      step();
    }, ms);
  }, [finish]);

  useEffect(() => {
    if (!content || !settings.bandEnabled || !bandAPI) return;
    const reader = createBandReader(bandAPI, book, content,
      () => ({ idx: idxRef.current, wpm: wpmRef.current }),
      (next, running, end) => {
        const delta = next - idxRef.current;
        if (modeRef.current === 'band' && delta > 0) {
          pendingWordsRef.current += delta;
          sessionWordsRef.current += delta;
        }
        clearTimers();
        idxRef.current = next;
        setIdx(next);
        if (!running) flushActive();
        activeSinceRef.current = running ? (activeSinceRef.current || Date.now()) : 0;
        setBandActive(true);
        setModeBoth(running ? 'band' : 'idle');
        setFinished(end);
        if (end) {
          saveProgress({ finished: true });
          flushStats(wasFinishedRef.current ? {} : { booksFinished: 1 });
          wasFinishedRef.current = true;
          hapticSuccess();
        } else saveProgress();
      }, value => setSetting('wpm', value), message => {
        setBandActive(false);
        flushActive();
        activeSinceRef.current = 0;
        setModeBoth('idle');
        showToast(message);
      });
    bandRef.current = reader;
    return () => {
      reader.close();
      bandRef.current = null;
    };
  }, [book, content, settings.bandEnabled, saveProgress, flushStats, showToast, setSetting]);

  useEffect(() => { bandRef.current?.speed(wpm); }, [wpm]);

  const beginPlayback = useCallback(() => {
    if (bandRef.current) {
      setCount(0);
      setModeBoth('connecting');
      bandRef.current.start();
      return;
    }
    setModeBoth('playing');
    setCount(0);
    activeSinceRef.current = Date.now();
    rampRef.current = rampUpRef.current ? 0 : RAMP_WORDS;
    step();
  }, [step]);

  const start = useCallback(() => {
    const data = contentRef.current;
    if (!data) return;
    if (finished || idxRef.current >= data.words.length - 1) {
      // Дочитали — начинаем заново
      idxRef.current = 0;
      setIdx(0);
      bandRef.current?.seek(0, false);
      setFinished(false);
    }
    clearTimers();
    if (!useCountdown) {
      hapticBump();
      beginPlayback();
      return;
    }
    hapticBump();
    setModeBoth('countdown');
    let n = 3;
    setCount(n);
    const tick = () => {
      n -= 1;
      if (n > 0) {
        hapticTap();
        setCount(n);
        countdownRef.current = setTimeout(tick, 550);
      } else {
        hapticBump();
        beginPlayback();
      }
    };
    countdownRef.current = setTimeout(tick, 550);
  }, [beginPlayback, finished, useCountdown]);

  const togglePlay = useCallback(() => {
    if (modeRef.current === 'idle') start();
    else {
      hapticTap();
      pause();
    }
  }, [start, pause]);

  useEffect(() => () => clearTimers(), []);

  // Открыли из библиотеки кнопкой ⌚: как только текст загружен и мост к браслету создан
  // (эффект выше в этом же коммите), сразу продолжаем книгу на браслете
  useEffect(() => {
    if (!openOnBand || bandAutoRef.current || !content || !bandRef.current) return;
    bandAutoRef.current = true;
    start();
  }, [openOnBand, content, start]);

  // --- Тренировка: каждую минуту чтения +10 слов/мин ---
  useEffect(() => {
    if (!trainer || mode !== 'playing') return undefined;
    const id = setInterval(() => {
      const next = Math.min(1000, wpmRef.current + 10);
      if (next === wpmRef.current) return;
      setWpm(next);
      showToast(`Скорость ↑ ${next} слов/мин`);
    }, 60000);
    return () => clearInterval(id);
  }, [trainer, mode, setWpm, showToast]);

  // --- Keep awake во время чтения ---
  const awakeRef = useRef(false);
  const setAwake = (on) => {
    if (on === awakeRef.current) return;
    awakeRef.current = on;
    try {
      const r = on ? activateKeepAwakeAsync?.(KEEP_AWAKE_TAG) : deactivateKeepAwake?.(KEEP_AWAKE_TAG);
      r?.catch?.(() => {});
    } catch {}
  };
  useEffect(() => {
    setAwake(mode === 'playing' || mode === 'countdown');
  }, [mode]);
  useEffect(() => () => setAwake(false), []);

  // --- Пауза и сохранение при сворачивании ---
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        if (!bandRef.current || modeRef.current === 'countdown') pause();
        saveProgress();
        flushStats();
      }
    });
    return () => sub.remove();
  }, [pause, saveProgress, flushStats]);

  // --- Навигация по тексту ---
  const jumpTo = useCallback(
    (target, { keepPlaying = false } = {}) => {
      const data = contentRef.current;
      if (!data) return;
      const wasPlaying = modeRef.current === 'playing';
      const bandPlaying = modeRef.current === 'band';
      if (!keepPlaying || !(wasPlaying || bandPlaying)) pause();
      const next = Math.max(0, Math.min(data.words.length - 1, Math.round(target)));
      idxRef.current = next;
      setIdx(next);
      setFinished(false);
      bandRef.current?.seek(next, keepPlaying && bandPlaying);
      if (keepPlaying && wasPlaying) {
        clearTimers();
        rampRef.current = rampUpRef.current ? Math.floor(RAMP_WORDS / 2) : RAMP_WORDS;
        step();
      }
    },
    [pause, step]
  );

  const jump = useCallback(
    (delta) => {
      hapticTap();
      jumpTo(idxRef.current + delta);
    },
    [jumpTo]
  );

  const jumpParagraph = useCallback(
    (direction) => {
      const data = contentRef.current;
      if (!data) return;
      const arr = data.breaksArr;
      const cur = idxRef.current;
      const k = lastLE(arr, cur);
      let target;
      if (direction > 0) target = k + 1 < arr.length ? arr[k + 1] : data.words.length - 1;
      else {
        // Если мы в самом начале абзаца (или в первых словах) — к предыдущему абзацу
        const pStart = k >= 0 ? arr[k] : 0;
        target = cur - pStart <= 2 && k > 0 ? arr[k - 1] : pStart;
      }
      hapticBump();
      jumpTo(target);
    },
    [jumpTo]
  );

  const swipeHandlers = useSwipe({
    onSwipeLeft: () => jump(+10),
    onSwipeRight: () => jump(-10),
    onSwipeUp: () => jumpParagraph(+1),
    onSwipeDown: () => jumpParagraph(-1),
    onTap: () => togglePlay(),
  });

  // --- Производные данные ---
  const total = content?.words.length || 0;
  // Знаки препинания — только вместе со словом: «— Привет,», «ушёл...» (отдельно не показываются)
  const phrase = content ? phraseAt(content.words, content.breaks, idx, bandActive ? 1 : chunkSize) : null;
  const phraseStart = phrase ? phrase.start : idx;
  const phraseEnd = phrase ? phrase.end : idx + 1;
  const currentWord = phrase ? phrase.text : '';
  const chapterIdx = useMemo(() => {
    if (!content?.chapters.length) return -1;
    return lastLE(
      content.chapters.map((c) => c.index),
      idx
    );
  }, [content, idx]);
  const chapter = chapterIdx >= 0 ? content.chapters[chapterIdx] : null;

  // --- Экраны загрузки и ошибки ---
  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={{ color: colors.textMuted, marginTop: 12 }}>Открываем книгу…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: 24 }]}>
        <Text style={[styles.errTitle, { color: colors.text }]}>Не удалось открыть</Text>
        <Text style={[styles.errText, { color: colors.textMuted }]}>{error}</Text>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: colors.buttonBg, marginTop: 20 }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Назад</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const percent = total > 0 ? Math.min(100, ((idx + 1) / total) * 100) : 0;
  const remaining = estimateRemainingMs(Math.max(0, total - idx - 1), wpm);
  const paused = mode === 'idle';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Прогресс-бар */}
      <View style={[styles.progressTop, { backgroundColor: colors.border }]}>
        <View style={[styles.progressTopFg, { width: `${percent}%`, backgroundColor: colors.accent }]} />
      </View>

      <View style={styles.topBar}>
        <Text style={[styles.topText, { color: colors.textMuted }]} numberOfLines={1}>
          {bandActive ? '⌚ ' : ''}{percent.toFixed(percent < 10 ? 1 : 0)}%{chapter ? `  ·  ${chapter.title}` : ''}
        </Text>
        <Text style={[styles.topText, { color: colors.textMuted }]}>
          {trainer ? '↑ ' : ''}≈ {formatDuration(remaining)}
        </Text>
      </View>

      {/* Сцена: слово. Тап — пуск/пауза, свайпы — навигация */}
      <View
        style={styles.stage}
        {...swipeHandlers}
        onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}
      >
        {showFocusLetter && <AnchorLines colors={colors} width={stageWidth} />}
        {mode === 'countdown' ? (
          // Цифра отсчёта стоит ровно там, где появится опорная буква
          <RsvpWord
            word={String(count)}
            fontSize={Math.round(fontSize * 1.5)}
            fontFamily={fontFamily}
            colors={colors}
            showFocus={showFocusLetter}
            width={stageWidth}
          />
        ) : finished ? (
          <FinishCard colors={colors} total={total} />
        ) : (
          <RsvpWord
            word={currentWord}
            focusIndex={phraseFocusIndex(currentWord)}
            fontSize={fontSize}
            fontFamily={fontFamily}
            colors={colors}
            showFocus={showFocusLetter}
            width={stageWidth}
          />
        )}
      </View>

      {toast && <Toast key={toast.key} text={toast.text} colors={colors} onDone={() => setToast(null)} />}

      {/* Низ: текст вокруг слова (на паузе или всегда) либо зона тапа */}
      <View style={styles.lower}>
        {!finished && (contextMode === 'always' || (contextMode === 'pause' && paused)) ? (
          <>
            <View style={{ flex: 1 }}>
              <ContextView
                key={paused ? 'paused' : 'live'}
                content={content}
                idx={idx}
                hlStart={phraseStart}
                hlEnd={phraseEnd}
                colors={colors}
                live={!paused}
                onPick={(i) => {
                  hapticTap();
                  jumpTo(i);
                }}
              />
              {/* Во время чтения текст не трогаем пальцем — тап по нему просто ставит паузу */}
              {!paused && <View style={StyleSheet.absoluteFill} {...swipeHandlers} />}
            </View>
            <View style={styles.contextBar}>
              <TouchableOpacity
                onPress={() => {
                  hapticTap();
                  setSetting('contextMode', 'off');
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Скрыть текст"
              >
                <Text style={[styles.contextToggleText, { color: colors.textMuted }]}>Скрыть текст ▾</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  hapticTap();
                  setSetting('contextMode', contextMode === 'always' ? 'pause' : 'always');
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Показывать текст во время чтения"
              >
                <Text
                  style={[
                    styles.contextToggleText,
                    { color: contextMode === 'always' ? colors.accent : colors.textMuted },
                  ]}
                >
                  {contextMode === 'always' ? '☑' : '☐'} И во время чтения
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <View style={styles.lowerTap} {...swipeHandlers}>
            {paused && (
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {finished ? 'Тап — читать сначала' : 'Тап — старт · свайпы ←→ ±10 слов · ↑↓ абзацы'}
              </Text>
            )}
            {paused && !finished && contextMode === 'off' && (
              <TouchableOpacity
                onPress={() => {
                  hapticTap();
                  setSetting('contextMode', 'pause');
                }}
                style={[styles.contextShowBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
                accessibilityLabel="Показать текст"
              >
                <Text style={[styles.contextToggleText, { color: colors.text }]}>Показать текст ▴</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Управление */}
      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.row}>
          <ControlBtn colors={colors} label="¶↑" onPress={() => jumpParagraph(-1)} a11y="Предыдущий абзац" />
          <ControlBtn colors={colors} label="−10" onPress={() => jump(-10)} a11y="Назад на 10 слов" />
          <ControlBtn
            colors={colors}
            big
            label={paused ? '▶' : '❚❚'}
            onPress={togglePlay}
            a11y={paused ? 'Читать' : 'Пауза'}
          />
          <ControlBtn colors={colors} label="+10" onPress={() => jump(10)} a11y="Вперёд на 10 слов" />
          <ControlBtn colors={colors} label="¶↓" onPress={() => jumpParagraph(1)} a11y="Следующий абзац" />
        </View>

        <View style={styles.sliderRow}>
          <TouchableOpacity onPress={() => setWpm(Math.max(100, wpm - 25))} style={styles.wpmStep}>
            <Text style={[styles.wpmStepText, { color: colors.text }]}>−</Text>
          </TouchableOpacity>
          <Slider
            style={{ flex: 1, marginHorizontal: 6 }}
            minimumValue={100}
            maximumValue={1000}
            step={10}
            value={wpm}
            onValueChange={setWpm}
            minimumTrackTintColor={colors.accent}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.accent}
          />
          <TouchableOpacity onPress={() => setWpm(Math.min(1000, wpm + 25))} style={styles.wpmStep}>
            <Text style={[styles.wpmStepText, { color: colors.text }]}>+</Text>
          </TouchableOpacity>
          <Text style={[styles.wpmLabel, { color: colors.textMuted }]}>{wpm} сл/мин</Text>
        </View>
      </View>

      <TocModal
        visible={tocOpen}
        onClose={() => setTocOpen(false)}
        content={content}
        idx={idx}
        chapterIdx={chapterIdx}
        colors={colors}
        insets={insets}
        wpm={wpm}
        onJump={(i) => {
          setTocOpen(false);
          hapticBump();
          jumpTo(i);
        }}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------

/**
 * Слово с опорной буквой, стоящей ВСЕГДА в одной и той же точке экрана.
 * Левая часть прижата вправо к опорной букве, правая — влево.
 * Длинные слова уменьшаем, чтобы влезли.
 */
function RsvpWord({ word, focusIndex, fontSize, fontFamily, colors, showFocus, width }) {
  if (!word) return null;
  const textStyle = { fontSize, fontFamily, color: colors.text };

  if (!showFocus || !width) {
    const fit = width ? Math.min(fontSize, (width * 0.92) / (word.length * CHAR_W)) : fontSize;
    return (
      <Text style={[styles.word, textStyle, { fontSize: fit }]} numberOfLines={1}>
        {word}
      </Text>
    );
  }

  const f = focusIndex ?? getFocusIndex(word);
  // Обычные пробелы по краям частей схлопываются — заменяем на неразрывные
  const before = word.slice(0, f).replace(/ /g, NBSP);
  const focus = word.charAt(f);
  const after = word.slice(f + 1).replace(/ /g, NBSP);

  // Подгонка кегля: левая часть должна влезть в PIVOT*width, правая — в остаток
  const box = fontSize * 0.72;
  const leftSpace = width * PIVOT - box / 2 - 8;
  const rightSpace = width * (1 - PIVOT) - box / 2 - 8;
  let size = fontSize;
  if (before.length) size = Math.min(size, leftSpace / (before.length * CHAR_W));
  if (after.length) size = Math.min(size, rightSpace / (after.length * CHAR_W));
  size = Math.max(16, Math.floor(size));
  const focusBox = size * charWidth(focus);

  return (
    <View style={[styles.orpRow, { width }]} pointerEvents="none">
      <View style={[styles.orpLeft, { width: width * PIVOT - focusBox / 2 }]}>
        <Text style={[styles.word, textStyle, { fontSize: size }]} numberOfLines={1}>
          {before}
        </Text>
      </View>
      <View style={{ width: focusBox, alignItems: 'center' }}>
        <Text style={[styles.word, styles.focusChar, textStyle, { fontSize: size, color: colors.accent }]}>
          {focus}
        </Text>
      </View>
      <View style={styles.orpRight}>
        <Text style={[styles.word, textStyle, { fontSize: size }]} numberOfLines={1}>
          {after}
        </Text>
      </View>
    </View>
  );
}

/** Горизонтальные якорные линии с засечками ровно над/под опорной буквой. */
function AnchorLines({ colors, width }) {
  if (!width) return null;
  const x = width * PIVOT;
  return (
    <>
      <View pointerEvents="none" style={[styles.anchorLine, { top: '30%', backgroundColor: colors.border }]} />
      <View pointerEvents="none" style={[styles.tick, { top: '30%', left: x - 1, backgroundColor: colors.accent }]} />
      <View pointerEvents="none" style={[styles.anchorLine, { bottom: '30%', backgroundColor: colors.border }]} />
      <View
        pointerEvents="none"
        style={[styles.tick, { bottom: '30%', left: x - 1, backgroundColor: colors.accent }]}
      />
    </>
  );
}

/** Всплывающая подсказка поверх читалки, исчезает сама. */
function Toast({ text, colors, onDone }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(2200),
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start(() => onDone());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, { opacity, backgroundColor: colors.buttonBg }]}
    >
      <Text style={{ color: colors.buttonText, fontWeight: '600', textAlign: 'center' }}>{text}</Text>
    </Animated.View>
  );
}

function FinishCard({ colors, total }) {
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 24 }} pointerEvents="none">
      <Text style={{ fontSize: 52 }}>🎉</Text>
      <Text style={[styles.finishTitle, { color: colors.text }]}>Книга прочитана!</Text>
      <Text style={{ color: colors.textMuted, textAlign: 'center' }}>
        {formatNumber(total)} слов. Отличная работа.
      </Text>
    </View>
  );
}

/**
 * Текст вокруг текущего слова.
 * На паузе — каждое слово можно тапнуть и перейти к нему.
 * Во время чтения — облегчённая отрисовка (три куска текста вместо сотен),
 * а сам кусок текста меняется только при переходе в другой абзац, чтобы не дёргался.
 */
const CONTEXT_MAX = 320;

function contextRange(content, idx) {
  const arr = content.breaksArr;
  const k = lastLE(arr, idx);
  const pStart = k >= 0 ? arr[k] : 0;
  let start = pStart;
  // Слово в самом начале абзаца — покажем и хвост предыдущего
  if (idx - pStart < 12 && k > 0) start = Math.max(arr[k - 1], pStart - 60);
  // Очень длинный абзац — режем окнами, чтобы не рисовать тысячи слов
  if (idx - start > CONTEXT_MAX - 60) start = idx - 40;
  let end = Math.min(content.words.length, start + CONTEXT_MAX);
  const next = arr[k + 1];
  if (next && next > idx + 30 && next < end) {
    // Захватываем следующий абзац целиком, если он короткий
    const after = arr[k + 2] ?? content.words.length;
    end = after - start < CONTEXT_MAX ? after : next;
  }
  return [start, Math.max(end, Math.min(content.words.length, idx + 1))];
}

function ContextView({ content, idx, hlStart, hlEnd, colors, onPick, live }) {
  const rangeRef = useRef(null);
  let range = rangeRef.current;
  // Пересчитываем окно только когда текущее слово из него вышло (или в начале)
  if (!range || idx < range[0] || idx >= range[1] - 5 || !live) {
    range = contextRange(content, idx);
    rangeRef.current = range;
  }
  const [from, to] = range;
  const hl = Math.min(hlEnd || idx + 1, to);
  // Подсвечиваем весь показ — вместе с приклеенным спереди знаком («— Привет»)
  const hs = Math.max(from, Math.min(hlStart ?? idx, idx));

  const scrollRef = useRef(null);
  const heightRef = useRef(0);
  const viewHRef = useRef(0);
  // Доля текста до текущего слова: по символам, пустая строка между абзацами ≈ 40 символов
  const ratio = useMemo(() => {
    let before = 0;
    let total = 0;
    for (let i = from; i < to; i++) {
      const w = content.words[i].length + 1 + (i > from && content.breaks.has(i) ? 40 : 0);
      if (i < idx) before += w;
      total += w;
    }
    return before / Math.max(1, total);
  }, [content, from, to, idx]);
  const scrollToCurrent = useCallback(
    (h) => {
      // Держим текущее слово примерно на трети высоты окна
      const viewH = viewHRef.current || 300;
      const y = Math.max(0, h * ratio - viewH / 3);
      scrollRef.current?.scrollTo({ y, animated: live });
    },
    [ratio, live]
  );
  useEffect(() => {
    if (heightRef.current) scrollToCurrent(heightRef.current);
  }, [scrollToCurrent]);

  const words = content.words;
  const join = (a, b) => {
    let out = '';
    for (let i = a; i < b; i++) {
      if (i > a) out += content.breaks.has(i) ? '\n\n' : ' ';
      out += words[i];
    }
    return out;
  };

  let body;
  if (live) {
    const sepBefore = hs > from ? (content.breaks.has(hs) ?'\n\n' : ' ') : '';
    const sepAfter = hl < to ? (content.breaks.has(hl) ? '\n\n' : ' ') : '';
    body = (
      <Text style={[styles.contextText, { color: colors.textMuted }]}>
        {join(from, hs)}
        {sepBefore}
        <Text style={{ backgroundColor: colors.accentSoft, color: colors.accent, fontWeight: '700' }}>
          {join(hs, hl)}
        </Text>
        {sepAfter}
        {join(hl, to)}
      </Text>
    );
  } else {
    const parts = [];
    for (let i = from; i < to; i++) {
      if (i > from) parts.push(content.breaks.has(i) ? '\n\n' : ' ');
      const current = i >= hs && i < hl;
      parts.push(
        <Text
          key={i}
          onPress={() => onPick(i)}
          style={current ? { backgroundColor: colors.accentSoft, color: colors.accent, fontWeight: '700' } : undefined}
        >
          {words[i]}
        </Text>
      );
    }
    body = <Text style={[styles.contextText, { color: colors.textMuted }]}>{parts}</Text>;
  }

  return (
    <View
      style={[styles.contextBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
      onLayout={(e) => {
        viewHRef.current = e.nativeEvent.layout.height;
        if (heightRef.current) scrollToCurrent(heightRef.current);
      }}
    >
      <ScrollView
        ref={scrollRef}
        scrollEnabled={!live}
        contentContainerStyle={{ padding: 14 }}
        onContentSizeChange={(w, h) => {
          heightRef.current = h;
          scrollToCurrent(h);
        }}
      >
        {body}
      </ScrollView>
    </View>
  );
}

function TocModal({ visible, onClose, content, idx, chapterIdx, colors, insets, onJump, wpm }) {
  const [seek, setSeek] = useState(idx);
  useEffect(() => {
    if (visible) setSeek(idx);
  }, [visible, idx]);
  if (!content) return null;
  const total = content.words.length;
  const chapters = content.chapters;
  const seekChapter = chapters.length ? chapters[lastLE(chapters.map((c) => c.index), seek)] : null;
  const preview = content.words.slice(seek, seek + 8).join(' ');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          <Text style={[styles.sheetLabel, { color: colors.textMuted }]}>ПЕРЕМОТКА</Text>
          <Text style={[styles.seekPreview, { color: colors.text }]} numberOfLines={1}>
            {((seek / Math.max(1, total - 1)) * 100).toFixed(1)}% · {preview}
          </Text>
          {seekChapter && (
            <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
              {seekChapter.title}
            </Text>
          )}
          <Slider
            style={{ marginVertical: 8 }}
            minimumValue={0}
            maximumValue={Math.max(1, total - 1)}
            step={1}
            value={seek}
            onValueChange={setSeek}
            minimumTrackTintColor={colors.accent}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.accent}
          />
          <TouchableOpacity
            onPress={() => onJump(seek)}
            style={[styles.btn, { backgroundColor: colors.buttonBg, alignItems: 'center', marginBottom: 12 }]}
          >
            <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Перейти сюда</Text>
          </TouchableOpacity>

          {chapters.length > 0 && (
            <>
              <Text style={[styles.sheetLabel, { color: colors.textMuted }]}>ОГЛАВЛЕНИЕ · {chapters.length}</Text>
              <FlatList
                style={{ maxHeight: 360 }}
                data={chapters}
                keyExtractor={(c, i) => `${c.index}_${i}`}
                initialScrollIndex={Math.max(0, Math.min(chapterIdx, chapters.length - 1))}
                getItemLayout={(_, i) => ({ length: 48, offset: 48 * i, index: i })}
                renderItem={({ item, index }) => {
                  const current = index === chapterIdx;
                  const nextIndex = chapters[index + 1]?.index ?? total;
                  const len = Math.max(0, nextIndex - item.index);
                  return (
                    <TouchableOpacity
                      onPress={() => onJump(item.index)}
                      style={[styles.tocItem, current && { backgroundColor: colors.accentSoft }]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          color: current ? colors.accent : colors.text,
                          fontWeight: current ? '700' : '500',
                          paddingLeft: (Math.min(item.level || 1, 3) - 1) * 14,
                        }}
                      >
                        {item.title}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12, marginLeft: 8 }}>
                        {formatDuration(estimateRemainingMs(len, wpm))}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

function ControlBtn({ colors, label, onPress, big, a11y }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={a11y}
      style={[
        styles.ctrlBtn,
        big && styles.ctrlBtnBig,
        { backgroundColor: big ? colors.buttonBg : colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={{ color: big ? colors.buttonText : colors.text, fontSize: big ? 22 : 16, fontWeight: '600' }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  progressTop: { height: 3, width: '100%' },
  progressTopFg: { height: '100%' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  topText: { fontSize: 12, letterSpacing: 0.3, flexShrink: 1 },
  stage: {
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginTop: 12,
  },
  anchorLine: { position: 'absolute', left: '8%', right: '8%', height: 1 },
  tick: { position: 'absolute', width: 2, height: 8 },
  orpRow: { flexDirection: 'row', alignItems: 'center' },
  orpLeft: { alignItems: 'flex-end', overflow: 'visible' },
  orpRight: { flex: 1, alignItems: 'flex-start' },
  word: { fontWeight: '500', letterSpacing: 0.3 },
  focusChar: { fontWeight: '700' },
  toast: {
    position: 'absolute',
    top: 44,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    maxWidth: '90%',
    zIndex: 10,
    elevation: 6,
  },
  finishTitle: { fontSize: 22, fontWeight: '700', marginVertical: 8 },
  lower: { flex: 1, paddingHorizontal: 16, paddingBottom: 12 },
  lowerTap: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 12 },
  hint: { fontSize: 12, textAlign: 'center' },
  contextBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 6, paddingTop: 10 },
  contextShowBtn: { marginTop: 16, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1 },
  contextToggleText: { fontSize: 13, fontWeight: '600' },
  contextBox: { flex: 1, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  contextText: { fontSize: 16, lineHeight: 25 },
  controls: { paddingHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  ctrlBtn: { flex: 1, marginHorizontal: 4, paddingVertical: 12, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  ctrlBtnBig: { paddingVertical: 16 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  wpmStep: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  wpmStepText: { fontSize: 22, fontWeight: '500' },
  wpmLabel: { fontSize: 12, minWidth: 72, textAlign: 'right' },
  errTitle: { fontSize: 18, fontWeight: '600', marginBottom: 8, textAlign: 'center' },
  errText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingTop: 8 },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  sheetLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 6, marginTop: 4 },
  seekPreview: { fontSize: 15, fontWeight: '500' },
  tocItem: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, borderRadius: 10 },
});
