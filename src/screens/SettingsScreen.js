import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity } from 'react-native';
import Slider from '@react-native-community/slider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';

import { useThemeMode, FONT_FAMILIES } from '../theme/ThemeContext';
import {
  getStats,
  formatDuration,
  formatNumber,
  readingStreak,
  lastDays,
  dayKey,
  resetStats,
} from '../storage/stats';
import { getFocusIndex } from '../utils/rsvp';
import { hapticTap } from '../utils/haptics';
import bandAPI from '../band/native';
import { inspectBand } from '../band/bridge';
import { confirm } from '../utils/dialogs';

const PRESETS = [
  { label: 'Медленно', wpm: 200 },
  { label: 'Комфорт', wpm: 300 },
  { label: 'Быстро', wpm: 450 },
  { label: 'Спринт', wpm: 600 },
];

const THEMES = [
  { key: 'system', label: 'Авто' },
  { key: 'light', label: 'Светлая' },
  { key: 'sepia', label: 'Сепия' },
  { key: 'dark', label: 'Тёмная' },
];

const GOALS = [
  { key: 0, label: 'Выкл' },
  { key: 1000, label: '1 000' },
  { key: 3000, label: '3 000' },
  { key: 5000, label: '5 000' },
  { key: 10000, label: '10 000' },
];

const PREVIEW_WORD = 'литература';

