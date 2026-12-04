# 🚀 xcool Exam Prep App - Release Checklist

Complete checklist for building and releasing the app with bundled Piper TTS voices.

---

## 📋 Pre-Release Checklist

### 1️⃣ **Environment Setup**

- [ ] Node.js installed (v14+)
- [ ] Python 3 installed
- [ ] Android Studio installed
- [ ] Android SDK configured
- [ ] JAVA_HOME environment variable set
- [ ] Git configured

**Verify:**
```bash
node --version    # Should show v14.x or higher
python3 --version # Should show Python 3.x
java -version     # Should show Java 11+
```

---

### 2️⃣ **Download Voice Models**

- [ ] Run voice download script
- [ ] Verify ONNX Runtime downloaded
- [ ] Verify voice models downloaded
- [ ] Check file sizes

**Commands:**
```bash
cd exam-prep-app
python3 tools/download_piper_voices.py
```

**Verify files exist:**
```bash
ls -la www/js/ort-onnx.min.js           # Should exist (~100 KB)
ls -la www/wasm/ort-wasm.wasm            # Should exist (~2 MB)
ls -la www/voices/en_US-amy-low/model.onnx  # Should exist (~22 MB)
ls -la www/voices/en_GB-alba-low/model.onnx # Should exist (~20 MB)
```

**Expected output:** All files present, no errors in download script

---

### 3️⃣ **Content Verification**

- [ ] Course content generated
- [ ] All lessons accessible
- [ ] Reader chapters present
- [ ] No missing data files

**Verify:**
```bash
ls -la www/js/data/content.generated.js  # Should exist
ls -la www/js/data/index.js              # Should exist
```

**Test in browser:**
```bash
cd www
python3 -m http.server 8000
# Open http://localhost:8000
# Check all courses load
# Check "Listen & Read" works
```

---

### 4️⃣ **TTS System Testing**

#### Test Device TTS (System)
- [ ] Open any chapter in "Listen & Read"
- [ ] Settings → "Device voice · offline · free"
- [ ] Tap "Preview"
- [ ] Verify: Voice plays immediately
- [ ] Adjust speed (0.75×, 1×, 1.25×, 1.5×, 2×)
- [ ] Adjust tone (Deep, Low, Natural, Bright, High)
- [ ] Change voice (if multiple available)
- [ ] All settings work correctly

#### Test Piper AI TTS (Bundled)
- [ ] Settings → "Piper AI · offline · 20-40 MB"
- [ ] Select "Amy · US · 22 MB"
- [ ] Tap "Preview"
- [ ] Verify: Voice plays instantly (no download)
- [ ] Try "Alba · British · 20 MB"
- [ ] Both voices work
- [ ] No network requests (check DevTools → Network)
- [ ] Works offline (disable network, still works)

#### Test ElevenLabs TTS (Cloud)
- [ ] Settings → "ElevenLabs · online · $"
- [ ] Enter API key
- [ ] Enter voice ID
- [ ] Tap "Preview"
- [ ] Verify: Voice plays (requires internet)
- [ ] Audio cached for offline use
- [ ] Test with invalid key (shows error)

#### Test Playback Controls
- [ ] Play/Pause toggle works
- [ ] Stop button works
- [ ] Previous/Next chapter navigation
- [ ] Repeat modes (off, one, all)
- [ ] Auto-play next chapter toggle
- [ ] Settings panel opens/closes
- [ ] Progress indicator updates

---

### 5️⃣ **App Functionality Testing**

#### Core Features
- [ ] Home screen loads
- [ ] XP system works
- [ ] Streak counter updates
- [ ] Hearts system (if not unlimited)
- [ ] Course progress tracked
- [ ] Lessons marked complete

#### Navigation
- [ ] Home → Library
- [ ] Library → Course → Lesson
- [ ] Lesson → Practice/Exam
- [ ] Reader (Listen & Read)
- [ ] Stats (Progress)
- [ ] Settings
- [ ] Back navigation works

#### Study Features
- [ ] Lessons load correctly
- [ ] Flashcards work
- [ ] Practice mode functional
- [ ] Exam mode functional
- [ ] Review mistakes works
- [ ] Progress saved locally

#### Import Features
- [ ] PDF import works
- [ ] DOCX import works
- [ ] Imported courses appear
- [ ] Imported reader chapters work
- [ ] Can delete imported content

---

### 6️⃣ **Android-Specific Testing**

#### Build
- [ ] Clean build succeeds
- [ ] Gradle sync successful
- [ ] No build errors
- [ ] No build warnings (critical ones)

**Commands:**
```bash
cd exam-prep-app
npm run sync
npm run build:android
```

