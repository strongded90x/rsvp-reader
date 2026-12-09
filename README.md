<p align="center">
  <img src="docs/brand/hero.png" alt="RSVP Reader — слева путь взгляда по строкам при обычном чтении, справа слова, выровненные по одной красной опорной букве" width="100%" />
</p>

<h3 align="center">Читайте в 2–3 раза быстрее: по одному слову, в одной точке экрана.<br/>На телефоне, на запястье и на компьютере.</h3>

<p align="center">
  <a href="https://github.com/strongded90x/rsvp-reader/releases/latest"><img alt="Скачать последнюю версию" src="https://img.shields.io/github/v/release/strongded90x/rsvp-reader?style=for-the-badge&label=%D0%A1%D0%BA%D0%B0%D1%87%D0%B0%D1%82%D1%8C&logo=android&logoColor=F2F2EF&labelColor=0B0B0B&color=FF5A5A" height="40" /></a>
  <br/>
  <sub>APK для телефона (Android 7.0+) · RPK для Xiaomi Smart Band 10 · EXE для Windows</sub>
</p>

<p align="center">
  <img alt="Android" src="https://img.shields.io/badge/Android-1A1A1A?style=for-the-badge&logo=android&logoColor=FF5A5A&labelColor=0B0B0B" />
  <img alt="Xiaomi Smart Band 10" src="https://img.shields.io/badge/Xiaomi%20Smart%20Band%2010-1A1A1A?style=for-the-badge&logo=xiaomi&logoColor=FF5A5A&labelColor=0B0B0B" />
  <a href="desktop/README.md"><img alt="Windows" src="https://img.shields.io/badge/Windows-1A1A1A?style=for-the-badge&logo=windows&logoColor=FF5A5A&labelColor=0B0B0B" /></a>
  <img alt="Expo SDK 54" src="https://img.shields.io/badge/Expo-SDK%2054-1A1A1A?style=for-the-badge&logo=expo&logoColor=F2F2EF&labelColor=0B0B0B" />
  <img alt="React Native 0.81" src="https://img.shields.io/badge/React%20Native-0.81-1A1A1A?style=for-the-badge&logo=react&logoColor=F2F2EF&labelColor=0B0B0B" />
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-1A1A1A?style=for-the-badge&labelColor=0B0B0B" />
</p>

<p align="center">
  <a href="#почему-это-быстрее"><b>Как это работает</b></a> &nbsp;·&nbsp;
  <a href="#возможности"><b>Возможности</b></a> &nbsp;·&nbsp;
  <a href="#браслет-xiaomi-smart-band-10"><b>Браслет</b></a> &nbsp;·&nbsp;
  <a href="#на-компьютере"><b>Windows</b></a> &nbsp;·&nbsp;
  <a href="#установка"><b>Установка</b></a> &nbsp;·&nbsp;
  <a href="README.en.md"><b>English</b></a>
</p>

<br/>

<p align="center">
  <img src="docs/brand/reading.gif" alt="Анимация: слова сменяются в одной точке, опорная буква красная, тире и запятые показываются вместе со словом" width="760" />
</p>

<br/>

## Почему это быстрее

При обычном чтении взгляд прыгает по строке 4–5 раз, иногда возвращается назад и в конце каждой строки делает длинный скачок к следующей. **RSVP** (Rapid Serial Visual Presentation) убирает эти скачки: слова приходят сами, по одному, в одну и ту же точку. Привычные 200–250 слов в минуту превращаются в 400–600 без потери смысла.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>◉&nbsp; Одна точка</h3>
      Красная <b>опорная буква</b> стоит на одном месте у каждого слова. Глаз смотрит в неё и не двигается, мозг сам дочитывает слово целиком.
    </td>
    <td width="33%" valign="top">
      <h3>◷&nbsp; Живой ритм</h3>
      У длинных слов, цифр, запятых, точек и концов абзацев своя пауза. После остановки текст плавно разгоняется. Знаки препинания показываются <b>только вместе со словом</b>.
    </td>
    <td width="33%" valign="top">
      <h3>⌚&nbsp; На запястье</h3>
      Книга продолжается на <b>Xiaomi Smart Band 10</b>: слово идёт вдоль экрана браслета, место и скорость синхронизируются с телефоном.
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/brand/showcase.png" alt="Три экрана: библиотека, читалка со словом «экрану —» и текстом вокруг, статистика и настройки" width="100%" />
</p>

