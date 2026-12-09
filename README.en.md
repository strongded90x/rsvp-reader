<p align="center">
  <img src="docs/brand/hero.png" alt="RSVP Reader — left: eye movements across lines in normal reading; right: words aligned on a single red focus letter" width="100%" />
</p>

<h3 align="center">Read 2–3× faster: one word at a time, at one fixed point.<br/>On your phone and on your wrist.</h3>

<p align="center">
  <a href="https://github.com/strongded90x/rsvp-reader/releases/latest"><img alt="Download the latest release" src="https://img.shields.io/github/v/release/strongded90x/rsvp-reader?style=for-the-badge&label=Download&logo=android&logoColor=F2F2EF&labelColor=0B0B0B&color=FF5A5A" height="40" /></a>
  <br/>
  <sub>APK for the phone (Android 7.0+) · RPK for Xiaomi Smart Band 10 · EXE for Windows</sub>
</p>

<p align="center">
  <img alt="Android" src="https://img.shields.io/badge/Android-1A1A1A?style=for-the-badge&logo=android&logoColor=FF5A5A&labelColor=0B0B0B" />
  <img alt="Xiaomi Smart Band 10" src="https://img.shields.io/badge/Xiaomi%20Smart%20Band%2010-1A1A1A?style=for-the-badge&logo=xiaomi&logoColor=FF5A5A&labelColor=0B0B0B" />
  <img alt="Expo SDK 54" src="https://img.shields.io/badge/Expo-SDK%2054-1A1A1A?style=for-the-badge&logo=expo&logoColor=F2F2EF&labelColor=0B0B0B" />
  <img alt="React Native 0.81" src="https://img.shields.io/badge/React%20Native-0.81-1A1A1A?style=for-the-badge&logo=react&logoColor=F2F2EF&labelColor=0B0B0B" />
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-1A1A1A?style=for-the-badge&labelColor=0B0B0B" />
</p>

<p align="center">
  <a href="#why-its-faster"><b>How it works</b></a> &nbsp;·&nbsp;
  <a href="#features"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="#xiaomi-smart-band-10"><b>Band</b></a> &nbsp;·&nbsp;
  <a href="#on-the-desktop"><b>Windows</b></a> &nbsp;·&nbsp;
  <a href="#getting-started"><b>Getting started</b></a> &nbsp;·&nbsp;
  <a href="README.md"><b>Русский</b></a>
</p>

<br/>

<p align="center">
  <img src="docs/brand/reading.gif" alt="Animation: words change at one point, the focus letter is red, dashes and commas stay attached to their words" width="760" />
</p>

<br/>

## Why it's faster

In normal reading your eyes jump 4–5 times per line, sometimes go back, and make a long sweep to the start of every new line. **RSVP** (Rapid Serial Visual Presentation) removes those jumps: words come to you one by one, at the same spot. The usual 200–250 words per minute become 400–600 without losing comprehension.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>◉&nbsp; One point</h3>
      Every word keeps its red <b>focus letter</b> in the same place. Your eye rests on it and stays still, and your brain reads the whole word.
    </td>
    <td width="33%" valign="top">
      <h3>◷&nbsp; Natural rhythm</h3>
      Long words, numbers, commas, full stops and paragraph ends each get their own pause, with a smooth ramp-up after a stop. Punctuation is shown <b>only together with a word</b>.
    </td>
    <td width="33%" valign="top">
      <h3>⌚&nbsp; On the wrist</h3>
      Continue the book on a <b>Xiaomi Smart Band 10</b>: the word runs along the band's display, and the position and speed stay in sync with the phone.
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/brand/showcase.png" alt="Three screens: library, reader with surrounding text, stats and settings" width="100%" />
</p>

## Features

- ⚡ **Reading:** fixed focus letter with anchor ticks · **1–3 words** per flash that never cross a sentence end · **100–1000 WPM** with presets and ±25 buttons · speed trainer (+10 WPM every minute) · 3-2-1 countdown and smooth ramp-up · **surrounding text** on pause or always, tap any word to jump · gestures: ← → ±10 words, ↑ ↓ by paragraph, tap to play or pause
- 📚 **Books:** **TXT, EPUB, FB2, FB2.ZIP, PDF**, all parsed in pure JS · UTF-8/16, windows-1251, KOI8-R · **articles by URL** in reader mode · paste from clipboard · "Open with…" from Telegram or a file manager · covers, table of contents, scrubber · parsed-book cache
- 🔥 **Habit:** daily goal · day streak, weekly chart, average speed · per-book progress and time to finish
- 🌓 **Comfort:** light, sepia, dark or system theme, three typefaces · screen stays on while reading · everything stays **on the device**, with no cloud and no accounts · also runs in the browser

## Xiaomi Smart Band 10

<p align="center">
  <img src="docs/brand/band.png" alt="Xiaomi Smart Band 10 showing a word along its display" width="100%" />
</p>

Tap ⌚ next to a book and reading continues on the band from the same place. The word runs along the long side of the display, and the font size adapts to the word length. The band sets the pace, the phone receives the position every 4 seconds, and speed and pause sync both ways.

| On the band | Action |
|---|---|
| **Tap** | play / pause |
| **Hold** | show an excerpt; slide to pick a word, reading resumes from it after 3-2-1 |
| **Double tap** | speed: right +25, left −25 WPM |
| **Swipe from the left edge** | exit, keeping your place |

Installing the `.rpk` uses Notify for Xiaomi; see the Russian README for the step-by-step guide and `scripts/install-rpk-notify.sh`.

## On the desktop

<p align="center">
  <a href="desktop/README.md"><img src="docs/brand/desktop-hero.png" alt="RSVP Reader for Windows — the reader window with a word on the anchor marks and the paragraph below" width="100%" /></a>
</p>

**RSVP Reader for Windows** is a single ~1 MB exe with nothing else to install. Drop a book into the window or paste an article link with <kbd>Ctrl</kbd>+<kbd>V</kbd>. While you read, the controls and the cursor fade away. The focus letter is pixel-exact on the marks, and the pace stays steady from the first page to the last. You also get full keyboard control, full screen, three themes and a title bar that follows the theme. Parsers and display logic are shared with the phone app. Details (in Russian): [desktop/README.md](desktop/README.md).

## Getting started

**Prebuilt files** are in [Releases](https://github.com/strongded90x/rsvp-reader/releases/latest): `RSVP-Reader-*.apk` for the phone (Android 7.0+, 64-bit ARM) and `RSVP-band-*.rpk` for the band. Open the APK on your phone and allow installs from that source. A new version installs over the old one and keeps your library and progress.

**From source:**

```bash
git clone https://github.com/strongded90x/rsvp-reader.git
cd rsvp-reader
npm install
npx expo start          # scan the QR code with Expo Go (same Wi-Fi, or use --tunnel)
```

Build an Android APK with `eas build --platform android --profile preview`, or locally with `npx expo prebuild -p android` and `./gradlew assembleRelease`. The band app lives in `band/`: `npm test` runs the tests, and `npm run build` produces the `.rpk`.

## License

MIT: fork it, send PRs, use it in your own projects.

<p align="center">
  <sub>Built for slow readers who want to read more</sub>
</p>