export default function SettingsScreen() {
  const { colors, settings, setSetting, wpm, setWpm, fontSize, setFontSize, fontFamily } = useThemeMode();
  const insets = useSafeAreaInsets();
  const [bandStatus, setBandStatus] = useState('');
  const [checkingBand, setCheckingBand] = useState(false);
  async function checkBand(request) {
    setCheckingBand(true);
    try {
      const status = await inspectBand(bandAPI, request);
      setBandStatus(status.message);
    } catch (error) { setBandStatus(error.message); }
    finally { setCheckingBand(false); }
  }
  const [stats, setStats] = useState(null);

  useFocusEffect(
    useCallback(() => {
      getStats().then(setStats);
      if (bandAPI) checkBand(false);
    }, [])
  );

  const renderPreview = () => {
    const word = PREVIEW_WORD;
    const base = { fontSize, fontFamily, color: colors.text };
    if (!settings.showFocusLetter) return <Text style={[styles.previewWord, base]}>{word}</Text>;
    const f = getFocusIndex(word);
    return (
      <Text style={[styles.previewWord, base]}>
        {word.slice(0, f)}
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{word.charAt(f)}</Text>
        {word.slice(f + 1)}
      </Text>
    );
  };

  const toggle = (key) => (v) => {
    hapticTap();
    setSetting(key, v);
  };

  const today = stats?.daily?.[dayKey()] || { words: 0, ms: 0 };
  const week = stats ? lastDays(stats.daily, 7) : [];
  const weekMax = Math.max(1, ...week.map((d) => d.words));
  const streak = stats ? readingStreak(stats.daily) : 0;
  const avgWpm =
    stats && stats.totalReadingTimeMs > 60000
      ? Math.round(stats.totalWordsRead / (stats.totalReadingTimeMs / 60000))
      : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}
    >
      {/* Статистика — сверху, это мотивирует */}
      {stats && (
        <Section title="Сегодня" colors={colors}>
          <View style={styles.bigStats}>
            <BigStat colors={colors} value={formatNumber(today.words)} label="слов сегодня" />
            <BigStat colors={colors} value={streak ? `${streak} 🔥` : '0'} label={plural(streak, 'день', 'дня', 'дней') + ' подряд'} />
            <BigStat colors={colors} value={avgWpm ? String(avgWpm) : '—'} label="средняя скорость" />
          </View>
          <View style={styles.weekRow}>
            {week.map((d) => (
              <View key={d.key} style={styles.weekCol}>
                <View style={styles.weekBarWrap}>
                  <View
                    style={[
                      styles.weekBar,
                      {
                        height: `${Math.max(d.words ? 6 : 2, (d.words / weekMax) * 100)}%`,
                        backgroundColor: d.key === dayKey() ? colors.accent : d.words ? colors.text : colors.border,
                        opacity: d.key === dayKey() || !d.words ? 1 : 0.35,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.weekLabel, { color: colors.textMuted }]}>{d.label}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.switchTitle, { color: colors.text, marginTop: 16, marginBottom: 8 }]}>
            Цель на день{settings.dailyGoal ? `: ${formatNumber(today.words)} из ${formatNumber(settings.dailyGoal)}` : ''}
          </Text>
          <ChipRow
            colors={colors}
            items={GOALS}
            active={settings.dailyGoal || 0}
            onPick={(k) => setSetting('dailyGoal', k)}
          />
        </Section>
      )}

      {/* Живой предпросмотр */}
      <View style={[styles.previewBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {settings.showFocusLetter && (
          <>
            <View style={[styles.anchor, { top: '22%', backgroundColor: colors.border }]} />
            <View style={[styles.anchor, { bottom: '22%', backgroundColor: colors.border }]} />
          </>
        )}
        {renderPreview()}
      </View>

      {bandAPI && <Section title="Браслет Xiaomi" colors={colors}>
        <SwitchRow colors={colors} title="Читать и на браслете"
          desc="При старте книги откроется RSVP на браслете."
          value={!!settings.bandEnabled} onChange={value => {
            setSetting('bandEnabled', value);
            if (value) checkBand(true);
          }} />
        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>{bandStatus}</Text>
        <TouchableOpacity disabled={checkingBand} onPress={() => checkBand(true)} style={{ paddingVertical: 10 }}>
          <Text style={{ color: colors.accent }}>{checkingBand ? 'Проверяем…' : 'Проверить связь'}</Text>
        </TouchableOpacity>
      </Section>}

      <Section title="Тема" colors={colors}>
        <ChipRow
          colors={colors}
          items={THEMES}
          active={settings.themeMode}
          onPick={(k) => setSetting('themeMode', k)}
        />
      </Section>

      <Section title="Скорость чтения" colors={colors}>
        <View style={styles.chipRow}>
          {PRESETS.map((p) => {
            const active = Math.abs(wpm - p.wpm) < 30;
            return (
              <TouchableOpacity
                key={p.label}
                onPress={() => {
                  hapticTap();
                  setWpm(p.wpm);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accentSoft : 'transparent',
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? colors.accent : colors.text, fontWeight: '600', fontSize: 13 }}>
                  {p.label}
                </Text>
                <Text style={{ color: active ? colors.accent : colors.textMuted, fontSize: 11, marginTop: 2 }}>
                  {p.wpm}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[styles.sliderValue, { color: colors.text }]}>{wpm} слов/мин</Text>
        <Slider
          minimumValue={100}
          maximumValue={1000}
          step={10}
          value={wpm}
          onValueChange={setWpm}
          minimumTrackTintColor={colors.accent}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.accent}
        />
      </Section>

      <Section title="Слово" colors={colors}>
        <Text style={[styles.sliderValue, { color: colors.text }]}>Размер: {fontSize}</Text>
        <Slider
          minimumValue={28}
          maximumValue={84}
          step={2}
          value={fontSize}
          onValueChange={setFontSize}
          minimumTrackTintColor={colors.accent}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.accent}
        />
        <View style={{ height: 12 }} />
        <ChipRow
          colors={colors}
          items={Object.entries(FONT_FAMILIES).map(([key, f]) => ({ key, label: f.label, font: f.family }))}
          active={settings.fontFamily}
          onPick={(k) => setSetting('fontFamily', k)}
        />
      </Section>

      <Section title="Чтение" colors={colors}>
        <Text style={[styles.switchTitle, { color: colors.text, marginBottom: 8 }]}>Слов за раз</Text>
        <ChipRow
          colors={colors}
          items={[
            { key: 1, label: '1 слово' },
            { key: 2, label: 'до 2' },
            { key: 3, label: 'до 3' },
          ]}
          active={settings.chunkSize || 1}
          onPick={(k) => setSetting('chunkSize', k)}
        />
        <SwitchRow
          colors={colors}
          title="Тренировка скорости"
          desc="Во время чтения каждую минуту +10 слов/мин. Мягко растягивает привычный темп."
          value={!!settings.trainer}
          onChange={toggle('trainer')}
        />
        <SwitchRow
          colors={colors}
          title="Опорная буква"
          desc="Красная буква — точка, куда смотрит глаз. Ядро метода RSVP."
          value={settings.showFocusLetter}
          onChange={toggle('showFocusLetter')}
        />
        <SwitchRow
          colors={colors}
          title="Отсчёт 3-2-1"
          desc="Пауза перед стартом, чтобы взгляд успел занять место."
          value={settings.countdown}
          onChange={toggle('countdown')}
        />
        <SwitchRow
          colors={colors}
          title="Плавный разгон"
          desc="Первые слова после паузы идут чуть медленнее."
          value={settings.rampUp}
          onChange={toggle('rampUp')}
        />
        <View style={{ paddingTop: 12 }}>
          <Text style={[styles.switchTitle, { color: colors.text }]}>Текст вокруг слова</Text>
          <Text style={[styles.switchDesc, { color: colors.textMuted, marginBottom: 10 }]}>
            Абзац, в котором вы сейчас, с подсветкой текущего слова. На паузе тап по слову — перейти к нему.
          </Text>
          <ChipRow
            colors={colors}
            items={[
              { key: 'off', label: 'Скрыт' },
              { key: 'pause', label: 'На паузе' },
              { key: 'always', label: 'Всегда' },
            ]}
            active={settings.contextMode || (settings.showContext === false ? 'off' : 'pause')}
            onPick={(k) => setSetting('contextMode', k)}
          />
        </View>
      </Section>

      {stats && (
        <Section title="За всё время" colors={colors}>
          <StatRow colors={colors} label="Прочитано слов" value={formatNumber(stats.totalWordsRead)} />
          <StatRow colors={colors} label="Время чтения" value={formatDuration(stats.totalReadingTimeMs)} />
          <StatRow colors={colors} label="Книг дочитано" value={String(stats.booksFinished)} />
          <StatRow colors={colors} label="Сессий" value={String(stats.sessions)} />
          <TouchableOpacity
            onPress={() =>
              confirm('Сбросить статистику?', 'Счётчики и история по дням обнулятся. Книги и прогресс останутся.', 'Сбросить', async () => {
                await resetStats();
                setStats(await getStats());
              })
            }
            style={{ paddingTop: 12 }}
          >
            <Text style={{ color: colors.danger, fontWeight: '500' }}>Сбросить статистику</Text>
          </TouchableOpacity>
        </Section>
      )}

      <Text style={[styles.about, { color: colors.textMuted }]}>
        RSVP Reader 1.3.0 · всё хранится только на устройстве.{'\n'}Вдохновлён rsvpnano.
      </Text>
    </ScrollView>
  );
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function Section({ title, colors, children }) {
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function ChipRow({ colors, items, active, onPick }) {
  return (
    <View style={styles.chipRow}>
      {items.map((it) => {
        const on = active === it.key;
        return (
          <TouchableOpacity
            key={it.key}
            onPress={() => {
              hapticTap();
              onPick(it.key);
            }}
            style={[styles.chip, { backgroundColor: on ? colors.buttonBg : colors.surface, borderColor: colors.border }]}
          >
            <Text
              numberOfLines={1}
              style={{ color: on ? colors.buttonText : colors.text, fontWeight: '600', fontSize: 13, fontFamily: it.font }}
            >
              {it.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function SwitchRow({ colors, title, desc, value, onChange, last }) {
  return (
    <View style={[styles.switchRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      <View style={{ flex: 1, paddingRight: 16 }}>
        <Text style={[styles.switchTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: colors.border, true: colors.accent }} thumbColor="#fff" />
    </View>
  );
}

function BigStat({ colors, value, label }) {
  return (
    <View style={styles.bigStat}>
      <Text style={[styles.bigStatValue, { color: colors.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.bigStatLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

function StatRow({ colors, label, value }) {
  return (
    <View style={styles.statRow}>
      <Text style={[styles.statLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  previewBox: {
    height: 130,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    position: 'relative',
    overflow: 'hidden',
  },
  anchor: { position: 'absolute', left: '12%', right: '12%', height: 1 },
  previewWord: { fontWeight: '500', letterSpacing: 0.3 },

  section: { borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 14 },
  sectionTitle: { fontSize: 11, letterSpacing: 1, marginBottom: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', marginBottom: 12, marginHorizontal: -3 },
  chip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    marginHorizontal: 3,
  },
  sliderValue: { fontSize: 15, fontWeight: '700', marginBottom: 4 },

  switchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  switchTitle: { fontSize: 15, fontWeight: '600', marginBottom: 3 },
  switchDesc: { fontSize: 13, lineHeight: 18 },

  bigStats: { flexDirection: 'row', marginBottom: 16 },
  bigStat: { flex: 1 },
  bigStatValue: { fontSize: 22, fontWeight: '700' },
  bigStatLabel: { fontSize: 11, marginTop: 2 },
  weekRow: { flexDirection: 'row', height: 90, alignItems: 'flex-end' },
  weekCol: { flex: 1, alignItems: 'center', height: '100%' },
  weekBarWrap: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  weekBar: { width: '55%', borderRadius: 4 },
  weekLabel: { fontSize: 11, marginTop: 6 },

  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  statLabel: { fontSize: 14 },
  statValue: { fontSize: 15, fontWeight: '600' },

  about: { textAlign: 'center', fontSize: 12, marginTop: 12, lineHeight: 18 },
});
