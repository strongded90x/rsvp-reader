<div align="center">
  <img src="assets/icon.png" width="120" alt="RSVP Reader logo" />

  <h1>RSVP Reader</h1>

  <p><b>Читайте книги в 2–3 раза быстрее</b><br/>
  Слова показываются по одному в центре экрана, с подсветкой опорной буквы.</p>

  <p>
    <a href="#русский">🇷🇺 Русский</a> &nbsp;·&nbsp;
    <a href="#english">🇬🇧 English</a>
  </p>

  <p>
    <img alt="Expo SDK" src="https://img.shields.io/badge/Expo-SDK%2054-000020?logo=expo" />
    <img alt="React Native" src="https://img.shields.io/badge/React%20Native-0.81-61DAFB?logo=react" />
    <img alt="Platform" src="https://img.shields.io/badge/platform-Android%20%7C%20iOS-lightgrey" />
    <img alt="License" src="https://img.shields.io/badge/license-MIT-green" />
  </p>
</div>

---

## Русский

<table>
  <tr>
    <td><img src="docs/library.png" alt="Library" width="240" /></td>
    <td><img src="docs/reader.png" alt="Reader" width="240" /></td>
    <td><img src="docs/settings.png" alt="Settings" width="240" /></td>
  </tr>
  <tr>
    <td align="center"><b>Библиотека</b></td>
    <td align="center"><b>Читалка</b></td>
    <td align="center"><b>Настройки</b></td>
  </tr>
</table>

### Что такое RSVP

**RSVP** (Rapid Serial Visual Presentation) — метод чтения, при котором слова показываются по одному в одной и той же точке экрана. Глаз не двигается по строкам — это и есть основной источник усталости при обычном чтении. Скорость поднимается с привычных 200–250 WPM до 400–600 WPM без потери понимания.

Красная буква в центре каждого слова — **точка фиксации взгляда**. Якорные линии сверху и снизу помогают её находить. Это не выдумка — методика основана на исследованиях Spritz Inc., и в её основе — то, как устроена работа сетчатки человеческого глаза.

