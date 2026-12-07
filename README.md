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

- 📖 **Форматы:** TXT, EPUB, FB2, FB2.ZIP, PDF (с текстовым слоем) — всё разбирается на чистом JS, без нативных модулей
- 🔤 **Кодировки:** UTF-8, UTF-16, windows-1251, KOI8-R — старые русские TXT/FB2 открываются без «кракозябр»
- 📋 **Вставка текста** — статья, письмо, конспект прямо из буфера обмена
- 🔗 **Статьи по ссылке** — вставьте адрес страницы: приложение скачает её и вытащит основной текст (как «режим чтения»), прямые ссылки на PDF/EPUB/FB2 тоже работают
- 🖼 **Обложки** из EPUB и FB2, для остальных — цветная плашка с инициалами
- 🔠 **По 1–3 слова за раз** — фразы не перескакивают через конец предложения
- 🏋 **Тренировка скорости:** каждую минуту чтения +10 слов/мин
- 🎯 **Цель на день** с прогрессом прямо в библиотеке
- 📲 **«Открыть с помощью…»** — книги из Telegram или файлового менеджера открываются сразу в читалке
- ⚡ **RSVP-чтение:** опорная буква всегда в одной точке экрана, засечки на якорных линиях, длинные слова ужимаются
- 🎯 **Умный тайминг:** длинные слова, цифры, запятые, конец предложения и абзаца — каждому своя пауза
- 🚀 **Плавный разгон** после паузы и отсчёт 3-2-1 (оба отключаются)
- 👀 **Контекст на паузе:** абзац вокруг слова, тап по любому слову — перейти к нему
- 🗂 **Оглавление и перемотка:** главы из EPUB/FB2, закладок PDF и строк «Глава N» в TXT, ползунок по всей книге
- 🎚️ **Скорость 100–1000 WPM** + пресеты, кнопки ±25 прямо в читалке
- 📊 **Прогресс по каждой книге** с автосохранением, оценкой времени до конца и отметкой «прочитана»
- 📚 **Библиотека:** поиск, переименование, удаление, «Продолжить чтение»
- 🌓 **Темы:** светлая / сепия / тёмная / как в системе; три гарнитуры
- 📈 **Статистика:** слова за сегодня, серия дней подряд 🔥, график за неделю, средняя скорость, дочитанные книги
- 🤚 **Жесты:** свайп влево/вправо — ±10 слов, вверх/вниз — по абзацам, тап — пуск/пауза
- 💡 **Экран не гаснет** во время чтения, пауза и сохранение при сворачивании
- ⚡ **Кэш разобранных книг** — большая книга открывается мгновенно со второго раза
- 🌐 **Работает и в браузере** (`npm run web`, книги хранятся в IndexedDB)

### Запуск проекта

#### Что нужно

