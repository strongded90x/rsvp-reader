# ТЗ для Codex: RSVP Reader на браслете Xiaomi Smart Band 10

> Передача работы от Claude (7 декабря 2026). Пользователь общается **по-русски**, дал полный доступ к проекту,
> компьютеру и телефону. Цель — **полноценная RSVP-читалка на самом браслете**, которая запускается вместе
> с чтением на телефоне и синхронизируется с ним.

---

## 1. Что это за проект

- **RSVP Reader** — Expo SDK 54 / React Native 0.81 читалка «по одному слову» с опорной буквой.
- Репозиторий: `<rsvp-reader-src>\rsvp-reader` (git, `origin` = `github.com/strongded90x/rsvp-reader`, ветка `main`).
- Android-пакет: `com.umidjon.rsvpreader`, версия в магазине нет — ставим APK по USB.
- Установлено у пользователя: **1.2.1 (versionCode 4)** на Samsung SM-A276B (USB-отладка разрешена, но кабель иногда отваливается — проверяй `adb devices`).
- README проекта описывает все функции телефона; основной код: `src/screens/ReaderScreen.js`, `src/storage/*`, `src/parsers/*`.

## 2. Что уже сделано для браслета (папка `band/`)

Мини-приложение Xiaomi Vela JS (`.rpk`) — **собирается и работает в браузерном стенде**, на реальном браслете ещё не запускалось.

| Файл | Что внутри |
|---|---|
| `band/package.json` | `aiot-toolkit 2.0.5` + `@aiot-toolkit/jsc`. `npm run build` = `aiot build --enable-jsc` |
| `band/src/manifest.json` | package **`com.umidjon.rsvpreader`** (обязательно совпадает с Android!), экран 212 px (`designWidth`), features: storage, interconnect, vibrator, brightness, router |
| `band/src/pages/index/index.ux` | Вся читалка: слово с опорной буквой в точке x=85, якорные линии с засечками, тап — пуск/пауза, свайп вверх/вниз — ±10 слов, кнопки −/+ скорости (шаг 25, 100–1000 wpm), шапка «название + %», статус связи. Плавный разгон 5 слов, keep-screen-on во время чтения, сохранение в `@system.storage` (ключ `rsvp-band-state`) каждые 4 с и при паузе/выходе |
| `band/src/common/rsvp.js` | Логика: `focusIndex`, `wordDuration` (как на телефоне), `layoutWord` (подбор кегля 40→20 px под капсулу), `wordPieces` (слово, не влезающее даже 20 px, показывается частями «достопри-/мечатель-/ность», **номер слова не меняется**), буфер слов `newBuffer/addChunk/trimBuffer/wordAt/bufferEnd` |
| `band/src/common/logo.png` | Иконка 120×120 (сгенерирована PIL, можно перерисовать) |
| `band/test/harness/` | Стенд из padel-band (MIT, авторство указано): рисует **собранный** `build/` в Chromium в капсуле 212×520, проверяет выход за капсулу (`harness.layoutIssues()`), плюс **виртуальный телефон** (кнопки «Открыть книгу и читать», «Пауза/Продолжить с телефона», лог сообщений браслета). Отвечает на `need` следующим куском |
| `band/tools/serve.mjs` | Статический сервер для стенда: `node band/tools/serve.mjs --port 5173` → `http://localhost:5173/test/harness/index.html?sim` (в `.claude\launch.json` есть конфиг `rsvp-band-sim`) |
| `band/sign/debug|release/{private,certificate}.pem` | **Подпись нашим релизным ключом** (сконвертирован из `keystore/rsvp-release.jks`, SHA-256 сертификата `3A:78:17:2B:…:A7:12` = подпись APK). Папка в `.gitignore`, не публиковать |

Проверено в стенде: чтение, запрос продолжения (`need`), отчёт позиции (`pos`), конец книги (последнее слово + вибро + `pos` с `end:true`), сохранение, все 76 слов демо-текста проходят `layoutIssues()` без замечаний (последней чинилась ширина «—», после фикса перепроверь).

**Важно про сборки:** для стенда нужна «плоская» сборка `npx aiot build` (кладёт JS в `band/build/`), а на браслет ставить **только** `npm run build` (JSC-байткод, иначе Band 10 падает). Последней перед установкой должна быть JSC-сборка. Результат: `band/dist/com.umidjon.rsvpreader.debug.<версия>.rpk`. Временная папка `rsvp-reader/.temp_band/` в `.gitignore`.

## 3. Протокол телефон ↔ браслет (JSON в `send`/`onmessage`)

