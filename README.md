# xcool

**Study, locked in.** 🎯

An offline-first exam preparation app built from real lecture notes. Five courses, 96 lessons, 97 read-along chapters, flashcards and four kinds of questions — in one calm, focused Android app that also runs in the browser.

| | |
|---|---|
| 📱 **Download APK** | https://dxtobi.github.io/xcool/xcool.apk |
| 🌐 **Open app in browser** | https://dxtobi.github.io/xcool/app/ |
| 📄 **Download page** | https://dxtobi.github.io/xcool/ |
| 🏷️ **All releases** | https://github.com/Dxtobi/xcool/releases |
| 💻 **Source** | https://github.com/Dxtobi/xcool |

---

## Table of contents

- [Why xcool](#why-xcool)
- [Features](#features)
- [How to use the app](#how-to-use-the-app)
- [Installation](#installation)
- [What's in the content](#whats-in-the-content)
- [Offline mode and updates](#offline-mode-and-updates)
- [Where the downloadable files live](#where-the-downloadable-files-live)
- [Adding your own notes](#adding-your-own-notes)
- [Settings and preferences](#settings-and-preferences)
- [Build from source](#build-from-source)
- [Regenerating the content pack](#regenerating-the-content-pack)
- [CI/CD](#cicd)
- [Troubleshooting](#troubleshooting)
- [Privacy](#privacy)
- [Project structure](#project-structure)

---

## Why xcool

Most study apps need an account, a connection, or a subscription. xcool doesn't. Everything you need to revise is bundled into the app when you install it. You can use it on a plane, in a lecture hall with no signal, or at 2 a.m. — it just works.

When you *are* online, the app quietly checks whether the lecture notes have been updated. If they have, the new lessons download in the background and are available offline. You never have to reinstall the app to get new content.

## Features

- **96 lessons** across five courses, generated from the actual DOCX/PDF notes in this repository
- **Flashcards** with tap-to-reveal answers — say it out loud before you flip
- **Four question types**: multiple choice, true/false, fill-in-the-blank and matching
- **Course search** — filter units and lessons by title or code, e.g. `cryptography`
- **Practice arena** — endless mixed questions, no hearts, no fail state
- **Spaced review** — everything you get wrong is saved and shown again
- **Listen & read** — 97 chapters with a persistent audio dock; uses the device's neural voice or the built-in Piper AI voice, so it works offline
- **Exam mode** — a 20-question run per course with a score at the end
- **Dark mode**, focus mode (lessons in order) and unlimited hearts
- **Progress tracking**: XP, levels, streaks, weekly activity and six achievements
- **Your own documents** — import PDF, DOCX or TXT notes from your device
- **Offline-first** — bundled content, IndexedDB cache, service worker for the browser build

---

## How to use the app

### 1. Home

Open the app and you land on **Home**. The *Continue learning* card jumps straight to your next unfinished lesson. Below it are your XP, day streak and lessons-completed counters, plus today's XP goal and the four quick tools: Practice, Listen & read, Review and Add notes.

### 2. Learn (library)

Tap **Learn** in the bottom bar to see all courses. Use the search box to filter by course name or code — try `CSC 409` or `security`. Tap a course to open it.

### 3. A course

The course screen shows your progress ring, an *Continue lesson* button and an *Exam* button. There is a **search box** here too: type a lesson title like `cryptography` and only matching lessons appear, with their unit expanded automatically.

Units are collapsed by default except the first one. Tap a unit header to expand/collapse it. Tap a lesson to open it. Lessons unlock in order unless you turn off **Focus mode** in settings.

### 4. A lesson

Each lesson is a short loop:

1. **Flashcards** — read the prompt, answer in your head, tap the card to reveal, then tap *Got it*.
2. **Questions** — multiple choice, true/false, fill-in-the-blank or matching. Pick an answer and tap *Check*. You get immediate feedback and a short explanation.
3. **Finish** — your XP is added, the lesson is marked done, and the next lesson unlocks.

The `∞` counter means you have unlimited hearts, so mistakes never kick you out.

### 5. Practice

**Practice** → *Start* gives you an endless stream of mixed questions from every course. It tracks correct/incorrect and your best streak. There's no timer and no fail state — it's for reps. You can also filter practice to a single course from the course screen.

### 6. Listen & read

Tap **Listen** to browse chapters grouped by course. Open a chapter to read it, then press play on the dock at the bottom. The dock stays in place while you scroll, shows progress, and can speed up or slow down playback. Two offline voices are available — no account, API key or internet needed: the **device voice** uses your phone's installed neural speech voices automatically, and the **Piper AI voice** is a tiny neural model bundled in the app that generates speech on-device (no audio files are shipped). On low-end phones the device voice starts instantly; Piper synthesis can be slower on older hardware.

### 7. Review

**Review** lists every question you've missed. Tap *Fix these* to run a short drill made only from those questions. Clearing a miss removes it from the list.

### 8. You

The **You** tab holds progress, achievements, and all settings: dark mode, focus mode, unlimited hearts, activity week, content update controls and the published content URL. See [Settings](#settings-and-preferences).

---

## Installation

### Android (recommended)

1. Open https://dxtobi.github.io/xcool/ on your phone.
2. Tap **Download for Android**. The file `xcool.apk` is saved.
3. Open the downloaded file. Android will ask to allow installation from "unknown sources" — allow it for your browser or file manager. This is normal for apps installed outside the Play Store.
4. Tap **Install**, then open xcool.

You can also grab the APK from the [latest GitHub release](https://github.com/Dxtobi/xcool/releases/latest).

> The APK is self-signed by this project. Android may show a "unknown developer" warning before install. The app requests no dangerous permissions.

### Browser / PWA

Open https://dxtobi.github.io/xcool/app/ and, in your browser menu, choose **Add to home screen**. It behaves like a normal app and works offline after the first load.

### From source

See [Build from source](#build-from-source).

---

## What's in the content

Content is generated from the source documents in the repository root by `tools/build_content.py`.

| Code | Course | Units | Lessons |
|------|--------|------:|--------:|
| CSC 409 | Computer & Information Security | 14 | 33 |
| CSC 401 | Artificial Intelligence | 10 | 37 |
| CSC 411 | Computer Networks | 9 | 11 |
| CSC 413 | Compilers | 5 | 10 |
| CSC 407 | Queueing Theory | 2 | 5 |

`Queue Model.pdf` is a scanned image with no extractable text, so it is skipped. A warning is recorded in the pack rather than silently producing empty lessons.

The pack contains roughly **644 KB** of structured JSON: courses, units, lessons, flashcards, questions and reader chapters. The build is idempotent — regenerating without changing the source documents produces the same version number.

---

## Offline mode and updates

```
Installed app ──bundled pack.json──▶ immediate offline content
       │
       ├── on launch (online): GET manifest.json
       │        └── version changed? ──▶ GET pack.json ──▶ save to IndexedDB ──▶ swap content
       │
       └── offline / failed request ──▶ keep cached or bundled pack
```

- The **bundled** pack is inside the app (and in the browser shell), so there is never a blank first screen.
- A **cache** in IndexedDB holds the newest downloaded pack. It is used on next launch even if you're offline.
- The **remote manifest** is tiny. The full pack is only downloaded when the version actually changes.
- The app falls back instantly on any network error — it never blocks the UI waiting for a response.
- On the web build, a service worker caches the shell and uses network-first for content files.
- You can force a check with **You → Content updates → Check now**, or clear the cache there.

Default published content URL: `https://dxtobi.github.io/xcool/content`. You can change or clear it in settings. Clearing it makes the app fully bundled/offline.

---

## Where the downloadable files live

Everything published is on the `gh-pages` branch of this repository and served at **https://dxtobi.github.io/xcool/**:

| Path on the site | What it is | Source |
|---|---|---|
| `/` | Download page with instructions | `site/` |
| `/xcool.apk` | Signed, installable Android APK | built by `.github/workflows/android.yml` |
| `/app/` | Full web app (PWA), openable in a browser | `exam-prep-app/www/` |
| `/content/manifest.json` | Tiny version manifest for updates | generated |
| `/content/pack.json` | Full study pack | generated |
| `/content/courses/*.json` | Per-course JSON | generated |

The **same APK** is attached to the [GitHub release](https://github.com/Dxtobi/xcool/releases/latest), and build artifacts are available on each workflow run page under **Actions → Build & Publish xcool**. Artifacts expire after 90 days; the site and releases are permanent.

> **To enable the site:** in the repository, go to **Settings → Pages → Build and deployment**, set *Source* to **Deploy from a branch**, choose **`gh-pages`** and click Save. The branch is created automatically by the workflow; this one toggle makes the URL live.

---

## Adding your own notes

1. Go to **Home → Add notes** (or **Learn → Add**).
2. Choose a PDF, DOCX or TXT file from your device.
3. The document is stored locally and appears alongside the built-in courses in the library.

Your documents never leave the device. They are kept in the app's local storage and are not uploaded anywhere.

---

## Settings and preferences

Found under the **You** tab:

| Setting | What it does |
|---|---|
| Dark mode | Switches the whole app to the dark theme |
| Focus mode | Lessons must be completed in order |
| Unlimited hearts | Never fail out of a lesson (on by default) |
| Content updates | Check now, see the current pack version, or clear the cached pack |
| Published content URL | Override where the app looks for new content; leave empty for fully bundled/offline use |

---

## Build from source

### Requirements

- Node.js 20+
- Python 3.11+ (only for content generation)
- Java 21+ and Android SDK (only for Android builds)

### Web app

```bash
cd exam-prep-app
npm install
npm run serve          # http://localhost:4173
```

### Android APK

```bash
cd exam-prep-app
npm install
npx cap sync android
cd android
./gradlew assembleDebug                    # unsigned debug APK
./gradlew assembleRelease                  # release APK (needs signing env vars, see workflow)
```

Or open the native project with `npx cap open android` and build from Android Studio.

The release signing config reads these environment variables (the project keystore is committed for reproducible builds):

```
XCool_RELEASE_STORE_FILE=android/xcool-release.jks
XCool_RELEASE_STORE_PASSWORD=xcoolApp2026
XCool_RELEASE_KEY_ALIAS=xcool
XCool_RELEASE_KEY_PASSWORD=xcoolApp2026
```

> The committed keystore is for this community build only. If you fork and publish your own app, generate a new keystore and keep it private.

---

## Regenerating the content pack

Content is generated from the root `.docx`/`.pdf` files:

```bash
pip install -r tools/requirements.txt
python3 tools/build_content.py --root . --out exam-prep-app/www
```

This writes:

- `exam-prep-app/www/content/pack.json` — full pack
- `exam-prep-app/www/content/manifest.json` — version manifest
- `exam-prep-app/www/content/courses/*.json` — one file per course
- `exam-prep-app/www/js/data/content.generated.js` — bundled copy for offline use
- `exam-prep-app/www/js/data/content.legacy.js` — compatibility globals

The pack version is a hash of the content only. Timestamps don't affect it, so regeneration is idempotent and installed apps don't download a "new" pack when nothing changed.

---

## CI/CD

Two workflows in `.github/workflows/`:

**`content.yml` — Regenerate Content**
Triggers on changes to source documents or the build script. Installs Python dependencies, rebuilds the pack, commits any changes back to `master`. That commit automatically triggers the publish workflow.

**`android.yml` — Build & Publish xcool**
Triggers on changes under `exam-prep-app/`, `site/`, the source documents, or this README. It installs dependencies, syncs Capacitor, builds debug and signed release APKs, attaches the release APK to a GitHub Release, and deploys the download page, APK, web app and content to `gh-pages`. This is the only workflow that writes to `gh-pages`, so files can't clobber each other.

Both can be run manually from **Actions → Run workflow**.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Android won't install the APK | Enable *Install unknown apps* for your browser/file manager in Android settings. Make sure you downloaded the full file (~a few MB). |
| "App not installed" when updating | Uninstall the old version first, then install again. Use the same APK source (this site or releases) to keep the signature consistent. |
| App shows no lessons | It shipped with a valid pack; if you cleared the cache, go to **You → Content updates → Check now** while online. |
| Reader audio doesn't play | Install a speech engine on your device (Google Text-to-Speech works). The on-device voice is used by default. |
| Content isn't updating | Check **You → Published content URL** — it should be `https://dxtobi.github.io/xcool/content`, or empty for bundled-only mode. |
| The site URL 404s | GitHub Pages must be enabled with source `gh-pages` (see [Where the files live](#where-the-downloadable-files-live)). It can take a minute to go live. |
| Search finds nothing | Search matches lesson and unit titles only; try a shorter term like `security` or `network`. |

---

## Privacy

- No accounts, no login, no analytics, no ads.
- No hardcoded API keys and no cloud voice service. Speech synthesis runs entirely on-device (system neural voice or the bundled Piper model).
- Progress, notes and settings stay in local storage on your device.
- The only network request the app makes is an optional check for a newer content manifest/pack.

---

## Project structure

```
.
├── site/                          # GitHub Pages download page
│   ├── index.html
│   ├── style.css
│   └── fonts/
├── tools/
│   ├── build_content.py           # DOCX/PDF → study pack
│   └── requirements.txt
├── exam-prep-app/
│   ├── www/                       # the app (vanilla JS SPA)
│   │   ├── index.html
│   │   ├── css/style.css          # full design system
│   │   ├── js/
│   │   │   ├── app.js             # hash router + bootstrap
│   │   │   ├── views.js           # all screens
│   │   │   ├── player.js          # lesson/exam/practice engines
│   │   │   ├── content.js         # pack cache + silent updates
│   │   │   ├── storage.js         # progress + preferences
│   │   │   ├── components.js      # UI primitives
│   │   │   └── data/              # generated content
│   │   ├── content/               # published manifest + pack
│   │   ├── fonts/                 # bundled Inter + Space Grotesk
│   │   ├── icons/                 # web app icons
│   │   ├── manifest.webmanifest
│   │   └── sw.js                  # offline service worker
│   ├── android/                   # Capacitor Android project
│   └── capacitor.config.json
└── .github/workflows/
    ├── content.yml
    └── android.yml
```

---

Built for students who want to lock in. 🎯
