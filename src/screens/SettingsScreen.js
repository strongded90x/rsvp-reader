import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  TouchableOpacity,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeMode } from '../theme/ThemeContext';
import { getStats, formatDuration } from '../storage/stats';
import { getFocusIndex } from '../utils/rsvp';
import { hapticTap } from '../utils/haptics';

const PRESETS = [
  { label: 'Медленно',  wpm: 200, hint: 'Начинающий' },
  { label: 'Комфорт',   wpm: 300, hint: 'Оптимально' },
  { label: 'Быстро',    wpm: 450, hint: 'Тренировка' },
  { label: 'Спринт',    wpm: 600, hint: 'Максимум' },
];

const PREVIEW_WORD = 'литература';

export default function SettingsScreen() {
  const {
    colors,
    themeMode, setThemeMode,
    wpm, setWpm,
    fontSize, setFontSize,
    showFocusLetter, setShowFocusLetter,
  } = useThemeMode();
  const insets = useSafeAreaInsets();

  const [stats, setStats] = useState(null);

  useEffect(() => {
    getStats().then(setStats);
  }, []);

  // Предпросмотр слова с текущими настройками
  const renderPreview = () => {
    const word = PREVIEW_WORD;
    if (!showFocusLetter) {
      return (
        <Text style={[styles.previewWord, { color: colors.text, fontSize }]}>
          {word}
        </Text>
      );
    }
    const f = getFocusIndex(word);
    return (
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Text style={[styles.previewWord, { color: colors.text, fontSize }]}>
          {word.slice(0, f)}
        </Text>
        <Text style={[styles.previewWord, { color: colors.accent, fontSize, fontWeight: '700' }]}>
          {word.charAt(f)}
        </Text>
        <Text style={[styles.previewWord, { color: colors.text, fontSize }]}>
          {word.slice(f + 1)}
        </Text>
      </View>
    );
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: 16,
        paddingBottom: 40 + insets.bottom,
      }}
    >
      {/* Живой предпросмотр */}
      <View
        style={[
          styles.previewBox,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {/* якорные линии */}
        {showFocusLetter && (
          <>
            <View style={[styles.anchor, { top: '25%', backgroundColor: colors.border }]} />
            <View style={[styles.anchor, { bottom: '25%', backgroundColor: colors.border }]} />
          </>
        )}
        {renderPreview()}
      </View>

      {/* Тема */}
      <Section title="Тема" colors={colors}>
        <View style={styles.themeRow}>
          {['system', 'light', 'dark'].map((mode) => (
            <TouchableOpacity
              key={mode}
              onPress={() => { hapticTap(); setThemeMode(mode); }}
              style={[
                styles.themeChip,
                {
                  backgroundColor: themeMode === mode ? colors.buttonBg : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: themeMode === mode ? colors.buttonText : colors.text,
                  fontWeight: '600',
                }}
              >
                {mode === 'system' ? 'Система' : mode === 'light' ? 'Светлая' : 'Тёмная'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </Section>

      {/* WPM: пресеты + слайдер */}
      <Section title="Скорость чтения" colors={colors}>
        <View style={styles.presetRow}>
          {PRESETS.map((p) => {
            const active = Math.abs(wpm - p.wpm) < 30;
            return (
              <TouchableOpacity
                key={p.label}
                onPress={() => { hapticTap(); setWpm(p.wpm); }}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? colors.accentSoft : 'transparent',
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.accent : colors.text,
                    fontWeight: '600',
                    fontSize: 13,
                  }}
                >
                  {p.label}
                </Text>
                <Text
                  style={{
                    color: active ? colors.accent : colors.textMuted,
                    fontSize: 11,
                    marginTop: 2,
                  }}
                >
                  {p.wpm}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.sliderHeader}>
          <Text style={[styles.sliderValue, { color: colors.text }]}>
            {wpm} слов/мин
          </Text>
        </View>
        <Slider
          minimumValue={100}
          maximumValue={800}
          step={10}
          value={wpm}
          onValueChange={setWpm}
          minimumTrackTintColor={colors.accent}
          maximumTrackTintColor={colors.border}
          thumbTintColor={colors.accent}
        />
      </Section>

      {/* Размер шрифта */}
      <Section title="Размер слова" colors={colors}>
        <View style={styles.sliderHeader}>
          <Text style={[styles.sliderValue, { color: colors.text }]}>
            {fontSize} px
          </Text>
        </View>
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
      </Section>

      {/* Опорная буква */}
      <Section title="Опорная буква" colors={colors}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <Text style={[styles.switchTitle, { color: colors.text }]}>
              Подсвечивать опорную букву
            </Text>
            <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
              Красная буква — точка, на которой фиксируется взгляд. Это ядро метода RSVP.
            </Text>
          </View>
          <Switch
            value={showFocusLetter}
            onValueChange={(v) => { hapticTap(); setShowFocusLetter(v); }}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor="#fff"
          />
        </View>
      </Section>

      {/* Статистика */}
      {stats && (
        <Section title="Статистика" colors={colors}>
          <StatRow
            colors={colors}
            label="Прочитано слов"
            value={stats.totalWordsRead.toLocaleString('ru')}
          />
          <StatRow
            colors={colors}
            label="Время чтения"
            value={formatDuration(stats.totalReadingTimeMs)}
          />
          <StatRow
            colors={colors}
            label="Сессий"
            value={String(stats.sessions)}
          />
          {stats.totalReadingTimeMs > 60000 && (
            <StatRow
              colors={colors}
              label="Средняя скорость"
              value={`${Math.round(
                stats.totalWordsRead / (stats.totalReadingTimeMs / 60000)
              )} WPM`}
            />
          )}
        </Section>
      )}

      <Text style={[styles.about, { color: colors.textMuted }]}>
        RSVP Reader · открытый проект, вдохновлён rsvpnano.
      </Text>
    </ScrollView>
  );
}

function Section({ title, colors, children }) {
  return (
    <View
      style={[
        styles.section,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
        {title.toUpperCase()}
      </Text>
      {children}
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
    height: 140,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    position: 'relative',
  },
  anchor: {
    position: 'absolute',
    left: '20%', right: '20%', height: 1,
  },
  previewWord: { fontWeight: '500', letterSpacing: 0.5 },

  section: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 11,
    letterSpacing: 1,
    marginBottom: 12,
    fontWeight: '700',
  },
  themeRow: { flexDirection: 'row' },
  themeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    marginHorizontal: 3,
  },

  presetRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    marginHorizontal: 3,
  },

  sliderHeader: {
    marginBottom: 8,
  },
  sliderValue: { fontSize: 16, fontWeight: '700' },

  switchRow: { flexDirection: 'row', alignItems: 'center' },
  switchTitle: { fontSize: 15, fontWeight: '600', marginBottom: 4 },
  switchDesc: { fontSize: 13, lineHeight: 18 },

  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  statLabel: { fontSize: 14 },
  statValue: { fontSize: 15, fontWeight: '600' },

  about: { textAlign: 'center', fontSize: 12, marginTop: 12 },
});