Телефон → браслет:
- `{t:'book', id, title, total, from, idx, wpm, play}` — начать сессию книги (браслет сбрасывает буфер; `from` = номер первого слова, который сейчас придёт; `play:true` — начать чтение, как только придёт текст).
- `{t:'chunk', id, from, words:'w1 w2 …', breaks:[абсолютные номера слов-начал абзацев], last:bool}` — кусок книги. Слова **никогда не содержат пробелов** (так устроен парсер), поэтому склеиваем пробелом. Рекомендуемый размер куска **≈250 слов** (в примере Xiaomi сообщения по 1 КБ; реальный лимит не проверен — начни с 200–250 и проверь на железе, при ошибке уменьшай).
- `{t:'play', idx?}` / `{t:'pause', idx?}` / `{t:'wpm', v}`.

Браслет → телефон:
- `{t:'hello', id, idx}` — приложение на браслете открылось/подключилось. Если на телефоне открыта книга — ответить `book` + `chunk`.
- `{t:'need', id, from}` — нужен кусок, начиная с `from` (шлётся, когда до конца буфера < 80 слов).
- `{t:'pos', id, idx, play, end?}` — позиция каждые 4 с во время чтения, при паузе/старте; `end:true` — книга дочитана.
- `{t:'play'|'pause', id, idx}` — пользователь нажал на браслете; `{t:'wpm', v}` — сменил скорость.

## 4. Что осталось сделать

