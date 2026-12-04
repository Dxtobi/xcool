# 🎨 Visual Guide: Hybrid TTS System

## 📱 User Interface Preview

### Settings Screen (Reader View)

```
┌─────────────────────────────────────────┐
│  ⚙️ SETTINGS                             │
├─────────────────────────────────────────┤
│                                         │
│  Engine                                  │
│  ┌────────────────────────────────────┐ │
│  │ Device voice · offline · free      ▼│ │
│  └────────────────────────────────────┘ │
│                                         │
│  [Device Voice - Selected by Default]   │
│  ┌────────────────────────────────────┐ │
│  │ Device voice · offline · free      │ │
│  │ Piper AI · offline · 20-40 MB      │ │
│  │ ElevenLabs · online · $            │ │
│  └────────────────────────────────────┘ │
│                                         │
│  ─────────────────────────────────────  │
│                                         │
│  Speed                                   │
│  ┌────────────────────────────────────┐ │
│  │ 1×                                 ▼│ │
│  └────────────────────────────────────┘ │
│                                         │
│  Tone (for Device voice)                │
│  ┌────────────────────────────────────┐ │
│  │ Natural                            ▼│ │
│  └────────────────────────────────────┘ │
│                                         │
│  Voice (for Device voice)               │
│  ┌────────────────────────────────────┐ │
│  │ Default voice                      ▼│ │
│  └────────────────────────────────────┘ │
│                                         │
│  Piper voice (shown if Piper selected)  │
│  ┌────────────────────────────────────┐ │
│  │ Amy · US · 22 MB                   ▼│ │
│  └────────────────────────────────────┘ │
│  ┌────────────────────────────────────┐ │
│  │ ○ Amy · US · 22 MB                 │ │
│  │ ○ Amy Med · US · 42 MB             │ │
│  │ ○ Alba · British · 20 MB            │ │
│  │ ○ Lessac · US · 24 MB              │ │
│  └────────────────────────────────────┘ │
│                                         │
│  ElevenLabs (shown if ElevenLabs)       │
│  ┌────────────────────────────────────┐ │
│  │ API Key: [____________________]    │ │
│  │ Voice ID: [____________________]    │ │
│  └────────────────────────────────────┘ │
│                                         │
│  ─────────────────────────────────────  │
│                                         │
│  🔊 Preview  📥 Save audio  🗑️ Clear    │
│                                         │
└─────────────────────────────────────────┘
```

---

## 🔄 How User Flow Works

### Scenario 1: User Selects Device TTS

```
┌─────────────────────┐
│ User opens chapter  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps Settings (⚙️)  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Selects:            │
│ "Device voice"      │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps ▶️ Play        │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Text → Android TTS  │
│ (Instant playback)  │
└─────────────────────┘

Time: <0.5 seconds
Cost: Free
Internet: Optional
```

---

### Scenario 2: User Selects Piper AI (Bundled)

```
┌─────────────────────┐
│ User opens chapter  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps Settings (⚙️)  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Selects:            │
│ "Piper AI"          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Selects voice:      │
│ "Amy · US"          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps 🔊 Preview     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────────────┐
│ App checks bundled files    │
│ (www/voices/en_US-amy-low/) │
└────────────┬────────────────┘
             │
      ┌──────┴─────┐
      │ Found?     │
      └──────┬────┘
             │ Yes
             ▼
┌─────────────────────┐
│ Load model.onnx     │
│ (Already on device) │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ ONNX inference      │
│ Text → Audio        │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Play WAV audio      │
│ (Instant playback)  │
└─────────────────────┘

Time: <2 seconds
Cost: Free
Internet: NOT REQUIRED
Download: None (bundled)
```

---

### Scenario 3: User Selects ElevenLabs (Cloud)

```
┌─────────────────────┐
│ User opens chapter  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps Settings (⚙️)  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Selects:            │
│ "ElevenLabs · $"    │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Enters API key      │
│ Enters Voice ID     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Taps ▶️ Play        │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Send text to API    │
│ (Requires internet) │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Wait 2-5 seconds    │
│ (Network latency)    │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Download MP3 audio  │
│ from ElevenLabs     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Play audio          │
│ Cache for offline   │
└─────────────────────┘

Time: 3-8 seconds
Cost: $0.30 per minute
Internet: REQUIRED
Cache: Saved for next time
```

---

## 📊 Decision Matrix

### Which Engine Should User Choose?

```
                    Device TTS     Piper AI      ElevenLabs
                    ──────────     ─────────     ──────────
Quality             Good ★★☆☆☆    Very Good ★★★★☆  Excellent ★★★★★
Cost                Free          Free          $0.30/min
Speed               Instant       <2 sec        3-8 sec
Offline             ✅ Yes        ✅ Yes        ❌ No
Setup               None          None          API key
Languages           40+           English       Multiple
Voice variety       5-10          4-6           100+
App size impact     0 MB          44 MB         0 MB
Data usage          0 MB          0 MB          5-20 MB/hr
Best for...         Quick listen  Daily study   Premium users
```

---