**Verify APK created:**
```bash
ls -la android/app/build/outputs/apk/debug/app-debug.apk
# Should show file ~54 MB
```

#### Installation
- [ ] APK installs on Android 6.0+ device
- [ ] App icon appears
- [ ] App launches successfully
- [ ] No crash on first launch
- [ ] Permissions requested (if needed)

#### Performance
- [ ] App launches in <3 seconds
- [ ] Smooth navigation (no jank)
- [ ] TTS responds quickly
- [ ] No memory leaks (use app 10+ minutes)
- [ ] Battery usage reasonable

#### Offline Testing
- [ ] Enable airplane mode
- [ ] Open app
- [ ] All content accessible
- [ ] Device TTS works
- [ ] Piper TTS works
- [ ] Course progress saved
- [ ] No crashes

---

### 7️⃣ **Quality Assurance**

#### Visual QA
- [ ] No UI glitches
- [ ] Dark mode works
- [ ] Light mode works
- [ ] Responsive layout (different screen sizes)
- [ ] No text overflow
- [ ] Buttons accessible
- [ ] Icons display correctly
- [ ] Fonts load properly

#### Accessibility
- [ ] Screen reader compatible
- [ ] High contrast mode works
- [ ] Touch targets large enough (48×48 dp)
- [ ] Focus navigation works
- [ ] Color blind friendly

#### Error Handling
- [ ] Network errors handled gracefully
- [ ] Invalid input validated
- [ ] API errors show user message
- [ ] No silent failures
- [ ] Error logs helpful

---

### 8️⃣ **Security & Privacy**

- [ ] No API keys in code
- [ ] Sensitive data encrypted (localStorage)
- [ ] HTTPS only for external calls
- [ ] No personal data leaked
- [ ] Permissions minimal
- [ ] Content security policy set

---

### 9️⃣ **Size Verification**

- [ ] APK size under 100 MB
- [ ] Voice models bundled correctly
- [ ] No duplicate files
- [ ] Images optimized
- [ ] Fonts compressed

**Check APK size:**
```bash
du -h android/app/build/outputs/apk/debug/app-debug.apk
# Should show ~54 MB
```

**Analyze APK contents:**
```bash
cd android/app/build/outputs/apk/debug
unzip -l app-debug.apk | grep -E "onnx|wasm|voices"
# Should show bundled voice files
```

---

### 🔟 **Documentation**

- [ ] README updated
- [ ] BUILD_GUIDE updated
- [ ] Release notes prepared
- [ ] User guide updated
- [ ] Chelog updated
- [ ] Known issues documented

---

## 🏗️ Build & Release Process

### Step 1: Final Build

```bash
# Clean previous builds
rm -rf android/app/build
rm -rf www/.godot

# Sync with Capacitor
npm run sync

# Build release APK (signed)
cd android
./gradlew assembleRelease
```

**APK location:**
```
android/app/build/outputs/apk/release/app-release.apk
```

---

### Step 2: Version Management

**Update version in:**
1. `package.json` - version field
2. `android/app/build.gradle` - versionCode & versionName
3. `www/manifest.webmanifest` - version

**Example:**
```json
// package.json
{
  "version": "1.2.0"
}
```

```gradle
// android/app/build.gradle
android {
    defaultConfig {
        versionCode 120  // Increment by 1
        versionName "1.2.0"
    }
}
```

---

### Step 3: Testing on Multiple Devices

**Test on:**
- [ ] Android 6.0 (Marshmallow)
- [ ] Android 8.0 (Oreo)
- [ ] Android 10 (Q)
- [ ] Android 12 (S)
- [ ] Android 14 (latest)