### 4.1. Android-мост (Expo local module) — главное
1. SDK Xiaomi: `<rsvp-reader-src>\vendor\xiaomi\` (вне git):
   `xms-wearable-lib_1.4_release.aar`, `interconnect_dev_test_demo.zip` (демо Android + Vela), `sdk-doc.pdf` и его текст `sdk-docs-extracted.txt`.
   Публичный API (проверено `javap`):
   - `Wearable.getNodeApi(ctx)`: `getConnectedNodes(): Task<List<Node>>`, `isWearAppInstalled(nodeId): Task<Boolean>`, `launchWearApp(nodeId, uri): Task<Void>` (uri — путь страницы, напр. `"pages/index"`), `query(nodeId, DataItem)`.
   - `Wearable.getMessageApi(ctx)`: `sendMessage(nodeId, byte[])`, `addListener(nodeId, OnMessageReceivedListener{ onMessageReceived(nodeId, bytes) })`, `removeListener(nodeId)`.
   - `Wearable.getAuthApi(ctx)`: `checkPermission(s)`, `requestPermission(nodeId, Permission.DEVICE_MANAGER, Permission.NOTIFY)` — **обмен сообщениями требует DEVICE_MANAGER** (первый запрос выдаёт права, пользователь может подтвердить в Mi Fitness).
   - `Wearable.getServiceApi(ctx).registerServiceConnectionListener(...)`; исключения: `AppNotInstalledException`, `DeviceDisconnectedException`, `PermissionDeniedException`, `SignatureVerifyFailedException`.
   - Манифест AAR добавляет `<queries>` для `com.xiaomi.wearable` и `com.mi.health` (Mi Fitness).
2. Сделать `modules/band-bridge/` (Expo Modules API, Kotlin, `expo-module.config.json`, autolinking). AAR **не класть в публичный git** (лицензия Xiaomi не ясна): либо gitignored `modules/band-bridge/android/libs/`, либо распаковать `classes.jar` из AAR и подключить `implementation files('libs/xms-wearable.jar')` (у AAR нет ресурсов, только классы + `<queries>` — их добавить в манифест модуля). Прямая зависимость `.aar` в библиотечном модуле может ругаться в AGP 8 — jar надёжнее.
3. JS-API модуля: `isAvailable()`, `getNode() → {id,name}|null`, `requestPermission()`, `isAppInstalled(nodeId)`, `launchApp(nodeId, uri)`, `send(nodeId, jsonString)`, события `onMessage({nodeId, data})`, `onServiceConnection`. На web/iOS — заглушки (как `src/storage/fileStore.web.js`).
4. `src/band/bridge.js` — протокол из раздела 3: при старте чтения (`ReaderScreen.start/beginPlayback`) → `book` + первый `chunk` + `launchWearApp`; `need` → следующий chunk (из `contentRef.current.words` / `breaksArr`); `pause/play/wpm/pos` — синхронизация (решить, кто ведущий: предложение — если читают на браслете, телефон на паузе и только принимает `pos` и сохраняет прогресс через `setProgress`).
5. UI: в Настройках секция «Браслет Xiaomi» (переключатель «Читать и на браслете», статус: Mi Fitness есть/нет, браслет подключён, приложение на браслете установлено, права выданы, кнопка «Проверить связь»). В читалке — значок ⌚, когда браслет участвует.
6. Версии: Android `app.json` → 1.3.0 / versionCode 5; браслет `band/src/manifest.json` versionCode++ при каждой установке.

### 4.2. Браслет — доработки
- Перепроверить в стенде все экраны (`harness.layoutIssues()` пуст), показ слова частями, паузу тапом, кнопки скорости.
- Добавить `band/test/*.test.mjs` (node:test) на `rsvp.js`: `focusIndex`, `addChunk` (стык, повтор, разрыв), `trimBuffer`, `wordPieces`.
- По желанию: экран «Готово 🎉», жест долгого нажатия → меню (скорость/выход).

### 4.3. Установка и проверка на железе (вместе с пользователем)
- **Сборка/установка APK** (быстро, проверено): robocopy проекта в короткий путь `C:\Users\<user>\rsvp-build` (`/MIR /XD .git .cxx .gradle <оба android>`; НЕ исключать все `build`), при изменении `app.json`/нативного кода — `npx expo prebuild -p android --clean --no-install`, затем
  `JAVA_HOME=~/.jdks/jdk-21.0.13.1+2`, `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`, `NODE_ENV=production`,
  `android\gradlew.bat assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a` (~5 мин), затем `adb install -r …app-release.apk`.
  Длинный путь проекта ломает сборку C++ (лимит 260 символов Windows); `subst`-диск ломает node resolve.
  Подпись release делает плагин `plugins/withReleaseSigning.js` ключом из `keystore/` (не в git). **Никогда не делать `adb uninstall`** — у пользователя на телефоне его книги (FB2 «Чайка по имени Джонатан Ливингстон»).
- **Установка .rpk на браслет** — делает пользователь (нужен вход в его аккаунт Xiaomi, вводить пароли за него нельзя): [MiBand Hack](https://miband.trinh.uk) из Chrome/Edge (Bluetooth Classic SPP, перед этим force-stop Mi Fitness), или AstroBox, или Notify for Xiaomi. Подробная инструкция — README проекта padel-band. Риск: на **глобальной прошивке** сторонние приложения могут быть заблокированы — узнать у пользователя версию прошивки (Mi Fitness → браслет → «Обновление системы»).
- После установки вернуть Mi Fitness (связь телефон↔браслет идёт через неё), выдать права, проверить: `hello` приходит, `book/chunk` доходят, позиция синхронизируется, `launchWearApp` открывает читалку при старте.
- Если interconnect не заработает (подпись/прошивка) — запасной вариант: `NotifyApi.sendNotify(nodeId, title, message)` (уведомление «Читаю: …, 12 %») и автономный режим браслета (текст передаётся заранее и читается без телефона).

## 5. Подводные камни, на которые уже наступили
- При записи файлов последовательности `\uXXXX` иногда превращались в **литеральные символы** (U+2028 ломает регулярки). После правок проверять `grep -P '[\x{2028}\x{2029}]'` / прогонять скрипт экранирования.
- Hermes на телефоне медленно компилирует RegExp — не создавать `new RegExp` в циклах (см. кэш в `src/parsers/markup.js`). Мерить можно в настоящем Hermes: npm `hermes-engine-cli@0.12.0` (`win64-bin/hermes.exe`) + esbuild-бандл + babel `plugin-transform-classes`.
- Тестовые книги, добавленные на телефон при проверке, — удалять; «Продолжить чтение» возвращать на «Чайку» (открыть её и выйти).
- Коммиты в этом репо: автор `RSVP <noreply@local>`, в конце `Co-Authored-By: …`; ключи, APK и `band/sign` в git не попадают (проверять `git ls-files | grep -iE "keystore|jks|pem|apk"`). Пушить только по просьбе пользователя.
- Веб-превью приложения: конфиг `rsvp-web` (Expo в CI-режиме — после правок перезапускать сервер).

## 6. Критерии готовности
1. На телефоне в настройках виден статус браслета, а при нажатии ▶ в книге читалка на браслете открывается сама и показывает те же слова с той же позиции.
2. Пауза/скорость с любой стороны отражаются на другой; после чтения на браслете прогресс книги на телефоне обновлён.
3. Браслет читает дальше, подгружая куски, до конца книги; без телефона продолжает последний полученный текст.
4. Всё закоммичено, README дополнен разделом «Браслет», пользователю дана пошаговая инструкция установки `.rpk`.