- **Node.js 20+** ([скачать](https://nodejs.org/))
- **Expo Go** на телефоне (бесплатно в App Store / Google Play) — для разработки
- **Аккаунт на [expo.dev](https://expo.dev)** — для сборки APK/IPA через EAS

#### Установка

```bash
git clone https://github.com/strongded90x/rsvp-reader.git
cd rsvp-reader
npm install
npx expo start
```

В терминале появится QR-код. Откройте Expo Go на телефоне → отсканируйте → приложение запустится.

> ⚠️ Телефон и компьютер должны быть в одной Wi-Fi сети. Если не подключается — попробуйте `npx expo start --tunnel`.

#### Сборка APK для Android

**В облаке (EAS):**

```bash
npm install -g eas-cli
eas login
eas init            # один раз — привязать проект к аккаунту expo.dev
eas build --platform android --profile preview
```

Через ~15 минут на email придёт ссылка на готовый `.apk`. Установите на телефон, разрешив установку из неизвестных источников.

**Локально** (нужны Android SDK и JDK 17+):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

Release-сборка подписывается постоянным ключом из папки `keystore/` (её нет в git — храните копию в надёжном месте, без неё обновления не встанут поверх). Ключ подключает плагин `plugins/withReleaseSigning.js`; если папки нет, используется отладочная подпись.

> На Windows путь к проекту должен быть коротким (например `C:/Users/<вы>/rsvp-build`), иначе сборка C++ упадёт на ограничении в 260 символов.

#### Сборка для iOS

Требуется Apple Developer аккаунт ($99/год):

```bash
eas build --platform ios --profile preview
```

### Браслет

RSVP для Xiaomi Smart Band 10 показывает слово вдоль длинной стороны дисплея. Поверните запястье так, чтобы строка читалась слева направо. Размер шрифта зависит от длины слова. На паузе слово остаётся на экране. До загрузки книги экран чёрный.

Проверено на Xiaomi Smart Band 10 (глобальная прошивка 3.2.7) с Mi Fitness мод от m0tral (3.52.0i) и Notify for Xiaomi 24.1.0.

1. Установите APK RSVP Reader 1.3.1+ поверх предыдущей версии (`adb install -r …`, чтобы сохранить библиотеку).
2. **Установка RPK через Notify for Xiaomi.** Notify должен знать актуальный ключ браслета: Mi Fitness → Профиль → «Об этом приложении» → 10 нажатий на логотип (журнал выгрузится в `Download/wearablelog`), затем в Notify: профиль браслета → «Перепривязать часы» → «Импортировать файл» → папка `wearablelog`. Разрешения Mi Fitness при этом **не отбирайте** — он нужен для связи.
3. Подключиться к браслету одновременно может только одно приложение, поэтому на время установки Mi Fitness нужно отключить: `adb shell pm disable-user --user 0 com.xiaomi.wearable` (привязка браслета и данные не удаляются).
4. В Notify: «Устройство» → «Инструменты» → «Стороннее приложение» → кнопка загрузки → файл `com.umidjon.rsvpreader.debug.<версия>.rpk` → «Установить» (≈ секунда, «Обновление завершено»).
5. Верните Mi Fitness: `adb shell pm enable com.xiaomi.wearable`, затем `adb shell cmd notification allow_listener com.xiaomi.wearable/com.xiaomi.wearable.home.devices.ble.sync.NotifySyncService`, остановите Notify и откройте Mi Fitness.
6. В RSVP Reader: **Настройки → Браслет Xiaomi** → **Читать и на браслете** → **Проверить связь** (должно быть «Доступ разрешён. RSVP установлен.»).
7. Откройте книгу и нажмите ▶ — RSVP откроется на браслете сам. Темп задаёт браслет, телефон получает позицию каждые 4 секунды и при паузе; скорость и пауза синхронизируются в обе стороны. Если связь пропадёт, браслет дочитает полученный фрагмент.

Пока текста нет, на браслете видна строка диагностики: состояние связи, сколько сообщений получено и код последней ошибки отправки.

**Важно про протокол:** `connect.send({ data })` на браслете должен получать **объект** (как в демо Xiaomi). Строку браслет молча не отправляет — именно на этом связь поначалу «молчала».

Тап по дисплею переключает чтение и паузу. Если держать браслет в обычной портретной ориентации, свайп вверх или вниз перемещает на десять слов, вправо или влево меняет скорость на 25 слов/мин.

**Сборка из исходников.** Для Android с поддержкой браслета извлеките `classes.jar` из Xiaomi `xms-wearable-lib_1.4_release.aar` и сохраните как `modules/band-bridge/android/libs/xms-wearable.jar` до сборки. Этот SDK не входит в Git. Без него собирается телефонная читалка. Подпишите APK и RPK одним сертификатом. В каталоге `band` установите зависимости командой `npm ci`, запустите `npm test`. Для стенда выполните `npm run build:plain` и `node tools/serve.mjs`, откройте `http://localhost:5173/test/harness/index.html?sim`. Перед установкой на браслет выполните `npm run build`, чтобы получить RPK с байткодом JSC в `band/dist`.

### Структура проекта

```
rsvp-reader/
├── App.js                       # Точка входа: навигация + тема
├── app.json                     # Конфиг Expo (имя, иконка, package, «Открыть с помощью»)
├── eas.json                     # Конфиг EAS Build
├── assets/                      # Иконки приложения и splash
├── docs/                        # Скриншоты для README
└── src/
    ├── screens/
    │   ├── LibraryScreen.js     # Библиотека, импорт, вставка текста, «Открыть с помощью»
    │   ├── ReaderScreen.js      # RSVP-читалка, контекст, оглавление
    │   └── SettingsScreen.js    # Тема, скорость, шрифт, статистика
    ├── parsers/
    │   ├── index.js             # Определение формата (по имени и по содержимому)
    │   ├── builder.js           # Общий сборщик: слова, абзацы, главы
    │   ├── bytes.js             # base64, UTF-8/16, cp1251, KOI8-R без Buffer/TextDecoder
    │   ├── markup.js            # Потоковый разбор HTML/XML без DOM
    │   ├── txt.js · epub.js · fb2.js
    │   ├── html.js              # Страница → текст статьи («режим чтения»)
    │   └── pdf.js               # PDF → текст на чистом JS (Flate, ToUnicode, закладки)
    ├── storage/
    │   ├── library.js           # Книги, кэш разбора, прогресс
    │   ├── fileStore.js         # Файлы книг (expo-file-system)
    │   ├── fileStore.web.js     # То же для браузера (IndexedDB)
    │   ├── settings.js          # Настройки
    │   └── stats.js             # Статистика по дням, серия, график
    ├── components/BookCover.js  # Обложка или цветная плашка
    ├── content/welcome.js       # Встроенная книга-инструкция
    ├── theme/ThemeContext.js    # Светлая / сепия / тёмная тема, шрифты
    └── utils/                   # Тайминг RSVP, жесты, тактильный отклик, диалоги
```

### Стек

- **Expo SDK 54** + **React Native 0.81**
- **@react-navigation/native-stack** — навигация
- **expo-document-picker** + **expo-file-system** — импорт и хранение книг
- **jszip** — распаковка EPUB и FB2.ZIP
- **pako** — распаковка потоков PDF
- **expo-haptics** + **expo-keep-awake** — UX-плюшки

### Про PDF

PDF разбирается собственным парсером на чистом JS: потоки объектов, сжатие Flate/LZW/ASCII85, шрифты с таблицами ToUnicode, кириллица из LaTeX (`afii`-глифы), раскладка строк по координатам, склейка переносов, отсечение номеров страниц и колонтитулов, главы из закладок.

Не открываются только **сканы без текстового слоя** и **зашифрованные PDF** — приложение честно об этом скажет. Для них лучше найти EPUB/FB2 или конвертировать через [Calibre](https://calibre-ebook.com/).

### Где хранятся данные

- **Книги:** `FileSystem.documentDirectory + 'books/'` — sandbox приложения
- **Кэш разобранного текста:** рядом с книгой, `<id>.cache.json`
- **Прогресс, настройки, статистика:** `AsyncStorage` (ключи `@rsvp:*`)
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

- 📖 **Formats:** TXT, EPUB, FB2, FB2.ZIP, PDF (with a text layer) — all parsed in pure JS
- 🔤 **Encodings:** UTF-8, UTF-16, windows-1251, KOI8-R
- 📋 **Paste text** from the clipboard; 📲 **"Open with…"** from Telegram or any file manager
- 🔗 **Articles by URL** with reader-mode extraction; 🖼 **covers** from EPUB/FB2
- 🔠 **1–3 words per flash**, 🏋 **speed trainer** (+10 WPM per minute), 🎯 **daily goal**
- ⚡ **RSVP reading** with the focus letter pinned to one spot, anchor ticks, auto-shrinking long words
- 🎯 **Smart timing** for long words, numbers, punctuation and paragraph ends; 🚀 smooth ramp-up after pause
- 👀 **Context on pause** — the surrounding paragraph, tap any word to jump there
- 🗂 **Table of contents & scrubber** — chapters from EPUB/FB2, PDF bookmarks and "Chapter N" lines
- 🎚️ **100–1000 WPM**, presets, ±25 buttons in the reader
- 📊 **Per-book progress**, time-to-finish, "finished" mark; library search
- 🌓 **Themes:** light / sepia / dark / system; three typefaces
- 📈 **Stats:** words today, day streak 🔥, weekly chart, average speed, books finished
- 🤚 **Gestures:** swipe left/right ±10 words, up/down by paragraph, tap to play/pause
- ⚡ **Parsed-book cache**; 🌐 **works in the browser** too (IndexedDB storage)

### Getting started

#### Requirements

- **Node.js 20+** ([download](https://nodejs.org/))
- **Expo Go** on your phone (free on App Store / Google Play) — for development
- **Account on [expo.dev](https://expo.dev)** — for building APK/IPA via EAS

#### Install

```bash
git clone https://github.com/strongded90x/rsvp-reader.git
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
- **jszip** — EPUB and FB2.ZIP unpacking
- **pako** — PDF stream decompression
- **expo-haptics** + **expo-keep-awake** — UX polish

### About PDF

PDFs are parsed by a built-in pure-JS extractor (object streams, Flate/LZW/ASCII85, ToUnicode CMaps, LaTeX Cyrillic glyph names, line layout, de-hyphenation, header/footer removal, bookmarks as chapters). Scanned PDFs without a text layer and encrypted PDFs are not supported — the app tells you so.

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
