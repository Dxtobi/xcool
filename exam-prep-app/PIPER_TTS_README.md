# Piper TTS Integration - Hybrid Text-to-Speech System

Your xcool exam prep app now features a **hybrid TTS system** that lets users choose between three engines:

## 🎙️ Voice Engine Options

### 1. **Device TTS (Default)** 
- **Size**: 0 MB ✅
- **Quality**: Good (Android 14+ uses Google's neural TTS)
- **Offline**: Yes ✅
- **Cost**: Free ✅
- **Languages**: 40+ languages
- **Setup**: No setup required - uses device's built-in voices

### 2. **Piper AI TTS** 🆕
- **Size**: ~3 MB (runtime) + 20-40 MB per voice model
- **Quality**: Very Good (natural, human-like)
- **Offline**: Yes ✅
- **Cost**: Free ✅
- **Languages**: English (US/UK)
- **Setup**: Voice models download on first use
- **Best for**: Users who want better quality without internet

### 3. **ElevenLabs Cloud**
- **Size**: 0 MB
- **Quality**: Excellent (professional-grade)
- **Offline**: No (requires internet)
- **Cost**: Requires ElevenLabs API key ($)
- **Languages**: Multiple
- **Best for**: Users who want premium quality and have internet

---

## 📱 How Users Can Switch Engines

### In the Reader View:
1. Open any lesson/chapter in the "Listen & Read" section
2. Tap the **Settings** (gear) icon in the bottom dock
3. Select your preferred engine from the dropdown:
   - **Device voice · offline · free**
   - **Piper AI · offline · 20-40 MB**
   - **ElevenLabs · online · $**

### For Piper AI:
1. After selecting "Piper AI", choose a voice:
   - **Amy (US)** - 22 MB - Good quality
   - **Amy Medium (US)** - 42 MB - Better quality
   - **Alba (British)** - 20 MB - British accent
   - **Lessac (US)** - 24 MB - Natural voice

2. Tap **Preview** to test the voice
3. The voice model will download automatically on first use

### For ElevenLabs:
1. Get an API key from [elevenlabs.io](https://elevenlabs.io)
2. Enter your API key and Voice ID in the settings
3. Tap **Preview** to test

---

## 🔧 Technical Details

### How It Works

**Automatic Engine Routing:**
```javascript
var engine = Store.getEngine();

if (engine === "piper") {
  // Load Piper model, synthesize on device
  PiperTTS.speak(text, { voice: selectedVoice });
} else if (engine === "eleven") {
  // Call ElevenLabs API
  ElevenTTS.speak(text, { apiKey, voiceId });
} else {
  // Use built-in device TTS
  TTS.speak(text, { rate, pitch, voice });
}
```

### Piper Architecture

```
User selects Piper → Download ONNX model (cached in IndexedDB)
                     ↓
           Text → Text normalization → ONNX inference
                     ↓
              Float32Array audio → WAV conversion
                     ↓
                  Play audio
```

### File Sizes

| Component | Size |
|-----------|------|
| ONNX Runtime WebAssembly | ~2 MB |
| piper-tts.js | ~15 KB |
| Voice model (low quality) | 20-25 MB |
| Voice model (medium quality) | 40-45 MB |
| **Total (with 1 voice)** | **22-47 MB** |

---

## 🎯 Recommendations

### For Students (App Users)

**Choose Device TTS if:**
- You want zero setup
- You're on a limited data plan
- Your device has good built-in voices

**Choose Piper AI if:**
- You want better voice quality
- You study offline frequently
- You don't mind a one-time download

**Choose ElevenLabs if:**
- You want professional narration
- You have reliable internet
- You're willing to pay for premium quality

### For App Developers

**Benefits of this hybrid approach:**
1. ✅ **Zero initial size impact** - Piper downloads on-demand
2. ✅ **User choice** - Let users pick their quality/cost tradeoff
3. ✅ **Offline-first** - Piper and device TTS work offline
4. ✅ **No forced downloads** - Users opt-in to AI voices
5. ✅ **Graceful fallback** - If Piper fails, falls back to device TTS

---

## 🚀 Adding More Languages

To add more Piper voice models:

1. Find voices at: https://huggingface.co/rhasspy/piper-voices
2. Add to `VOICE_CATALOG` in `piper-tts.js`:
```javascript
'en_US-jenny-low': {
  name: 'Jenny (US English)',
  size: '24 MB',
  quality: 'Good',
  url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/jenny/low/en_US-jenny-low.onnx',
  configUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/jenny/low/en_US-jenny-low.onnx.json'
}
```

---

## 💡 Tips

1. **Pre-download voices**: If you want to ship specific voices, download the .onnx files and include them in your `www/audio/` folder

2. **Quality vs Speed**: "low" quality voices are faster to load and synthesize, "medium" voices sound better

3. **Caching**: Voice models are cached in IndexedDB after first download - they persist across app updates

4. **Fallback**: The app automatically falls back to device TTS if Piper fails to load

---

## 🎉 Result

Your app is now **under 100 MB** while offering users:
- Free offline TTS (Device)
- Premium offline TTS (Piper - optional download)
- Professional cloud TTS (ElevenLabs)

Users choose what's best for their needs! 🎓