## Возможности

<table>
<tr>
<td width="50%" valign="top">

**⚡ Чтение**
- Опорная буква в одной точке, якорные линии с засечками
- По **1–3 слова** за раз; фраза не перескакивает через конец предложения
- Скорость **100–1000** слов/мин, пресеты и кнопки ±25 прямо в читалке
- Тренировка: каждую минуту чтения +10 слов/мин
- Отсчёт 3-2-1 и плавный разгон после паузы (оба отключаются)
- **Текст вокруг слова** на паузе или всегда; тап по слову — перейти к нему
- Жесты: ← → ±10 слов, ↑ ↓ по абзацам, тап — пуск и пауза

</td>
<td width="50%" valign="top">

**📚 Книги**
- **TXT, EPUB, FB2, FB2.ZIP, PDF**: всё разбирается на чистом JS
- Кодировки UTF-8/16, windows-1251, KOI8-R: старые русские файлы без «кракозябр»
- **Статьи по ссылке** в режиме чтения; вставка текста из буфера
- «Открыть с помощью…» из Telegram и файлового менеджера
- Обложки из EPUB/FB2, оглавление, ползунок по всей книге
- Кэш разбора: большая книга со второго раза открывается мгновенно

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🔥 Привычка**
- Цель на день с прогрессом прямо в библиотеке
- Серия дней подряд, график за неделю, средняя скорость
- Прогресс по каждой книге, время до конца, отметка «прочитана»

</td>
<td width="50%" valign="top">

**🌓 Удобство**
- Темы: светлая, сепия, тёмная, как в системе; три гарнитуры
- Экран не гаснет во время чтения; при сворачивании ставится пауза
- Всё хранится **только на устройстве**, без облака и аккаунтов
- Работает и в браузере (`npm run web`, книги в IndexedDB)

</td>
</tr>
</table>

## Браслет Xiaomi Smart Band 10

<p align="center">
  <img src="docs/brand/band.png" alt="Xiaomi Smart Band 10 со словом «строкам —» вдоль экрана" width="100%" />
</p>

Нажмите ⌚ у книги в библиотеке, и чтение продолжится на браслете с того же места. Слово идёт вдоль длинной стороны экрана, кегль подстраивается под длину слова. Темп задаёт браслет, телефон каждые 4 секунды получает позицию, а скорость и пауза синхронизируются в обе стороны. Если связь пропадёт, браслет дочитает полученный фрагмент.

| На браслете | Что происходит |
|---|---|
| **Тап** | пуск и пауза |
| **Удержание** | отрывок текста; пальцем выбрать слово, после отсчёта 3-2-1 чтение продолжится с него |
| **Двойной тап** | скорость: вправо +25, влево −25 слов/мин |
| **Свайп от левого края** | выход с сохранением места |

Проверено на Smart Band 10 (глобальная прошивка 3.2.7) с Mi Fitness (мод m0tral 3.52.0i) и Notify for Xiaomi 24.1.0.

<details>
<summary><b>Как установить приложение на браслет</b></summary>

<br/>

