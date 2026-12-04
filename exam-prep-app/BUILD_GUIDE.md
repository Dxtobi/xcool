# 🚀 Building App with Bundled Piper TTS Voices

This guide shows you how to bundle Piper TTS voice models with your app for **instant offline playback** without downloads.

---

## 📦 Option 1: Run the Download Script (Recommended)

### Step 1: Download Voice Models

```bash
cd exam-prep-app
python3 tools/download_piper_voices.py
```

This will:
- ✅ Download ONNX Runtime (~2 MB)
- ✅ Download 2 lightweight voice models (~42 MB total)
- ✅ Save everything to `www/voices/` and `www/wasm/`
- ✅ Create a manifest file for easy management

**What gets downloaded:**
```
www/
├── js/
│   └── ort-onnx.min.js          # ONNX Runtime JS
├── wasm/
│   ├── ort-wasm.wasm            # ONNX WebAssembly
│   └── ort-wasm-simd.wasm       # Optimized WASM (faster)
└── voices/
    ├── en_US-amy-low/
    │   ├── model.onnx           # Amy voice model
    │   └── config.json          # Voice configuration
    ├── en_GB-alba-low/
    │   ├── model.onnx           # Alba voice model
    │   └── config.json
    └── manifest.json            # Voice catalog
```

---

## 📦 Option 2: Manual Download

If the script doesn't work, you can manually download files:

### 1. Create directories
```bash
mkdir -p www/voices/en_US-amy-low
mkdir -p www/voices/en_GB-alba-low
mkdir -p www/wasm
```

### 2. Download ONNX Runtime
```bash
# Download JS
curl -L -o www/js/ort-onnx.min.js \
  https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort.min.js

# Download WASM files
curl -L -o www/wasm/ort-wasm.wasm \
  https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort-wasm.wasm

curl -L -o www/wasm/ort-wasm-simd.wasm \
  https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort-wasm-simd.wasm
```

### 3. Download Voice Models

**Amy (US English - 22 MB):**
```bash
curl -L -o www/voices/en_US-amy-low/model.onnx \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx

curl -L -o www/voices/en_US-amy-low/config.json \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx.json
```

**Alba (British English - 20 MB):**
```bash
curl -L -o www/voices/en_GB-alba-low/model.onnx \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx

curl -L -o www/voices/en_GB-alba-low/config.json \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx.json
```

---

## 🏗️ Build the Android APK

### Step 1: Sync files to Android
```bash
npm run sync
# or: npx cap sync android
```

### Step 2: Build APK
```bash
npm run build:android
# or: cd android && ./gradlew assembleDebug
```

### Step 3: Find the APK
```
android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 📊 Size Breakdown

With bundled voices:

| Component | Size |
|-----------|------|
| **App base** | ~10 MB |
| **ONNX Runtime JS** | ~0.1 MB |
| **ONNX WASM files** | ~2 MB |
| **Amy voice** | ~22 MB |
| **Alba voice** | ~20 MB |
| **Total** | **~54 MB** ✅ |

**Result: Well under 100 MB limit!** 🎉

---

## 🎯 What Changes for Users

### Before (without bundled voices):
1. User selects "Piper AI"
2. User waits for download (20-40 MB)
3. Voice works offline after download

### After (with bundled voices):
1. User selects "Piper AI"
2. **Voice loads instantly** ✨
3. **No download needed!** ✅
4. Works offline immediately

---

## 🔄 How the System Works

The updated `piper-tts.js` now:

1. **Checks for bundled files first**
   ```javascript
   if (voiceInfo.bundled) {
     // Try loading from www/voices/
     var response = await fetch('voices/en_US-amy-low/model.onnx');
     if (response.ok) {
       // Use bundled version - instant!
     }
   }
   ```

2. **Falls back to remote download**
   ```javascript
   catch (e) {
     // If bundled not found, download from Hugging Face
     await fetch('https://huggingface.co/...');
     // Cache in IndexedDB for next time
   }
   ```

---

## 🧪 Testing Bundled Voices

### Test in Browser:
```bash
cd exam-prep-app/www
python3 -m http.server 8000
# Open http://localhost:8000
```

1. Open any chapter in "Listen & Read"
2. Tap gear icon (Settings)
3. Select "Piper AI · offline · 20-40 MB"
4. Choose "Amy · US · 22 MB"
5. Tap "Preview"
6. **Should play instantly!** ✨

### Check Network Tab:
- Open DevTools → Network
- Play a voice
- **No external requests** to huggingface.co ✅

---

## ⚡ Performance Benefits

| Metric | Without Bundle | With Bundle |
|--------|----------------|-------------|
| First load time | Download 20-40 MB | 0 MB download |
| Time to first sound | 30-60 seconds | <2 seconds |
| Offline capable | After first use | Immediately |
| User experience | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |

---

## 🎨 Customization

### Add more voices:

Edit `tools/download_piper_voices.py`:
```python
VOICES = {
    'en_US-amy-low': { ... },
    'en_GB-alba-low': { ... },
    # Add more:
    'en_US-lessac-medium': {
        'name': 'Lessac Medium (US)',
        'url': 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx',
        'configUrl': '...',
        'size': '44 MB'
    }
}
```

Then re-run the script.

### Remove a voice:
Simply delete the folder:
```bash
rm -rf www/voices/en_US-amy-low
```

---

## 🐛 Troubleshooting

### Voice not working?
1. Check files exist:
   ```bash
   ls -la www/voices/en_US-amy-low/
   # Should show: model.onnx, config.json
   ```

2. Check file sizes:
   ```bash
   du -h www/voices/en_US-amy-low/model.onnx
   # Should show: ~22M
   ```

3. Test in browser console:
   ```javascript
   PiperTTS.loadModel('en_US-amy-low', (pct, msg) => console.log(pct, msg))
     .then(() => PiperTTS.synthesize('Hello world', 'en_US-amy-low'))
     .then(wav => console.log('Success!', wav.size));
   ```

### APK too large?
- Remove one voice model (save 20-22 MB)
- Use lower quality voices (8-bit instead of 16-bit)
- Don't bundle voices, let users download on-demand

---

## 🎉 You're All Set!

Your app now has:
- ✅ **Zero-download Piper voices** (bundled)
- ✅ **Instant offline playback**
- ✅ **Under 100 MB** (~54 MB total)
- ✅ **Better user experience**
- ✅ **Professional-grade AI TTS**

Users will love the instant playback! 🚀
