# Voice engines — device neural voice + Piper AI (fully offline)

xcool reads chapters aloud with two on-device engines. There is **no cloud
voice service** (ElevenLabs was removed — no API key, no account, no internet,
and no pre-generated audio files are shipped; both voices synthesize speech
live on the device).

## Engines

### 1. Device voice (default)
- Uses the phone's installed speech engine (Google Text-to-Speech on Android).
- **Auto** voice selection picks the best installed English **neural** voice
  (e.g. `en-us-x-sfg-local` / `en-us-x-tpf-local`) instead of the robotic
  language-default voice. You can also pick a specific voice in the reader's
  voice settings; entries are labelled by voice URI and marked `neural`.
- Instant start, works offline with locally installed voices, free.
- Pause/resume is implemented at chunk level in `js/tts.js` (the native plugin
  has no pause), speed/tone controls pass through to the engine.

### 2. Piper AI voice (bundled tiny neural model)
- A "mini TTS machine": Piper (VITS) neural model `en_US-amy-low`
  (~61 MB, 16 kHz) bundled at `www/voices/en/en_US/amy/low/`.
- Inference runs in the WebView via a vendored bundle of
  `@realtimex/piper-tts-web` (`www/js/piper.bundle.js`) with:
  - the real espeak-ng phonemizer (`www/wasm/piper_phonemize.wasm` + `.data`)
  - ONNX Runtime Web (`www/wasm/ort-wasm-simd-threaded.wasm` + `.mjs`)
  - the model loaded from the local `voices/` folder (bundle patched, single-threaded)
- Rebuild/refresh the bundle with `tools/build_piper_bundle.sh`.
- Wrapper API lives in `www/js/piper-tts.js` (`window.PiperTTS`).
- **Performance note:** first use loads the model (bandwidth-free, from the APK)
  and synthesis speed depends on the CPU. On low-end phones (e.g. TECNO KF6i)
  measured synthesis is slower than realtime — the device voice is the better
  everyday choice there; on newer phones/desktop browsers Piper is realtime.

## Switching engines
Reader → voice settings (sliders icon) → **Engine**:
- `Device voice · offline · free`
- `Piper AI voice · offline · built-in`

Use **Preview** to hear the selected engine before playing a chapter.