## 🏗️ Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                         USER APP                            │
│  ┌───────────────────────────────────────────────────────┐ │
│  │                  READER VIEW                           │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │            SETTINGS PANEL                        │ │ │
│  │  │                                                   │ │ │
│  │  │  Engine: [Device|Piper|ElevenLabs]               │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  └───────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
                              │ User plays text
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                      ROUTER LOGIC                           │
│                                                             │
│  if (engine === "piper") {                                 │
│      playWithPiper();                                      │
│  } else if (engine === "elevenlabs") {                     │
│      playWithEleven();                                     │
│  } else {                                                  │
│      playWithDevice();                                     │
│  }                                                         │
└─────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┼─────────────────┐
            │                 │                 │
            ▼                 ▼                 ▼
     ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
     │ DEVICE TTS   │  │ PIPER TTS    │  │ ELEVENLABS   │
     │              │  │              │  │              │
     │ tts.js       │  │ piper-tts.js │  │ eleven.js    │
     │              │  │              │  │              │
     │ ┌──────────┐ │  │ ┌──────────┐ │  │ ┌──────────┐ │
     │ │Android TTS│ │  │ │ONNX Model│ │  │ │API Call  │ │
     │ │  Engine  │ │  │ │  (AI)    │ │  │ │(Cloud)   │ │
     │ └──────────┘ │  │ └──────────┘ │  │ └──────────┘ │
     └──────────────┘  └──────────────┘  └──────────────┘
            │                 │                 │
            │                 │                 │
            └─────────────────┼─────────────────┘
                              ▼
                    ┌──────────────────────┐
                    │   AUDIO PLAYBACK     │
                    │                      │
                    │  <audio> element     │
                    │  or Android MediaPlayer │
                    └──────────────────────┘
```

---

## 💾 File Structure

```
exam-prep-app/
│
├── www/ (Static Web App)
│   ├── index.html (Entry point)
│   ├── css/style.css
│   │
│   ├── js/
│   │   ├── app.js (Router)
│   │   ├── views.js (UI screens)
│   │   ├── storage.js (State management)
│   │   │
│   │   ├── tts.js (Device TTS)
│   │   ├── piper-tts.js (AI TTS) ★ NEW
│   │   ├── eleven.js (Cloud TTS)
│   │   ├── audiocache.js (IndexedDB)
│   │   │
│   │   ├── ort-onnx.min.js (ONNX Runtime) ★ DOWNLOAD
│   │   └── ...other modules
│   │
│   ├── wasm/ (WebAssembly) ★ DOWNLOAD
│   │   ├── ort-wasm.wasm
│   │   └── ort-wasm-simd.wasm
│   │
│   └── voices/ (Bundled Models) ★ DOWNLOAD
│       ├── manifest.json
│       ├── en_US-amy-low/
│       │   ├── model.onnx (22 MB)
│       │   └── config.json
│       └── en_GB-alba-low/
│           ├── model.onnx (20 MB)
│           └── config.json
│
├── android/ (Capacitor Android Project)
│   ├── app/
│   └── build/outputs/apk/
│       └── debug/app-debug.apk (54 MB)
│
├── tools/
│   └── download_piper_voices.py ★ ONE COMMAND
│
└── docs/
    ├── QUICKSTART.md
    ├── BUILD_GUIDE.md
    ├── PIPER_TTS_README.md
    ├── RELEASE_CHECKLIST.md
    ├── IMPLEMENTATION_SUMMARY.md
    └── VISUAL_GUIDE.md (this file)
```

---

## 🚀 Quick Reference Commands

### Setup (One-time)
```bash
cd exam-prep-app
python3 tools/download_piper_voices.py
```

### Build APK
```bash
npm run sync
npm run build:android
```

### Test in Browser
```bash
cd www
python3 -m http.server 8000
# Open http://localhost:8000
```

### Test on Android
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

### Check APK Size
```bash
du -h android/app/build/outputs/apk/debug/app-debug.apk
# Should show: 54M
```

### Check Bundled Files
```bash
ls -la www/voices/*/model.onnx
# Should show files ~22M and ~20M
```

---

## 🎯 Success Criteria

✅ **App launches** in <3 seconds
✅ **Piper voice plays** in <2 seconds
✅ **Device voice plays** instantly
✅ **Offline mode works** (no internet)
✅ **APK size** ~54 MB (<100 MB)
✅ **All voices work** without errors
✅ **Settings persist** across sessions
✅ **Cache saves** for repeat plays

---

## 📝 Memory Aid

**Three Engines:**
```
Device = Default (free, instant)
Piper = Offline AI (bundled, instant)
Eleven = Cloud premium (API key, paid)
```

**Three Setup Steps:**
```
1. Download (python3 download_piper_voices.py)
2. Sync (npm run sync)
3. Build (npm run build:android)
```

**Three Voice Choices:**
```
Amy = US English (natural)
Alba = British English (accent)
Lessac = US English (alternative)
```

---

## 🎊 You're Ready!

This visual guide shows everything you need to understand and use your hybrid TTS system!

**Next:** Run the 3 setup commands and start building! 🚀
