# RSVP Reader для Windows

Один файл `RSVP-Reader-<версия>.exe` (~1 МБ): окно на движке WebView2 (Edge, уже есть в Windows 10/11), интерфейс вшит в exe.
Парсеры книг общие с телефоном (`../src/parsers`, `../src/utils/rsvp.js`).

## Что умеет
- Перетащите в окно TXT, EPUB, FB2, FB2.ZIP, PDF, HTML — или `Ctrl+V` с текстом/ссылкой на статью (страница скачивается через C#, без ограничений CORS).
- Слово всегда в одной точке, опорная буква — на рисках (точная укладка по ширине глифов через canvas), длинные слова ужимаются вокруг неё.
- Ровный темп: таймер идёт по «метроному» `performance.now()`, задержки не накапливаются; разгон после паузы, 1–3 слова за раз.
- Во время чтения панели и курсор прячутся; текст вокруг слова — скрыт / на паузе / всегда (щелчок по слову — продолжить с него).
- Темы: тёмная, светлая, сепия, авто; заголовок окна красится под тему (Windows 11).
- Весь экран (`F`, двойной щелчок по слову), оглавление (`T`), главы `[` `]`, абзацы `Ctrl+←/→`, колесо — по словам, `↑/↓` — скорость.
- Библиотека с обложками, «Продолжить» (`Enter`), слова за сегодня, цель на день, серия дней.
- При первом запуске предлагает установиться в профиль (`%LOCALAPPDATA%\Programs\RSVP Reader`, без админа): ярлыки, «Открыть с помощью» для книг, удаление через «Приложения». «Нет» — запуск без установки. Рядом с exe файл `portable.txt` — переносной режим.
- Данные: `%LOCALAPPDATA%\RSVP Reader` (IndexedDB внутри WebView2).

## Сборка
```
cd desktop
npm install
node build.mjs          # → dist/RSVP-Reader-<версия>.exe
node build.mjs --web    # только интерфейс в build/app
node tools/dev.mjs      # интерфейс в браузере: http://localhost:5176 (пересборка при правках)
```
Нужны: Node, системный `csc.exe` (.NET Framework 4, есть в Windows) и DLL WebView2 в `vendor/`
(из NuGet-пакета `Microsoft.Web.WebView2`: `lib/net462/*.Core.dll`, `*.WinForms.dll`, `runtimes/win-x64/native/WebView2Loader.dll`; в git не лежат).

Отладка готового exe: `--devtools` включает F12; для автоматических проверок —
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 RSVP-Reader.exe --no-install`.
