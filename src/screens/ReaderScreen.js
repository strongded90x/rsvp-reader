import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';

// Keep-awake с graceful fallback (если пакет не поставлен)
let activateKeepAwakeAsync = null;
let deactivateKeepAwake = null;
try {
  // eslint-disable-next-line global-require
  const KeepAwake = require('expo-keep-awake');
  activateKeepAwakeAsync = KeepAwake.activateKeepAwakeAsync;
  deactivateKeepAwake = KeepAwake.deactivateKeepAwake;
} catch {}

import { useThemeMode } from '../theme/ThemeContext';
import { parseBook } from '../parsers';
import { getProgress, setProgress } from '../storage/library';
import { addStats, setLastBookId, estimateRemainingMs, formatDuration } from '../storage/stats';
import { getFocusIndex, wordDuration } from '../utils/rsvp';
import { useSwipe } from '../utils/useSwipe';
import { hapticTap, hapticBump, hapticSuccess } from '../utils/haptics';

const KEEP_AWAKE_TAG = 'rsvp-reader-reading';

export default function ReaderScreen({ route, navigation }) {
  const { book } = route.params;
  const { colors, wpm, setWpm, fontSize, showFocusLetter } = useThemeMode();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Данные книги
  const wordsRef = useRef([]);
  const paragraphBreaksRef = useRef(new Set());
  const [total, setTotal] = useState(0);

  // Текущий индекс
  const [idx, setIdx] = useState(0);
  const idxRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState(0); // 3, 2, 1, 0 = запуск
  const timerRef = useRef(null);
  const countdownRef = useRef(null);

  // Для статистики
  const sessionStartRef = useRef(null);
  const sessionWordsRef = useRef(0);

  // --- Запомним последнюю открытую книгу для «Продолжить чтение» ---
  useEffect(() => {
    setLastBookId(book.id);
  }, [book.id]);

  // --- Загрузка книги ---
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const parsed = await parseBook(book.localPath, book.format);
        if (cancelled) return;
        wordsRef.current = parsed.words;
        paragraphBreaksRef.current = parsed.paragraphBreaks;
        setTotal(parsed.words.length);

        const progress = await getProgress(book.id);
        const startIdx = Math.min(progress.wordIndex || 0, parsed.words.length - 1);
        setIdx(startIdx);
        idxRef.current = startIdx;
      } catch (e) {
        if (!cancelled) setError(e.message || String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (countdownRef.current) clearTimeout(countdownRef.current);
    };
  }, [book.id, book.localPath, book.format]);

  // --- Сохранение прогресса раз в 3 секунды ---
  useEffect(() => {
    const id = setInterval(() => {
      setProgress(book.id, idxRef.current);
    }, 3000);
    return () => {
      clearInterval(id);
      setProgress(book.id, idxRef.current);
      // Запишем статистику сессии
      if (sessionStartRef.current) {
        const ms = Date.now() - sessionStartRef.current;
        addStats({
          totalWordsRead: sessionWordsRef.current,
          totalReadingTimeMs: ms,
          sessions: 1,
        });
      }
    };
  }, [book.id]);

  // --- Keep awake во время проигрывания ---
  useEffect(() => {
    if (playing && activateKeepAwakeAsync) {
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    } else if (deactivateKeepAwake) {
      try { deactivateKeepAwake(KEEP_AWAKE_TAG); } catch {}
    }
    return () => {
      if (deactivateKeepAwake) {
        try { deactivateKeepAwake(KEEP_AWAKE_TAG); } catch {}
      }
    };
  }, [playing]);

  // --- Пауза при сворачивании приложения ---
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        setPlaying(false);
        if (countdownRef.current) clearTimeout(countdownRef.current);
        setCountdown(0);
      }
    });
    return () => sub.remove();
  }, []);

  // --- Цикл воспроизведения ---
  const scheduleNext = useCallback(() => {
    const words = wordsRef.current;
    const breaks = paragraphBreaksRef.current;
    const current = idxRef.current;

    if (current >= words.length - 1) {
      setPlaying(false);
      hapticSuccess();
      return;
    }

    const word = words[current];
    const nextIsParagraphStart = breaks.has(current + 1);
    const ms = wordDuration({ word, wpm, nextIsParagraphStart });

    timerRef.current = setTimeout(() => {
      const next = idxRef.current + 1;
      idxRef.current = next;
      sessionWordsRef.current += 1;
      setIdx(next);
      scheduleNext();
    }, ms);
  }, [wpm]);

  useEffect(() => {
    if (playing && countdown === 0) {
      if (!sessionStartRef.current) sessionStartRef.current = Date.now();
      scheduleNext();
    } else if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [playing, countdown, scheduleNext]);

  // При смене WPM на ходу — пересоздать таймер
  useEffect(() => {
    if (playing && countdown === 0) {
      if (timerRef.current) clearTimeout(timerRef.current);
      scheduleNext();
    }
  }, [wpm, playing, countdown, scheduleNext]);

  // --- Обратный отсчёт 3-2-1 перед стартом ---
  const startWithCountdown = useCallback(() => {
    hapticBump();
    setCountdown(3);
    let n = 3;
    const tick = () => {
      n -= 1;
      if (n > 0) {
        hapticTap();
        setCountdown(n);
        countdownRef.current = setTimeout(tick, 600);
      } else {
        setCountdown(0);
        hapticBump();
      }
    };
    countdownRef.current = setTimeout(tick, 600);
  }, []);

  // --- Управление ---
  const togglePlay = useCallback(() => {
    if (countdown > 0) {
      // Отменить отсчёт
      if (countdownRef.current) clearTimeout(countdownRef.current);
      setCountdown(0);
      setPlaying(false);
      hapticTap();
      return;
    }
    if (!playing) {
      setPlaying(true);
      startWithCountdown();
    } else {
      setPlaying(false);
      hapticTap();
    }
  }, [playing, countdown, startWithCountdown]);

  const jump = useCallback((delta) => {
    setPlaying(false);
    if (countdownRef.current) clearTimeout(countdownRef.current);
    setCountdown(0);
    const next = Math.max(0, Math.min(total - 1, idxRef.current + delta));
    idxRef.current = next;
    setIdx(next);
    hapticTap();
  }, [total]);

  const jumpParagraph = useCallback((direction) => {
    setPlaying(false);
    if (countdownRef.current) clearTimeout(countdownRef.current);
    setCountdown(0);
    const breaks = Array.from(paragraphBreaksRef.current).sort((a, b) => a - b);
    const current = idxRef.current;
    let target = current;
    if (direction > 0) {
      target = breaks.find((b) => b > current) ?? total - 1;
    } else {
      const prev = breaks.filter((b) => b < current);
      target = prev.length ? prev[prev.length - 1] : 0;
    }
    idxRef.current = target;
    setIdx(target);
    hapticBump();
  }, [total]);

  // --- Свайпы ---
  const swipeHandlers = useSwipe({
    onSwipeLeft: () => jump(+10),   // листаем вперёд — свайп влево (как страницу)
    onSwipeRight: () => jump(-10),
    onSwipeUp: () => jumpParagraph(+1),
    onSwipeDown: () => jumpParagraph(-1),
    onTap: () => togglePlay(),
  });

  // --- Рендер текущего слова ---
  const currentWord = wordsRef.current[idx] || '';

  const renderedWord = useMemo(() => {
    if (!currentWord) return null;
    if (!showFocusLetter) {
      return (
        <Text style={[styles.word, { color: colors.text, fontSize }]}>
          {currentWord}
        </Text>
      );
    }
    const f = getFocusIndex(currentWord);
    const before = currentWord.slice(0, f);
    const focus = currentWord.charAt(f);
    const after = currentWord.slice(f + 1);

    return (
      <View style={styles.wordRow}>
        <Text style={[styles.wordPart, { color: colors.text, fontSize }]}>
          {before}
        </Text>
        <Text style={[styles.wordFocus, { color: colors.accent, fontSize }]}>
          {focus}
        </Text>
        <Text style={[styles.wordPart, { color: colors.text, fontSize }]}>
          {after}
        </Text>
      </View>
    );
  }, [currentWord, colors, fontSize, showFocusLetter]);

  // --- Верстка ---
  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={{ color: colors.textMuted, marginTop: 12 }}>
          Загружаем книгу…
        </Text>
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

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Прогресс-бар сверху */}
      <View style={[styles.progressTop, { backgroundColor: colors.border }]}>
        <View
          style={[
            styles.progressTopFg,
            { width: `${percent}%`, backgroundColor: colors.accent },
          ]}
        />
      </View>

      {/* Верхняя плашка */}
      <View style={styles.topBar}>
        <Text style={[styles.topText, { color: colors.textMuted }]}>
          {idx + 1} / {total}   ·   {percent.toFixed(0)}%
        </Text>
        <Text style={[styles.topText, { color: colors.textMuted }]}>
          осталось ≈ {formatDuration(remaining)}
        </Text>
      </View>

      {/* Основная зона — свайпы и тап здесь */}
      <View style={styles.stage} {...swipeHandlers}>
        {/* Якорные линии */}
        {showFocusLetter && (
          <>
            <View
              style={[styles.anchorLine, { top: '38%', backgroundColor: colors.border }]}
            />
            <View
              style={[styles.anchorLine, { bottom: '38%', backgroundColor: colors.border }]}
            />
          </>
        )}

        {/* Слово или отсчёт */}
        {countdown > 0 ? (
          <Text style={[styles.countdown, { color: colors.accent }]}>
            {countdown}
          </Text>
        ) : (
          renderedWord
        )}

        {/* Подсказка жестов снизу — только когда стоим на месте */}
        {!playing && countdown === 0 && (
          <View style={styles.hintBlock}>
            <Text style={[styles.hintBig, { color: colors.text }]}>
              ▶  Тап — старт
            </Text>
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              ← → свайп — ±10 слов{'\n'}↑ ↓ свайп — по абзацам
            </Text>
          </View>
        )}
      </View>

      {/* Управление */}
      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.row}>
          <ControlBtn colors={colors} label="¶ ←" onPress={() => jumpParagraph(-1)} />
          <ControlBtn colors={colors} label="−10" onPress={() => jump(-10)} />
          <ControlBtn
            colors={colors}
            big
            label={playing ? '❚❚' : '▶'}
            onPress={togglePlay}
          />
          <ControlBtn colors={colors} label="+10" onPress={() => jump(10)} />
          <ControlBtn colors={colors} label="¶ →" onPress={() => jumpParagraph(1)} />
        </View>

        <View style={styles.sliderRow}>
          <Text style={[styles.wpmLabel, { color: colors.textMuted }]}>
            {wpm}
          </Text>
          <Slider
            style={{ flex: 1, marginHorizontal: 12 }}
            minimumValue={100}
            maximumValue={800}
            step={10}
            value={wpm}
            onValueChange={setWpm}
            minimumTrackTintColor={colors.accent}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.accent}
          />
          <Text style={[styles.wpmLabel, { color: colors.textMuted }]}>WPM</Text>
        </View>
      </View>
    </View>
  );
}

