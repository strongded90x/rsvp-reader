import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeMode } from '../theme/ThemeContext';
import {
  getLibrary,
  setLibrary,
  importBook,
  deleteBook,
  renameBook,
  getProgress,
} from '../storage/library';
import { getLastBookId, estimateRemainingMs, formatDuration } from '../storage/stats';
import { detectFormat, parseBook } from '../parsers';
import { hapticTap, hapticBump } from '../utils/haptics';

export default function LibraryScreen({ navigation }) {
  const { colors, wpm } = useThemeMode();
  const insets = useSafeAreaInsets();

  const [books, setBooks] = useState([]);
  const [progressMap, setProgressMap] = useState({});
  const [lastBookId, setLastBookIdState] = useState(null);
  const [loading, setLoading] = useState(false);

  // Модалки
  const [menuBook, setMenuBook] = useState(null);
  const [renameBookId, setRenameBookId] = useState(null);
  const [renameText, setRenameText] = useState('');

  const refresh = useCallback(async () => {
    const lib = await getLibrary();
    setBooks(lib);
    const map = {};
    for (const b of lib) {
      map[b.id] = await getProgress(b.id);
    }
    setProgressMap(map);
    setLastBookIdState(await getLastBookId());
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const handleAdd = async () => {
    let asset;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      if (!result.assets || result.assets.length === 0) return;
      asset = result.assets[0];
    } catch (e) {
      console.warn('DocumentPicker error', e);
      Alert.alert(
        'Не удалось открыть файл',
        `Системный пикер не отвечает. ${e?.message || ''}`
      );
      return;
    }

    const format = detectFormat(asset.name);
    if (!format) {
      Alert.alert(
        'Неподдерживаемый формат',
        `Файл "${asset.name}" не распознан. Поддерживаются TXT, EPUB, FB2.`
      );
      return;
    }
    if (format === 'pdf') {
      Alert.alert(
        'PDF пока не поддерживается',
        'Сконвертируйте файл в EPUB (например через Calibre) и откройте снова.'
      );
      return;
    }

    setLoading(true);
    let tempBook = null;
    try {
      tempBook = await importBook({
        sourceUri: asset.uri,
        originalName: asset.name,
        format,
        meta: {},
      });
      const parsed = await parseBook(tempBook.localPath, format);
      const lib = await getLibrary();
      const idx = lib.findIndex((b) => b.id === tempBook.id);
      if (idx >= 0) {
        lib[idx] = {
          ...lib[idx],
          title: parsed.title || lib[idx].title,
          author: parsed.author || lib[idx].author,
          wordCount: parsed.words.length,
        };
        await setLibrary(lib);
      }
    } catch (e) {
      console.warn('import/parse error', e);
      Alert.alert(
        'Не удалось прочитать книгу',
        e?.message || 'Файл повреждён или пустой.'
      );
      if (tempBook) {
        try { await deleteBook(tempBook.id); } catch {}
      }
    } finally {
      setLoading(false);
      await refresh();
    }
  };

  const openBook = (book) => {
    hapticTap();
    navigation.navigate('Reader', { book });
  };

  const lastBook = lastBookId ? books.find((b) => b.id === lastBookId) : null;

  const renderBook = ({ item }) => {
    const progress = progressMap[item.id];
    const wordsRead = progress?.wordIndex || 0;
    const percent = item.wordCount > 0
      ? Math.min(100, (wordsRead / item.wordCount) * 100) : 0;
    const wordsLeft = Math.max(0, item.wordCount - wordsRead);
    const remaining = estimateRemainingMs(wordsLeft, wpm);

    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity style={styles.cardContent} onPress={() => openBook(item)} activeOpacity={0.7}>
          <View style={styles.cardRow}>
            <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.badgeText, { color: colors.accent }]}>
                {item.format.toUpperCase()}
              </Text>
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={[styles.author, { color: colors.textMuted }]} numberOfLines={1}>
                {item.author}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {item.wordCount ? `${item.wordCount.toLocaleString('ru')} слов` : '—'}
                {percent > 0 ? `  ·  ${percent.toFixed(0)}%` : ''}
                {wordsLeft > 0 && item.wordCount ? `  ·  ≈ ${formatDuration(remaining)}` : ''}
              </Text>
            </View>
          </View>
          {percent > 0 && (
            <View style={[styles.progressBg, { backgroundColor: colors.border }]}>
              <View style={[styles.progressFg, { width: `${percent}%`, backgroundColor: colors.accent }]} />
            </View>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.menuBtn}
          onPress={() => { hapticTap(); setMenuBook(item); }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={[styles.menuBtnText, { color: colors.textMuted }]}>⋯</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderContinue = () => {
    if (!lastBook) return null;
    const progress = progressMap[lastBook.id];
    const wordsRead = progress?.wordIndex || 0;
    const percent = lastBook.wordCount > 0
      ? Math.min(100, (wordsRead / lastBook.wordCount) * 100) : 0;
    const wordsLeft = Math.max(0, lastBook.wordCount - wordsRead);
    const remaining = estimateRemainingMs(wordsLeft, wpm);
    return (
      <TouchableOpacity
        onPress={() => openBook(lastBook)}
        activeOpacity={0.85}
        style={[styles.continueCard, { backgroundColor: colors.buttonBg }]}
      >
        <Text style={[styles.continueLabel, { color: colors.buttonText, opacity: 0.7 }]}>
          ПРОДОЛЖИТЬ ЧТЕНИЕ
        </Text>
        <Text style={[styles.continueTitle, { color: colors.buttonText }]} numberOfLines={1}>
          {lastBook.title}
        </Text>
        <Text style={[styles.continueMeta, { color: colors.buttonText, opacity: 0.7 }]}>
          {percent.toFixed(0)}%
          {wordsLeft > 0 ? `  ·  ≈ ${formatDuration(remaining)} до конца` : '  ·  завершено'}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: 8 }]}>
      {books.length === 0 && !loading && (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>📖</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Библиотека пуста</Text>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            Добавьте книгу в формате TXT, EPUB или FB2, чтобы начать читать.
          </Text>
          <TouchableOpacity
            onPress={() => { hapticBump(); handleAdd(); }}
            style={[styles.emptyBtn, { backgroundColor: colors.buttonBg }]}
          >
            <Text style={[styles.emptyBtnText, { color: colors.buttonText }]}>
              + Добавить книгу
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={books}
        keyExtractor={(b) => b.id}
        renderItem={renderBook}
        ListHeaderComponent={renderContinue}
        contentContainerStyle={{ padding: 16, paddingBottom: 96 + insets.bottom }}
      />

      {loading && (
        <View style={[styles.loader, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.text, marginTop: 8 }}>Импортируем книгу…</Text>
        </View>
      )}

      {/* FAB "+" — всегда виден, не только когда есть книги */}
      <TouchableOpacity
        onPress={() => { hapticBump(); handleAdd(); }}
        style={[
          styles.fab,
          { backgroundColor: colors.buttonBg, bottom: 24 + insets.bottom },
        ]}
        disabled={loading}
      >
        <Text style={[styles.fabText, { color: colors.buttonText }]}>＋</Text>
      </TouchableOpacity>

      {/* Шестерёнка */}
      <TouchableOpacity
        onPress={() => { hapticTap(); navigation.navigate('Settings'); }}
        style={[
          styles.settingsBtn,
          { backgroundColor: colors.surface, borderColor: colors.border, bottom: 96 + insets.bottom },
        ]}
      >
        <Text style={[styles.settingsBtnText, { color: colors.text }]}>⚙</Text>
      </TouchableOpacity>

      {/* Меню книги */}
      <Modal visible={!!menuBook} transparent animationType="fade" onRequestClose={() => setMenuBook(null)}>
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setMenuBook(null)}>
          <View style={[styles.menuSheet, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, 16) }]}>
            {menuBook && (
              <>
                <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={1}>
                  {menuBook.title}
                </Text>
                <MenuItem colors={colors} label="📖  Открыть"
                  onPress={() => { const b = menuBook; setMenuBook(null); openBook(b); }} />
                <MenuItem colors={colors} label="✏️  Переименовать"
                  onPress={() => {
                    setRenameBookId(menuBook.id);
                    setRenameText(menuBook.title);
                    setMenuBook(null);
                  }} />
                <MenuItem colors={colors} label="🗑  Удалить" danger
                  onPress={() => {
                    const b = menuBook;
                    setMenuBook(null);
                    Alert.alert('Удалить книгу?', `«${b.title}» будет удалена.`, [
                      { text: 'Отмена', style: 'cancel' },
                      { text: 'Удалить', style: 'destructive',
                        onPress: async () => { await deleteBook(b.id); await refresh(); } },
                    ]);
                  }} />
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Модалка переименования */}
      <Modal visible={!!renameBookId} transparent animationType="fade" onRequestClose={() => setRenameBookId(null)}>
        <View style={styles.modalBg}>
          <View style={[styles.renameSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.renameTitle, { color: colors.text }]}>Новое название</Text>
            <TextInput
              value={renameText}
              onChangeText={setRenameText}
              autoFocus
              style={[styles.renameInput, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.renameRow}>
              <TouchableOpacity onPress={() => setRenameBookId(null)} style={[styles.renameBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  await renameBook(renameBookId, renameText);
                  setRenameBookId(null);
                  refresh();
                }}
                style={[styles.renameBtn, { backgroundColor: colors.buttonBg, borderColor: colors.buttonBg }]}
              >
                <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Сохранить</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MenuItem({ colors, label, onPress, danger }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.menuItem}>
      <Text style={{ color: danger ? '#E53935' : colors.text, fontSize: 16, fontWeight: '500' }}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: 24, paddingTop: 80 },
  emptyEmoji: { fontSize: 64, marginBottom: 12 },
  emptyTitle: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  emptyText: { fontSize: 15, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  emptyBtn: { paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14 },
  emptyBtnText: { fontSize: 16, fontWeight: '600' },

  continueCard: { borderRadius: 14, padding: 16, marginBottom: 16 },
  continueLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginBottom: 6 },
  continueTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  continueMeta: { fontSize: 13 },

  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center' },
  cardContent: { flex: 1 },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, marginRight: 12 },
  badgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  cardBody: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  author: { fontSize: 13, marginTop: 2 },
  meta: { fontSize: 12, marginTop: 4 },
  progressBg: { height: 3, borderRadius: 2, marginTop: 10, overflow: 'hidden' },
  progressFg: { height: '100%' },
  menuBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  menuBtnText: { fontSize: 26, fontWeight: '600', lineHeight: 26 },

  fab: {
    position: 'absolute', right: 20,
    width: 60, height: 60, borderRadius: 30,
    alignItems: 'center', justifyContent: 'center',
    elevation: 4, shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
  fabText: { fontSize: 32, lineHeight: 34, fontWeight: '300' },

  settingsBtn: {
    position: 'absolute', right: 20,
    width: 44, height: 44, borderRadius: 22,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  settingsBtnText: { fontSize: 20 },

  loader: {
    position: 'absolute', top: '40%', alignSelf: 'center',
    padding: 20, borderRadius: 12, borderWidth: 1, alignItems: 'center',
  },

  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  menuSheet: {
    borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1,
    paddingTop: 8, paddingHorizontal: 8,
  },
  menuTitle: { fontSize: 14, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 12, opacity: 0.6 },
  menuItem: { paddingHorizontal: 16, paddingVertical: 16, borderRadius: 10 },

  renameSheet: {
    margin: 24, marginTop: 'auto', marginBottom: 'auto',
    borderRadius: 16, borderWidth: 1, padding: 20,
  },
  renameTitle: { fontSize: 16, fontWeight: '600', marginBottom: 12 },
  renameInput: {
    borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 15, marginBottom: 16,
  },
  renameRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  renameBtn: {
    paddingHorizontal: 18, paddingVertical: 10,
    borderRadius: 10, borderWidth: 1, marginLeft: 8,
  },
});
