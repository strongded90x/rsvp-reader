import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  TextInput,
  Linking,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useFocusEffect, StackActions } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeMode } from '../theme/ThemeContext';
import {
  getLibrary,
  importBookFromUri,
  importBookFromText,
  importBookFromUrl,
  ensureWelcomeBook,
  deleteBook,
  renameBook,
  getProgress,
} from '../storage/library';
import {
  getLastBookId,
  estimateRemainingMs,
  formatDuration,
  formatNumber,
  getStats,
  dayKey,
  readingStreak,
} from '../storage/stats';
import BookCover from '../components/BookCover';
import bandAPI from '../band/native';
import { SUPPORTED_LABEL } from '../parsers';
import { WELCOME_TITLE, WELCOME_AUTHOR, WELCOME_TEXT } from '../content/welcome';
import { hapticTap, hapticBump, hapticSuccess } from '../utils/haptics';
import { notify, confirm } from '../utils/dialogs';

// URI, пришедшие через «Открыть с помощью», обрабатываем ровно один раз
const handledUris = new Set();

export default function LibraryScreen({ navigation }) {
  const { colors, wpm, settings } = useThemeMode();
  const insets = useSafeAreaInsets();

  const [books, setBooks] = useState([]);
  const [progressMap, setProgressMap] = useState({});
  const [lastBookId, setLastBookIdState] = useState(null);
  const [busy, setBusy] = useState(null); // текст индикатора или null
  const [query, setQuery] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlText, setUrlText] = useState('');
  const [today, setToday] = useState({ words: 0, streak: 0 });
  const [menuBook, setMenuBook] = useState(null);
  const [renameBookId, setRenameBookId] = useState(null);
  const [renameText, setRenameText] = useState('');

  const refresh = useCallback(async () => {
    const lib = await getLibrary();
    setBooks(lib);
    const map = {};
    for (const b of lib) map[b.id] = await getProgress(b.id);
    setProgressMap(map);
    setLastBookIdState(await getLastBookId());
    const st = await getStats();
    setToday({ words: st.daily?.[dayKey()]?.words || 0, streak: readingStreak(st.daily || {}) });
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  // Первый запуск — кладём книгу-инструкцию
  useEffect(() => {
    ensureWelcomeBook({ title: WELCOME_TITLE, author: WELCOME_AUTHOR, text: WELCOME_TEXT })
      .then((b) => b && refresh())
      .catch((e) => console.warn('welcome book failed', e));
  }, [refresh]);

  // band: true — экран чтения сразу продолжит книгу на браслете с сохранённого места
  const openBook = useCallback(
    (book, band = false) => {
      hapticTap();
      navigation.navigate('Reader', band ? { book, band: true } : { book });
    },
    [navigation]
  );
  const bandOn = !!(settings.bandEnabled && bandAPI);

  const runImport = useCallback(
    async (label, fn, { open = false } = {}) => {
      setBusy(label);
      try {
        const book = await fn();
        hapticSuccess();
        await refresh();
        if (open && book) {
          navigation.dispatch(StackActions.popToTop());
          navigation.navigate('Reader', { book });
        }
        return book;
      } catch (e) {
        console.warn('import error', e);
        notify('Не удалось открыть книгу', e?.message || 'Файл повреждён или пустой.');
        return null;
      } finally {
        setBusy(null);
      }
    },
    [refresh, navigation]
  );

  // «Открыть с помощью → RSVP Reader» из файлового менеджера / Telegram
  const pendingUriRef = useRef(null);
  const handleIncoming = useCallback(
    (url) => {
      if (!url || handledUris.has(url)) return;
      if (!/^(content|file):\/\//i.test(url)) return;
      handledUris.add(url);
      let name = '';
      try {
        name = decodeURIComponent(url.split('/').pop() || '');
      } catch {}
      if (!/\.\w{2,5}$/.test(name)) name = '';
      runImport('Открываем файл…', () => importBookFromUri(url, name), { open: true });
    },
    [runImport]
  );
  pendingUriRef.current = handleIncoming;

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    Linking.getInitialURL()
      .then((u) => pendingUriRef.current(u))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => pendingUriRef.current(e.url));
    return () => sub.remove();
  }, []);

  const pickFile = async () => {
    setAddOpen(false);
    let asset;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      asset = result.assets[0];
    } catch (e) {
      notify('Не удалось открыть файл', `Системный выбор файлов не отвечает. ${e?.message || ''}`);
      return;
    }
    const big = (asset.size || 0) > 8 * 1024 * 1024;
    runImport(big ? 'Большой файл, это займёт время…' : 'Импортируем книгу…', () =>
      importBookFromUri(asset.uri, asset.name, { onStage: big ? undefined : setBusy })
    );
  };

  const openUrl = async (raw) => {
    setUrlOpen(false);
    const book = await runImport('Загружаем страницу…', () => importBookFromUrl(raw, { onStage: setBusy }));
    if (book) {
      setUrlText('');
      openBook(book);
    }
  };

  const savePasted = async () => {
    const text = pasteText.trim();
    // Вставили ссылку — значит, хотят статью
    if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/i.test(text) && /^https?:|^www\./i.test(text)) {
      setPasteOpen(false);
      setPasteText('');
      openUrl(text);
      return;
    }
    if (text.split(/\s+/).length < 3) {
      notify('Слишком мало текста', 'Вставьте хотя бы пару предложений.');
      return;
    }
    setPasteOpen(false);
    const book = await runImport('Сохраняем текст…', () => importBookFromText(pasteTitle, text));
    if (book) {
      setPasteText('');
      setPasteTitle('');
      openBook(book);
    }
  };

  const lastBook =
    (lastBookId && books.find((b) => b.id === lastBookId)) ||
    books.filter((b) => b.lastOpenedAt).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0] ||
    null;
  const q = query.trim().toLowerCase();
  const visible = q
    ? books.filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(q))
    : books;

  const bookStats = (book) => {
    const p = progressMap[book.id];
    const read = p?.wordIndex || 0;
    const percent = p?.finished ? 100 : book.wordCount > 0 ? Math.min(100, ((read + 1) / book.wordCount) * 100) : 0;
    const left = p?.finished ? 0 : Math.max(0, book.wordCount - read);
    return { percent: read > 0 || p?.finished ? percent : 0, left, finished: !!p?.finished };
  };

  const renderBook = ({ item }) => {
    const { percent, left, finished } = bookStats(item);
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity style={styles.cardContent} onPress={() => openBook(item)} activeOpacity={0.7}>
          <View style={styles.cardRow}>
            <View style={styles.coverWrap}>
              <BookCover book={item} />
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={[styles.author, { color: colors.textMuted }]} numberOfLines={1}>
                {item.author}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {item.wordCount ? `${formatNumber(item.wordCount)} слов` : '—'}
                {finished ? '  ·  ✓ прочитана' : percent > 0 ? `  ·  ${percent.toFixed(0)}%` : ''}
                {!finished && left > 0 && item.wordCount
                  ? `  ·  ≈ ${formatDuration(estimateRemainingMs(left, wpm))}`
                  : ''}
              </Text>
            </View>
          </View>
          {percent > 0 && (
            <View style={[styles.progressBg, { backgroundColor: colors.border }]}>
              <View style={[styles.progressFg, { width: `${percent}%`, backgroundColor: colors.accent }]} />
            </View>
          )}
        </TouchableOpacity>
        {bandOn && (
          <TouchableOpacity
            style={styles.bandBtn}
            onPress={() => openBook(item, true)}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 0 }}
            accessibilityLabel="Читать на браслете"
          >
            <Text style={styles.bandBtnText}>⌚</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.menuBtn}
          onPress={() => {
            hapticTap();
            setMenuBook(item);
          }}
          // рядом кнопка ⌚: не залезаем на неё зоной нажатия
          hitSlop={{ top: 10, bottom: 10, left: bandOn ? 0 : 10, right: 10 }}
          accessibilityLabel="Действия с книгой"
        >
          <Text style={[styles.menuBtnText, { color: colors.textMuted }]}>⋯</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const goal = settings.dailyGoal || 0;
  const renderHeader = () => (
    <View>
      {goal > 0 && !q && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigation.navigate('Settings')}
          style={[styles.goalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <View style={styles.goalRow}>
            <Text style={[styles.goalText, { color: colors.text }]}>
              {today.words >= goal ? '🎯 Цель на сегодня выполнена' : 'Сегодня'}
            </Text>
            <Text style={[styles.goalNums, { color: colors.textMuted }]}>
              {formatNumber(today.words)} / {formatNumber(goal)} слов{today.streak ? `  ·  🔥 ${today.streak}` : ''}
            </Text>
          </View>
          <View style={[styles.progressBg, { backgroundColor: colors.border, marginTop: 8 }]}>
            <View
              style={[
                styles.progressFg,
                { width: `${Math.min(100, (today.words / goal) * 100)}%`, backgroundColor: colors.accent },
              ]}
            />
          </View>
        </TouchableOpacity>
      )}
      {lastBook && !q && books.length > 1 && (() => {
        const { percent, left, finished } = bookStats(lastBook);
        return (
          <TouchableOpacity
            onPress={() => openBook(lastBook)}
            activeOpacity={0.85}
            style={[styles.continueCard, { backgroundColor: colors.buttonBg }]}
          >
            <Text style={[styles.continueLabel, { color: colors.buttonText }]}>ПРОДОЛЖИТЬ ЧТЕНИЕ</Text>
            <Text style={[styles.continueTitle, { color: colors.buttonText }]} numberOfLines={1}>
              {lastBook.title}
            </Text>
            <Text style={[styles.continueMeta, { color: colors.buttonText }]}>
              {finished
                ? 'прочитана ✓'
                : `${percent.toFixed(0)}%  ·  ≈ ${formatDuration(estimateRemainingMs(left, wpm))} до конца`}
            </Text>
            <View style={[styles.continueBar, { backgroundColor: colors.buttonText + '33' }]}>
              <View style={{ width: `${percent}%`, height: '100%', backgroundColor: colors.accent }} />
            </View>
            {bandOn && (
              <TouchableOpacity
                onPress={() => openBook(lastBook, true)}
                style={[styles.continueBand, { borderColor: colors.buttonText + '55' }]}
                accessibilityLabel="Продолжить на браслете"
              >
                <Text style={[styles.continueBandText, { color: colors.buttonText }]}>⌚  Продолжить на браслете</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        );
      })()}
      {books.length > 4 && (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Поиск по названию или автору"
          placeholderTextColor={colors.textMuted}
          style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}
        />
      )}
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {books.length === 0 && !busy ? (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>📖</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Библиотека пуста</Text>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            Добавьте книгу ({SUPPORTED_LABEL}) или вставьте любой текст.
          </Text>
          <TouchableOpacity
            onPress={() => {
              hapticBump();
              setAddOpen(true);
            }}
            style={[styles.emptyBtn, { backgroundColor: colors.buttonBg }]}
          >
            <Text style={[styles.emptyBtnText, { color: colors.buttonText }]}>+ Добавить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(b) => b.id}
          renderItem={renderBook}
          ListHeaderComponent={renderHeader()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 110 + insets.bottom }}
          ListEmptyComponent={
            q ? <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 24 }}>Ничего не нашлось</Text> : null
          }
        />
      )}

      {busy && (
        <View style={[styles.loader, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ color: colors.text, marginTop: 8 }}>{busy}</Text>
        </View>
      )}

      {/* Плавающие кнопки */}
      <TouchableOpacity
        onPress={() => {
          hapticTap();
          navigation.navigate('Settings');
        }}
        style={[
          styles.settingsBtn,
          { backgroundColor: colors.surface, borderColor: colors.border, bottom: 32 + insets.bottom },
        ]}
        accessibilityLabel="Настройки и статистика"
      >
        <Text style={[styles.settingsBtnText, { color: colors.text }]}>⚙</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => {
          hapticBump();
          setAddOpen(true);
        }}
        style={[styles.fab, { backgroundColor: colors.buttonBg, bottom: 24 + insets.bottom }]}
        disabled={!!busy}
        accessibilityLabel="Добавить книгу"
      >
        <Text style={[styles.fabText, { color: colors.buttonText }]}>＋</Text>
      </TouchableOpacity>

      {/* Меню добавления */}
      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} colors={colors} insets={insets}>
        <Text style={[styles.menuTitle, { color: colors.text }]}>Добавить</Text>
        <MenuItem colors={colors} label="📄  Файл с устройства" hint={SUPPORTED_LABEL} onPress={pickFile} />
        <MenuItem
          colors={colors}
          label="🔗  Статья по ссылке"
          hint="Вставьте адрес страницы — текст статьи загрузится сам"
          onPress={() => {
            setAddOpen(false);
            setUrlOpen(true);
          }}
        />
        <MenuItem
          colors={colors}
          label="📋  Вставить текст"
          hint="Статья, письмо, конспект — что угодно"
          onPress={() => {
            setAddOpen(false);
            setPasteOpen(true);
          }}
        />
        {Platform.OS === 'android' && (
          <Text style={[styles.tip, { color: colors.textMuted }]}>
            Совет: в Telegram или файловом менеджере выберите «Открыть с помощью» → RSVP Reader.
          </Text>
        )}
      </Sheet>

      {/* Меню книги */}
      <Sheet visible={!!menuBook} onClose={() => setMenuBook(null)} colors={colors} insets={insets}>
        {menuBook && (
          <>
            <Text style={[styles.menuTitle, { color: colors.textMuted }]} numberOfLines={1}>
              {menuBook.title}
            </Text>
            <MenuItem
              colors={colors}
              label="📖  Открыть"
              onPress={() => {
                const b = menuBook;
                setMenuBook(null);
                openBook(b);
              }}
            />
            {bandOn && (
              <MenuItem
                colors={colors}
                label="⌚  Читать на браслете"
                onPress={() => {
                  const b = menuBook;
                  setMenuBook(null);
                  openBook(b, true);
                }}
              />
            )}
            <MenuItem
              colors={colors}
              label="✏️  Переименовать"
              onPress={() => {
                setRenameBookId(menuBook.id);
                setRenameText(menuBook.title);
                setMenuBook(null);
              }}
            />
            <MenuItem
              colors={colors}
              label="🗑  Удалить"
              danger
              onPress={() => {
                const b = menuBook;
                setMenuBook(null);
                confirm('Удалить книгу?', `«${b.title}» и прогресс чтения будут удалены.`, 'Удалить', async () => {
                  await deleteBook(b.id);
                  await refresh();
                });
              }}
            />
          </>
        )}
      </Sheet>

      {/* Статья по ссылке */}
      <Modal visible={urlOpen} transparent animationType="fade" onRequestClose={() => setUrlOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.centerBg}>
          <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Статья по ссылке</Text>
            <TextInput
              value={urlText}
              onChangeText={setUrlText}
              placeholder="https://…"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              autoFocus
              onSubmitEditing={() => urlText.trim() && openUrl(urlText)}
              style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 12, lineHeight: 17 }}>
              Подойдут статьи, блоги, новости, Википедия, а также прямые ссылки на PDF, EPUB и FB2.
            </Text>
            <View style={styles.dialogRow}>
              <TouchableOpacity onPress={() => setUrlOpen(false)} style={[styles.dialogBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => urlText.trim() && openUrl(urlText)}
                style={[styles.dialogBtn, { backgroundColor: colors.buttonBg, borderColor: colors.buttonBg }]}
              >
                <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Загрузить</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Вставка текста */}
      <Modal visible={pasteOpen} transparent animationType="fade" onRequestClose={() => setPasteOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.centerBg}>
          <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Вставить текст</Text>
            <TextInput
              value={pasteTitle}
              onChangeText={setPasteTitle}
              placeholder="Название (необязательно)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <TextInput
              value={pasteText}
              onChangeText={setPasteText}
              placeholder="Долгое нажатие → Вставить"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              style={[
                styles.input,
                styles.textArea,
                { color: colors.text, backgroundColor: colors.background, borderColor: colors.border },
              ]}
            />
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 12 }}>
              {pasteText.trim() ? `${formatNumber(pasteText.trim().split(/\s+/).length)} слов` : ' '}
            </Text>
            <View style={styles.dialogRow}>
              <TouchableOpacity onPress={() => setPasteOpen(false)} style={[styles.dialogBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={savePasted}
                style={[styles.dialogBtn, { backgroundColor: colors.buttonBg, borderColor: colors.buttonBg }]}
              >
                <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Читать</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Переименование */}
      <Modal visible={!!renameBookId} transparent animationType="fade" onRequestClose={() => setRenameBookId(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.centerBg}>
          <View style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Новое название</Text>
            <TextInput
              value={renameText}
              onChangeText={setRenameText}
              autoFocus
              style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <View style={styles.dialogRow}>
              <TouchableOpacity onPress={() => setRenameBookId(null)} style={[styles.dialogBtn, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  await renameBook(renameBookId, renameText);
                  setRenameBookId(null);
                  refresh();
                }}
                style={[styles.dialogBtn, { backgroundColor: colors.buttonBg, borderColor: colors.buttonBg }]}
              >
                <Text style={{ color: colors.buttonText, fontWeight: '600' }}>Сохранить</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function Sheet({ visible, onClose, colors, insets, children }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.menuSheet,
            { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          {children}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

function MenuItem({ colors, label, hint, onPress, danger }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.menuItem}>
      <Text style={{ color: danger ? colors.danger : colors.text, fontSize: 16, fontWeight: '500' }}>{label}</Text>
      {hint ? <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2, marginLeft: 30 }}>{hint}</Text> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyEmoji: { fontSize: 64, marginBottom: 12 },
  emptyTitle: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  emptyText: { fontSize: 15, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  emptyBtn: { paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14 },
  emptyBtnText: { fontSize: 16, fontWeight: '600' },

  continueCard: { borderRadius: 16, padding: 16, marginBottom: 16 },
  continueLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginBottom: 6, opacity: 0.7 },
  continueTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  continueMeta: { fontSize: 13, opacity: 0.75 },
  continueBar: { height: 3, borderRadius: 2, marginTop: 12, overflow: 'hidden' },

  search: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, marginBottom: 12 },

  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center' },
  cardContent: { flex: 1 },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  coverWrap: { marginRight: 12 },
  goalCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  goalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  goalText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  goalNums: { fontSize: 12 },
  cardBody: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  author: { fontSize: 13, marginTop: 2 },
  meta: { fontSize: 12, marginTop: 4 },
  progressBg: { height: 3, borderRadius: 2, marginTop: 10, overflow: 'hidden' },
  progressFg: { height: '100%' },
  menuBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  bandBtn: { paddingLeft: 10, paddingRight: 4, paddingVertical: 8, marginRight: 4 },
  bandBtnText: { fontSize: 22, lineHeight: 26 },
  continueBand: { marginTop: 12, borderWidth: 1, borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  continueBandText: { fontSize: 14, fontWeight: '600' },
  menuBtnText: { fontSize: 26, fontWeight: '600', lineHeight: 26 },

  fab: {
    position: 'absolute',
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: { fontSize: 32, lineHeight: 36, fontWeight: '300' },
  settingsBtn: {
    position: 'absolute',
    right: 92,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsBtnText: { fontSize: 20 },

  loader: {
    position: 'absolute',
    top: '40%',
    alignSelf: 'center',
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    maxWidth: 280,
  },

  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  centerBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  menuSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, paddingTop: 8, paddingHorizontal: 8 },
  menuTitle: { fontSize: 14, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 12 },
  menuItem: { paddingHorizontal: 16, paddingVertical: 14, borderRadius: 10 },
  tip: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8, lineHeight: 17 },

  dialog: { margin: 20, borderRadius: 16, borderWidth: 1, padding: 20 },
  dialogTitle: { fontSize: 17, fontWeight: '600', marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 12 },
  textArea: { height: 200 },
  dialogRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  dialogBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, borderWidth: 1, marginLeft: 8 },
});