function ControlBtn({ colors, label, onPress, big }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        styles.ctrlBtn,
        big && styles.ctrlBtnBig,
        { backgroundColor: big ? colors.buttonBg : colors.surface, borderColor: colors.border },
      ]}
    >
      <Text
        style={{
          color: big ? colors.buttonText : colors.text,
          fontSize: big ? 22 : 16,
          fontWeight: '600',
        }}
      >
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
    paddingTop: 12,
  },
  topText: { fontSize: 12, letterSpacing: 0.3 },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  anchorLine: {
    position: 'absolute',
    left: '20%',
    right: '20%',
    height: 1,
  },
  wordRow: { flexDirection: 'row', alignItems: 'baseline' },
  word: { fontWeight: '500', letterSpacing: 0.5 },
  wordPart: { fontWeight: '500', letterSpacing: 0.5 },
  wordFocus: { fontWeight: '700', letterSpacing: 0.5 },
  countdown: { fontSize: 120, fontWeight: '200', opacity: 0.85 },
  hintBlock: {
    position: 'absolute',
    bottom: 24,
    alignItems: 'center',
  },
  hintBig: { fontSize: 16, fontWeight: '600', marginBottom: 8 },
  hint: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  controls: { paddingHorizontal: 16 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  ctrlBtn: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  ctrlBtnBig: { paddingVertical: 16 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  wpmLabel: { fontSize: 12, minWidth: 36, textAlign: 'center' },
  errTitle: { fontSize: 18, fontWeight: '600', marginBottom: 8, textAlign: 'center' },
  errText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
});