1. Поставьте RSVP Reader **1.3.1+** поверх предыдущей версии: `adb install -r …`, чтобы сохранить библиотеку.
2. Notify должен знать актуальный ключ браслета. Mi Fitness → Профиль → «Об этом приложении» → 10 нажатий на логотип (журнал выгрузится в `Download/wearablelog`). Затем в Notify: профиль браслета → «Перепривязать часы» → «Импортировать файл» → папка `wearablelog`. Разрешения Mi Fitness **не отбирайте**: он нужен для связи.
3. К браслету одновременно подключается только одно приложение, поэтому на время установки отключите Mi Fitness: `adb shell pm disable-user --user 0 com.xiaomi.wearable`. Привязка и данные не удаляются.
4. В Notify: «Устройство» → «Инструменты» → «Стороннее приложение» → кнопка загрузки → файл `.rpk` (из [Releases](https://github.com/strongded90x/rsvp-reader/releases/latest) или своей сборки из `band/dist/`). Дождитесь «Действительный файл приложения!» → «Установить» → «Обновление завершено».
5. Верните Mi Fitness: `adb shell pm enable com.xiaomi.wearable`, затем `adb shell cmd notification allow_listener com.xiaomi.wearable/com.xiaomi.wearable.home.devices.ble.sync.NotifySyncService`. Остановите Notify и откройте Mi Fitness.
6. В RSVP Reader: **Настройки → Браслет Xiaomi → Читать и на браслете → Проверить связь**. Должно появиться «Доступ разрешён. RSVP установлен.»

Шаги 3–5 автоматизирует `scripts/install-rpk-notify.sh`. Пока текста нет, на браслете видна строка диагностики: состояние связи, число полученных сообщений и код последней ошибки.

</details>

## На компьютере

<p align="center">
  <a href="desktop/README.md"><img src="docs/brand/desktop-hero.png" alt="RSVP Reader для Windows — окно читалки со словом «строкам,» на рисках и абзацем с подсвеченным словом" width="100%" /></a>
</p>

**RSVP Reader для Windows** — один exe примерно на 1 МБ, без установки зависимостей. Книги можно перетащить в окно, а статью — вставить ссылкой через <kbd>Ctrl</kbd>+<kbd>V</kbd>. Пока вы читаете, панели и курсор прячутся. Опорная буква стоит на рисках с точностью до пикселя, темп ровный от первой страницы до последней. Есть клавиши на всё, весь экран и три темы, а заголовок окна красится под тему. Парсеры и логика показа общие с телефоном.

<p align="center"><a href="desktop/README.md"><b>Подробнее о версии для Windows →</b></a></p>

## Установка

**Готовые файлы** лежат в [Releases](https://github.com/strongded90x/rsvp-reader/releases/latest): `RSVP-Reader-*.apk` для телефона (Android 7.0+, 64-битный ARM), `RSVP-band-*.rpk` для браслета и `RSVP-Reader-*.exe` для Windows ([как установить](desktop/README.md#установка)). Откройте APK на телефоне и разрешите установку из этого источника. Новая версия встаёт поверх старой, библиотека и прогресс сохраняются.

**Из исходников:**

```bash
git clone https://github.com/strongded90x/rsvp-reader.git
cd rsvp-reader
npm install
npx expo start          # QR-код → Expo Go на телефоне (одна Wi-Fi сеть или --tunnel)
```

<details>
<summary><b>Сборка APK для Android</b></summary>

<br/>

**В облаке (EAS):**

```bash
npm install -g eas-cli
eas login
eas init            # один раз: привязать проект к аккаунту expo.dev
eas build --platform android --profile preview
```

**Локально** (Android SDK и JDK 17+):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

Release-сборка подписывается постоянным ключом из папки `keystore/`. Её нет в git: храните копию в надёжном месте, без неё обновления не встанут поверх. Ключ подключает плагин `plugins/withReleaseSigning.js`, а если папки нет, используется отладочная подпись. На Windows путь к проекту должен быть коротким (например, `C:/Users/<вы>/rsvp-build`), иначе сборка C++ упадёт на ограничении в 260 символов.

Если менялся только JavaScript, APK можно выпустить без Gradle. Для этого `scripts/repack-apk.py` подменяет JS-бандл в прошлой сборке (порядок шагов описан в `CLAUDE.md`).

**iOS:** `eas build --platform ios --profile preview` (нужен аккаунт Apple Developer).

</details>

<details>
<summary><b>Сборка приложения для браслета</b></summary>

<br/>

Для Android с поддержкой браслета извлеките `classes.jar` из Xiaomi `xms-wearable-lib_1.4_release.aar` и сохраните его как `modules/band-bridge/android/libs/xms-wearable.jar` до сборки. SDK не входит в репозиторий; без него собирается обычная телефонная читалка. APK и RPK подписывайте **одним** сертификатом, иначе Mi Fitness откажет.

```bash
cd band
npm ci
npm test                       # тесты логики браслета и телефона
npm run build:plain && node tools/serve.mjs
# стенд с виртуальным телефоном: http://localhost:5173/test/harness/index.html?sim
npm run build                  # band/dist/*.rpk с байткодом JSC — именно его ставить на браслет
```

</details>

## Под капотом

- **Свои парсеры на чистом JS**, без нативных модулей: потоковый разбор HTML/XML, EPUB, FB2, а для **PDF** — потоки объектов, Flate/LZW/ASCII85, ToUnicode, кириллица из LaTeX, раскладка строк по координатам, склейка переносов, главы из закладок. Не откроются только сканы без текстового слоя и зашифрованные PDF, и приложение честно об этом скажет.
- **Одна логика показа в двух копиях**, для телефона и для браслета: опорная буква, длительность показа, склейка знаков препинания со словом. Обе покрыты тестами (`band/test/`).
- **Протокол телефон ⇄ браслет**: сессии, куски по 200 слов, позиция, пауза, скорость. Мост к Xiaomi Wearable SDK — Expo-модуль на Kotlin (`modules/band-bridge`).

<details>
<summary><b>Структура проекта</b></summary>

```
rsvp-reader/
├── App.js                       # навигация и тема
├── app.json                     # конфиг Expo: имя, иконка, «Открыть с помощью»
├── src/
│   ├── screens/                 # библиотека, читалка, настройки
│   ├── parsers/                 # txt · epub · fb2 · pdf · html, кодировки, сборщик книги
│   ├── storage/                 # книги и кэш разбора, прогресс, настройки, статистика
│   ├── band/                    # протокол телефон ⇄ браслет
│   ├── utils/rsvp.js            # опорная буква, ритм, знаки препинания, фразы
│   └── content/welcome.js       # встроенная книга-инструкция
├── modules/band-bridge/         # Expo-модуль: Xiaomi Wearable SDK (Kotlin)
├── band/                        # приложение для браслета (Vela JS), тесты и стенд
├── desktop/                     # версия для Windows: WebView2 + C#, один exe
├── scripts/                     # adb-помощники, установка .rpk, пересборка APK
└── docs/                        # скриншоты и оформление (docs/brand)
```

</details>

<details>
<summary><b>Где хранятся данные</b></summary>

<br/>

- **Книги:** `FileSystem.documentDirectory + 'books/'`, песочница приложения
- **Кэш разобранного текста:** рядом с книгой, `<id>.cache.json`
- **Прогресс, настройки, статистика:** `AsyncStorage` (ключи `@rsvp:*`)
- **Облако:** не используется, всё остаётся на устройстве

</details>

## Стек

<p>
  <img alt="Expo" src="https://img.shields.io/badge/Expo%20SDK%2054-0B0B0B?style=flat-square&logo=expo&logoColor=F2F2EF" />
  <img alt="React Native" src="https://img.shields.io/badge/React%20Native%200.81-0B0B0B?style=flat-square&logo=react&logoColor=F2F2EF" />
  <img alt="Hermes" src="https://img.shields.io/badge/Hermes-0B0B0B?style=flat-square&logo=meta&logoColor=F2F2EF" />
  <img alt="Kotlin" src="https://img.shields.io/badge/Kotlin-0B0B0B?style=flat-square&logo=kotlin&logoColor=F2F2EF" />
  <img alt="Xiaomi Vela JS" src="https://img.shields.io/badge/Xiaomi%20Vela%20JS-0B0B0B?style=flat-square&logo=xiaomi&logoColor=F2F2EF" />
  <img alt="jszip" src="https://img.shields.io/badge/jszip-0B0B0B?style=flat-square" />
  <img alt="pako" src="https://img.shields.io/badge/pako-0B0B0B?style=flat-square" />
</p>

Проект вдохновлён [rsvpnano](https://github.com/ionutdecebal/rsvpnano), миниатюрной RSVP-читалкой на ESP32.

Оформление страницы собрано по принципу «одна неподвижная точка» ([docs/brand/philosophy.md](docs/brand/philosophy.md)). Все картинки рисует скрипт `docs/brand/make_brand.py`.

## Лицензия

MIT: делайте форки, присылайте PR, используйте в своих проектах.

<br/>

<p align="center">
  <sub>Сделано для тех, кто читает медленно, но хочет читать больше</sub>
</p>