**Device types:**
- [ ] Phone (portrait)
- [ ] Tablet (landscape)
- [ ] Small screen (<5")
- [ ] Large screen (>7")

---

### Step 4: Performance Profiling

**Use Android Profiler:**
1. Open Android Studio
2. Run app on device
3. View → Tool Windows → Profiler
4. Check:
   - [ ] CPU usage <30%
   - [ ] Memory stable (no leaks)
   - [ ] Network efficient
   - [ ] Battery usage low

**Check TTS performance:**
```bash
adb logcat | grep -i "piper\|onnx\|tts"
# Should show no errors
```

---

### Step 5: Release APK Signing

**Debug build (testing):**
```bash
./gradlew assembleDebug
# Uses debug.keystore (auto-generated)
```

**Release build (production):**
```bash
# Create keystore (one-time)
keytool -genkey -v -keystore xcool-release.keystore \
  -alias xcool -keyalg RSA -keysize 2048 -validity 10000

# Sign APK
jarsigner -verbose -sigalg SHA1withRSA -digestalg SHA1 \
  -keystore xcool-release.keystore \
  app-release-unsigned.apk xcool

# Optimize APK
zipalign -v 4 app-release-unsigned.apk app-release.apk
```

---

### Step 6: Distribution

**Option A: Direct Distribution**
```bash
# Upload to your server
scp app-release.apk user@server:/var/www/downloads/

# Share link
https://yourdomain.com/downloads/xcool-v1.2.0.apk
```

**Option B: Google Play Store**
- [ ] Create developer account ($25 one-time)
- [ ] Create app listing
- [ ] Upload APK
- [ ] Add screenshots
- [ ] Write description
- [ ] Set pricing (free)
- [ ] Submit for review

**Option C: Alternative Stores**
- [ ] Amazon Appstore
- [ ] Samsung Galaxy Store
- [ ] F-Droid (open source)
- [ ] APKMirror

---

## 📝 Release Notes Template

```markdown
# xcool v1.2.0 Release Notes

## 🎉 New Features
- Added Piper AI TTS with bundled voice models
- Instant offline voice playback (no downloads!)
- 3 TTS engine options: Device, Piper AI, ElevenLabs
- American and British English voices included

## 🐛 Bug Fixes
- Fixed TTS playback issues on Android 14
- Improved audio caching performance
- Better error handling for voice loading

## 💾 Size: ~54 MB
  - App base: 10 MB
  - ONNX Runtime: 2 MB
  - Voice models: 42 MB

## 🎓 Perfect for offline study!

## 📱 Requirements
- Android 6.0+
- 100 MB storage
- Optional: Internet for ElevenLabs
```

---

## ✅ Final Release Checklist

**Before releasing:**
- [ ] All tests pass
- [ ] APK under 100 MB
- [ ] Voice models bundled
- [ ] Version updated
- [ ] Release notes written
- [ ] Changelog updated
- [ ] APK signed
- [ ] Tested on real device
- [ ] Offline mode works
- [ ] Documentation complete

---

## 🚀 Post-Release

### Monitor
- [ ] Check crash reports
- [ ] Monitor user feedback
- [ ] Track downloads
- [ ] Watch performance metrics

### Support
- [ ] Respond to user issues
- [ ] Document common problems
- [ ] Create FAQ
- [ ] Update troubleshooting guide

### Next Version Planning
- [ ] Collect feature requests
- [ ] Prioritize improvements
- [ ] Plan next release
- [ ] Update roadmap

---

## 🆘 Troubleshooting Common Issues

### Issue: APK too large
**Solution:**
```bash
# Check what's taking space
cd android/app/build/outputs/apk/debug
unzip -l app-debug.apk | sort -n | tail -20

# Remove unused voices
rm -rf www/voices/en_US-amy-medium
# Rebuild
npm run build:android
```

### Issue: Voice not playing
**Solution:**
```bash
# Check files exist
ls -la www/voices/en_US-amy-low/model.onnx

# Check browser console for errors
# Open DevTools → Console
# Look for ONNX or Piper errors

# Test manually
# Browser console:
PiperTTS.loadModel('en_US-amy-low')
  .then(() => console.log('Loaded!'))
  .catch(e => console.error('Failed:', e));
```

### Issue: ONNX Runtime errors
**Solution:**
```bash
# Check WASM files
ls -la www/wasm/ort-wasm.wasm

# Clear browser cache
# Chrome: Ctrl+Shift+Delete
# Reload page

# Try different WASM
# Edit piper-tts.js line:
ONNX_RUNTIME.env.wasm.numThreads = 1;  # Force single thread
```

### Issue: Build fails
**Solution:**
```bash
# Clean everything
rm -rf node_modules
rm -rf android/app/build
rm -rf www/.godot

# Reinstall
npm install

# Rebuild
npm run sync
npm run build:android
```

---

## 📊 Success Metrics

**Track:**
- [ ] Downloads per week
- [ ] Active users (daily/weekly)
- [ ] Session duration
- [ ] TTS usage (engine choice)
- [ ] Crash rate (<1%)
- [ ] User rating (≥4.5 stars)

---

## 🎯 Release Timeline

### Week 1: Preparation
- Day 1-2: Download voice models
- Day 2-3: Test all features
- Day 3-4: Fix bugs found
- Day 4-5: Performance testing
- Day 5: Final build

### Week 2: Release
- Day 1: Build release APK
- Day 2: Install testing
- Day 3: Documentation
- Day 4: Publish/Upload
- Day 5: Announce release

---

## 🎉 You're Ready to Ship!

Follow this checklist step-by-step and you'll have a professional release with:
- ✅ Bundled AI voices
- ✅ Offline-first design
- ✅ Under 100 MB
- ✅ Great user experience

**Good luck with your release!** 🚀
