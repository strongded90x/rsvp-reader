# RSVP Reader — контекст для Claude Code

Отвечать пользователю **по-русски**. Машинозависимые детали (телефон, браслет, ключи, пути) — в `CLAUDE.local.md` рядом (не в git).

## Что это
Читалка «по одному слову» (RSVP) с опорной буквой.
- **Телефон:** Expo SDK 54 / React Native 0.81, Android-пакет `com.umidjon.rsvpreader`. Форматы TXT/EPUB/FB2/FB2.ZIP/PDF/HTML (свои парсеры на чистом JS в `src/parsers/`), статьи по ссылке, обложки, режим 1–3 слов, тренировка скорости, цель на день, контекст абзаца (скрыт / на паузе / всегда), статистика.
- **Браслет Xiaomi Smart Band 10:** мини-приложение Vela JS в `band/` (тот же package!), слово показывается вдоль длинной стороны экрана; синхронизация с телефоном через Mi Fitness + Xiaomi Wearable SDK (`modules/band-bridge`, `src/band/bridge.js`). **Работает на железе с 7.12.2026.**

## Где что
| Путь | Что |
|---|---|
| `desktop/` | **версия для Windows** (WebView2 + C#, один exe ~1 МБ, общие парсеры); см. `desktop/README.md`, сборка `cd desktop && node build.mjs` |
| `src/screens/ReaderScreen.js` | читалка, движок воспроизведения на ref-ах, интеграция с браслетом |
| `src/screens/LibraryScreen.js`, `SettingsScreen.js` | библиотека, настройки (секция «Браслет Xiaomi») |
| `src/parsers/` | bytes/markup/builder + txt/epub/fb2/pdf/html; `index.js` — определение формата |
| `src/storage/` | библиотека + кэш разбора (`PARSER_VERSION`), настройки, статистика, `fileStore(.web).js` |
| `src/band/bridge.js` | протокол телефон↔браслет (сессии `sid`, куски по 200 слов, `need/pos/pause/play/wpm/hello`) |
| `modules/band-bridge/` | Expo-модуль на Kotlin над Xiaomi SDK; jar SDK в `android/libs/` (не в git) |
| `band/src/pages/index/index.ux`, `band/src/common/rsvp.js` | приложение браслета; `band/test/` — node-тесты и браузерный стенд с «виртуальным телефоном» |
| `plugins/withReleaseSigning.js` | подпись release-сборки постоянным ключом из `keystore/` (не в git) |
| `scripts/phone.sh`, `scripts/install-rpk-notify.sh` | adb-помощники и установка `.rpk` на браслет |
| `scripts/repack-apk.py` | выпуск APK без Gradle, когда менялся только JS (см. «Команды») |
| `docs/CODEX_TZ_BAND.md` | исходное ТЗ по браслету (протокол описан там подробно) |
| `docs/brand/`, `docs/screens/` | оформление README: `make_brand.py` рисует hero/social-preview, `reading.gif`, `showcase.png`, `band.png` (Pillow, Segoe UI + IBM Plex Mono из `fonts/`); принцип — `philosophy.md`. Скриншоты — веб-версия 390×844 @3x, тёмная тема |

## Команды
- Веб-превью телефона: `npx expo start --web` (данные в IndexedDB).
- Браслет: `cd band && npm test` (node:test), `npm run build:plain` + `node tools/serve.mjs` → `http://localhost:5173/test/harness/index.html?sim` (стенд), **`npm run build`** → `band/dist/*.rpk` с байткодом JSC (на браслет ставить только его; повышать `versionCode` в `band/src/manifest.json` при каждой установке).
- APK: собирать из **короткого пути** (лимит 260 символов Windows ломает C++-сборку): robocopy проекта в `C:\Users\<user>\rsvp-build` (`/MIR /XD .git .cxx .gradle` и обе папки `android`, `band\node_modules`), при изменении `app.json`/нативного кода — `npx expo prebuild -p android --clean --no-install`, затем (после `--clean` записать `android/local.properties` с `sdk.dir=…/Android/Sdk` или задать `ANDROID_HOME`, иначе «SDK location not found») `android\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a` с `JAVA_HOME` = JDK 21 и `NODE_ENV=production`. Ставить **только** `adb install -r` (никогда не удалять приложение — у пользователя книги). Повышать `version`/`versionCode` в `app.json`.
- APK, если менялся **только JS** (нет Gradle/NDK под рукой): `node node_modules/expo/node_modules/@expo/cli/build/bin/cli export:embed --platform android --dev false --reset-cache --entry-file <abs>/node_modules/expo/AppEntry.js --bundle-output X.js --assets-dest res --minify false` (NODE_ENV=production) → `node_modules/react-native/sdks/hermesc/win64-bin/hermesc -w -emit-binary -O -out index.android.bundle X.js` (версия HBC должна совпасть с бандлом в старом APK) → `python scripts/repack-apk.py old.apk unsigned.apk index.android.bundle <oldVer> <newVer> <oldCode> <newCode>` (меняет бандл, `assets/app.config` и версию в бинарном манифесте) → `zipalign -f -p 4` → `apksigner sign --ks keystore/rsvp-release.jks`. Так собран 1.3.3.

## Протокол браслета (кратко)
Телефон → браслет: `book{id,sid,title,total,from,idx,wpm,play}`, `chunk{from,words:'w1 w2…',breaks,last}`, `play/pause{idx}`, `wpm{v}`. Браслет → телефон: `hello`, `need{from}`, `pos{idx,play,end?}` каждые 4 с, `play/pause{idx}`, `wpm{v}`.
- На браслете `connect.send({ data })` — **data только объектом**. Строку браслет молча не отправляет (из-за этого связь сначала «молчала»).
- Браслет повторяет `hello` раз в 3 с, пока телефон не ответит; пока текста нет — на экране строка диагностики (состояние связи, получено N, код ошибки).
- Подпись `.rpk` и APK — **один и тот же сертификат** (`band/sign/*.pem` сделаны из `keystore/rsvp-release.jks`), иначе Mi Fitness откажет (`fingerPrintVerify`).
- Логи: `adb logcat | grep AppLinkLog` (сторона Mi Fitness), `adb logcat -s ReactNativeJS` → строки `[band] recv …` (телефон).

## Подводные камни
- При записи файлов `\uXXXX` иногда превращается в **литеральный символ** (U+2028 ломает регулярки) — проверять после правок.
- Hermes на телефоне медленно компилирует RegExp — не создавать `new RegExp` в циклах (см. кэш в `src/parsers/markup.js`).
- Vela на браслете: `transform` поворачивает вокруг **левого верхнего угла** (origin по умолчанию 0 0, `%` читается как px) — без явного `transform-origin` в px повёрнутое слово уезжало за экран (чёрный экран при живой логике). `transform` — только в CSS-классах, не в inline-привязках; стенд эмулирует этот origin.
- Системный «назад» (свайп вправо) на Band 10 не приходит, пока страница сама ловит касания, — выход сделан своим жестом (свайп от левого края, `app.terminate()`). Новую фичу `@system.*` объявлять в `manifest.json`, иначе сборка падает («missing feature»), а `npm run build` всё равно вернёт код 0 — смотреть лог на `❌`.
- В `band/` стенд (`test/harness/runtime.js`) — заглушка `system.interconnect` принимает и объект, и строку.
- Знаки препинания: слово показывается **со своими знаками**, а отдельный токен-знак («—», «»», «...») — только приклеенным к соседнему слову своего абзаца, никогда сам по себе (требование пользователя). Логика одна в двух копиях: `wordGroup`/`phraseAt` в `src/utils/rsvp.js` и `wordGroup` в `band/src/common/rsvp.js` — менять обе; тесты `band/test/rsvp.test.mjs`, `band/test/phone-rsvp.test.mjs`. Индексы слов не меняются (синхронизация с браслетом по ним).
- Notify может открыться сразу на экране прошлой установки со **старой** надписью «Обновление завершено» — это не успех. Признак настоящей установки: после выбора файла «Действительный файл приложения!», после «Установить» — новое «Обновление завершено». `install-rpk-notify.sh` это учитывает. По Wi‑Fi adb видно два транспорта — задавать `ANDROID_SERIAL`.
- Тестовые книги, добавленные на телефон при проверках, удалять; не трогать книги пользователя.
- Коммиты: автор `RSVP <noreply@local>`, в конце `Co-Authored-By: …`. Ключи, `*.pem`, APK, SDK Xiaomi в git не класть (проверять `git ls-files | grep -iE "keystore|jks|pem|apk|aar"`). Пушить на GitHub (`origin` = `github.com/strongded90x/rsvp-reader`, ветка `main`) только по просьбе пользователя.

## Что можно делать дальше (идеи, не начаты)
- Браслет: экран «Готово», выбор книги/главы с браслета, прогресс-полоска, долгое нажатие → меню.
- Телефон: чтение по ACTION_SEND («Поделиться → RSVP Reader» из браузера), синхронизация через облако.
- Убрать отладочные `[band] recv` логи, когда связь будет проверена на длинных книгах.