Проект вдохновлён [rsvpnano](https://github.com/ionutdecebal/rsvpnano) — миниатюрным железным reader-устройством на ESP32.

### Возможности

- 📖 **Форматы:** TXT, EPUB, FB2 (PDF — в планах)
- ⚡ **RSVP-чтение** с подсветкой опорной буквы и якорными линиями
- 🎯 **Умный тайминг:** длинные слова и конец предложения чуть длиннее — даёт паузу-вдох
- 🎚️ **Скорость от 100 до 800 WPM** + 4 пресета (Медленно / Комфорт / Быстро / Спринт)
- 📊 **Прогресс по каждой книге** с автосохранением и оценкой времени до конца
- 📚 **Библиотека** с возможностью переименовать или удалить книгу
- 🌓 **Темы:** светлая / тёмная / как в системе
- 🤚 **Жесты:** свайп влево/вправо — ±10 слов, вверх/вниз — переход по абзацам, тап — пуск/пауза
- 🔢 **Отсчёт 3-2-1** перед стартом, чтобы глаз успел занять позицию
- 💡 **Экран не гаснет** во время чтения, пауза при сворачивании
- 📈 **Статистика:** сколько слов прочитано, время чтения, средняя скорость
- 📳 **Тактильный отклик** на ключевых действиях

### Запуск проекта

#### Что нужно

- **Node.js 20+** ([скачать](https://nodejs.org/))
- **Expo Go** на телефоне (бесплатно в App Store / Google Play) — для разработки
- **Аккаунт на [expo.dev](https://expo.dev)** — для сборки APK/IPA через EAS

#### Установка

```bash
git clone https://github.com/<ВАШ-USERNAME>/rsvp-reader.git
cd rsvp-reader
npm install
npx expo start
```

В терминале появится QR-код. Откройте Expo Go на телефоне → отсканируйте → приложение запустится.

> ⚠️ Телефон и компьютер должны быть в одной Wi-Fi сети. Если не подключается — попробуйте `npx expo start --tunnel`.

#### Сборка APK для Android

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

Через ~15 минут на email придёт ссылка на готовый `.apk`. Установите на телефон, разрешив установку из неизвестных источников.

#### Сборка для iOS

Требуется Apple Developer аккаунт ($99/год):

```bash
eas build --platform ios --profile preview
```

### Структура проекта

```
rsvp-reader/
├── App.js                       # Точка входа: навигация + тема
├── app.json                     # Конфиг Expo (имя, иконка, package)
├── eas.json                     # Конфиг EAS Build
├── assets/                      # Иконки приложения и splash
├── docs/                        # Скриншоты для README
└── src/
    ├── screens/
    │   ├── LibraryScreen.js     # Список книг + импорт
    │   ├── ReaderScreen.js      # RSVP-читалка
    │   └── SettingsScreen.js    # Тема, WPM, шрифт, статистика
    ├── parsers/
    │   ├── index.js             # Диспетчер по расширению
    │   ├── txt.js               # Парсер TXT
    │   ├── epub.js              # Парсер EPUB (JSZip + HTML)
    │   ├── fb2.js               # Парсер FB2 (XML)
    │   ├── pdf.js               # Заглушка для PDF
    │   └── utils.js             # textToWords, readTextFile
    ├── storage/
    │   ├── library.js           # Книги + прогресс чтения
    │   ├── settings.js          # Настройки приложения
    │   └── stats.js             # Статистика чтения
    ├── theme/
    │   └── ThemeContext.js      # Светлая / тёмная тема
    └── utils/
        ├── rsvp.js              # Опорная буква + тайминг слов
        ├── haptics.js           # Тактильный отклик
        └── useSwipe.js          # Хук для жестов
```

### Стек

- **Expo SDK 54** + **React Native 0.81**
- **@react-navigation/native-stack** — навигация
- **expo-document-picker** + **expo-file-system** — импорт и хранение книг
- **jszip** — распаковка EPUB
- **fast-xml-parser** — разбор FB2 и OPF
- **expo-haptics** + **expo-keep-awake** — UX-плюшки

### Про PDF

PDF — это формат вёрстки, не текста. Извлечение требует pdfjs-dist, у которого сложности с React Native (нет DOMParser, нет Buffer). Решение в планах через WebView-мост.

**Обходной путь сейчас:** конвертируйте PDF в EPUB через [Calibre](https://calibre-ebook.com/) (бесплатно, 30 секунд). EPUB читается прекрасно.

### Где хранятся данные

- **Книги:** `FileSystem.documentDirectory + 'books/'` — sandbox приложения
- **Прогресс и настройки:** `AsyncStorage` (ключи `@rsvp:*`)
- **Облако:** не используется. Всё на устройстве.

### Лицензия

MIT — делайте форки, присылайте PR, используйте в своих проектах.

---

## English

<table>
  <tr>
    <td><img src="docs/library.png" alt="Library" width="240" /></td>
    <td><img src="docs/reader.png" alt="Reader" width="240" /></td>
    <td><img src="docs/settings.png" alt="Settings" width="240" /></td>
  </tr>
  <tr>
    <td align="center"><b>Library</b></td>
    <td align="center"><b>Reader</b></td>
    <td align="center"><b>Settings</b></td>
  </tr>
</table>

### What is RSVP

**RSVP** (Rapid Serial Visual Presentation) is a reading method where words are displayed one at a time in the same screen position. The eye doesn't move along lines — that's the main source of fatigue in regular reading. Speed goes up from typical 200–250 WPM to 400–600 WPM without losing comprehension.

The red letter in each word is the **fixation point**. Anchor lines above and below help locate it. The technique is based on research by Spritz Inc. and reflects how the human retina actually works.

Inspired by [rsvpnano](https://github.com/ionutdecebal/rsvpnano) — a miniature ESP32-based hardware RSVP reader.

### Features

- 📖 **Formats:** TXT, EPUB, FB2 (PDF coming later)
- ⚡ **RSVP reading** with focus letter highlighting and anchor lines
- 🎯 **Smart timing:** longer pauses on long words and at sentence/paragraph ends
- 🎚️ **Speed: 100–800 WPM** + 4 presets (Slow / Comfort / Fast / Sprint)
- 📊 **Per-book progress** with autosave and time-to-finish estimate
- 📚 **Library** with rename and delete
- 🌓 **Themes:** light / dark / system
- 🤚 **Gestures:** swipe left/right — ±10 words, up/down — paragraphs, tap — play/pause
- 🔢 **3-2-1 countdown** before start so your eye can find the focus point
- 💡 **Screen stays awake** while reading, auto-pauses on backgrounding
- 📈 **Stats:** words read, reading time, average speed
- 📳 **Haptic feedback** on key actions

### Getting started

#### Requirements

- **Node.js 20+** ([download](https://nodejs.org/))
- **Expo Go** on your phone (free on App Store / Google Play) — for development
- **Account on [expo.dev](https://expo.dev)** — for building APK/IPA via EAS

#### Install

```bash
git clone https://github.com/<YOUR-USERNAME>/rsvp-reader.git
cd rsvp-reader
npm install
npx expo start
```

A QR code appears in the terminal. Open Expo Go on your phone, scan it, and the app will launch.

> ⚠️ Phone and computer must be on the same Wi-Fi. If they don't connect, try `npx expo start --tunnel`.

#### Build Android APK

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

After ~15 minutes you'll get an email with the `.apk` link. Install on your phone (allow installs from unknown sources).

#### Build iOS

Requires an Apple Developer account ($99/year):

```bash
eas build --platform ios --profile preview
```

### Project structure

See the Russian section above — the file layout is the same.

### Tech stack

- **Expo SDK 54** + **React Native 0.81**
- **@react-navigation/native-stack** — navigation
- **expo-document-picker** + **expo-file-system** — file import and storage
- **jszip** — EPUB unpacking
- **fast-xml-parser** — FB2 and EPUB OPF parsing
- **expo-haptics** + **expo-keep-awake** — UX polish

### About PDF

PDF is a layout format, not a text format. Extraction requires pdfjs-dist, which has issues on React Native (no DOMParser, no Buffer). A WebView-bridge solution is planned.

**Workaround for now:** convert PDFs to EPUB via [Calibre](https://calibre-ebook.com/) (free, 30 seconds). EPUB reads perfectly.

### Where data is stored

- **Book files:** `FileSystem.documentDirectory + 'books/'` — app sandbox
- **Progress and settings:** `AsyncStorage` (keys `@rsvp:*`)
- **Cloud:** none. Everything stays on-device.

### License

MIT — fork it, send PRs, use it in your own projects.

---

<div align="center">
  <p>Built with ❤️ for slow readers who want to read more</p>
</div>
