// Piper TTS — tiny offline AI voice (neural VITS model, runs entirely on-device).
// The heavy lifting is done by the vendored @realtimex/piper-tts-web bundle
// (www/js/piper.bundle.js, see tools/build_piper_bundle.sh): it brings the real
// espeak-ng phonemizer (wasm/piper_phonemize.*) and ONNX Runtime (wasm/ort-*.wasm),
// and loads the bundled voice model from www/voices/... — no audio files are
// shipped or generated ahead of time; speech is synthesized live, chunk by chunk.
// Public API matches what views.js expects: speak/onDone/stop/pause/resume/
// isSpeaking/isPaused/getVoices/isAvailable/isModelLoaded.
window.PiperTTS = (function () {
  var SPEAKING = false;
  var PAUSED = false;
  var DONE_CB = null;
  var QUEUE = [];
  var QI = 0;
  var CURRENT_AUDIO = null;
  var CURRENT_URL = null;
  var GEN = 0; // bumped on stop() so in-flight synthesis results are discarded
  var SESSIONS = {}; // voiceId -> Promise<TtsSession>
  var READY = {}; // voiceId -> true once session resolved

  var WASM_PATHS = {
    onnxWasm: "../wasm/", // resolved relative to js/piper.bundle.js; bare "wasm/" would be a module specifier
    piperData: "./wasm/piper_phonemize.data",
    piperWasm: "./wasm/piper_phonemize.wasm"
  };

  // Only voices whose model files are bundled in www/voices/ are listed.
  // (The bundle is patched to load models from the local "voices" folder.)
  var VOICE_CATALOG = {
    "en_US-amy-low": {
      name: "Amy (US English)",
      size: "built-in",
      quality: "Good"
    }
  };

  function isAvailable() {
    return !!(window.PiperLib && window.PiperLib.TtsSession);
  }

  function isModelLoaded(voiceId) {
    return !!READY[voiceId];
  }

  function ensureSession(voiceId, onProgress) {
    if (!VOICE_CATALOG[voiceId]) {
      return Promise.reject(new Error("Voice not available offline: " + voiceId));
    }
    if (!isAvailable()) {
      return Promise.reject(new Error("Piper bundle failed to load (js/piper.bundle.js)"));
    }
    if (!SESSIONS[voiceId]) {
      var lastPct = -1;
      SESSIONS[voiceId] = window.PiperLib.TtsSession.create({
        voiceId: voiceId,
        wasmPaths: WASM_PATHS,
        allowLocalModels: true,
        fallbackStrategy: "local",
        progress: function (p) {
          if (onProgress && p && p.total) {
            var pct = Math.round((p.loaded / p.total) * 100);
            if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; onProgress(pct, "Loading AI voice…"); }
          }
        },
        logger: function (t) { console.log("[Piper]", t); }
      }).then(function (session) {
        READY[voiceId] = true;
        return session;
      }).catch(function (e) {
        delete SESSIONS[voiceId]; // allow a retry next time
        throw e;
      });
    }
    return SESSIONS[voiceId];
  }

  function loadModel(voiceId, onProgress) {
    return ensureSession(voiceId, onProgress);
  }

  var PREFETCH = { qi: -1, promise: null }; // next chunk synthesized while the current one plays

  function splitChunks(text) {
    // Paragraph-first so pauses between paragraphs stay natural; each paragraph
    // is then packed into <=180-char pieces for fast first audio. Split on
    // sentence ends only (never on ; or :) so the model keeps its phrasing.
    var paras = String(text).split(/\n{2,}/);
    var chunks = [];
    paras.forEach(function (para) {
      var clean = para.replace(/\s+/g, " ").trim();
      if (!clean) return;
      var sentences = clean.split(/(?<=[.!?])\s+/);
      var cur = "";
      sentences.forEach(function (s) {
        var next = cur ? cur + " " + s : s;
        if (cur && next.length > 180) { chunks.push(cur); cur = s; }
        else cur = next;
      });
      if (cur) chunks.push(cur);
    });
    return chunks;
  }

  function clearAudio() {
    if (CURRENT_AUDIO) { try { CURRENT_AUDIO.pause(); } catch (e) {} CURRENT_AUDIO = null; }
    if (CURRENT_URL) { try { URL.revokeObjectURL(CURRENT_URL); } catch (e) {} CURRENT_URL = null; }
  }

  function finish() {
    SPEAKING = false;
    PAUSED = false;
    QUEUE = [];
    QI = 0;
    var cb = DONE_CB;
    DONE_CB = null;
    if (cb) cb();
  }

  function fail(opts, e) {
    SPEAKING = false;
    PAUSED = false;
    QUEUE = [];
    QI = 0;
    PREFETCH = { qi: -1, promise: null };
    clearAudio();
    if (opts && opts.onerror) opts.onerror(e);
  }

  function playChunk(session, opts, gen) {
    if (gen !== GEN || !SPEAKING) return;
    if (QI >= QUEUE.length) { finish(); return; }
    if (PAUSED) { setTimeout(function () { playChunk(session, opts, gen); }, 150); return; }

    var chunk = QUEUE[QI];
    if (opts.onprogress) opts.onprogress(QI, QUEUE.length);

    // Use the look-ahead result if the previous audio finished synthesizing it.
    var promise;
    if (PREFETCH.qi === QI && PREFETCH.promise) {
      promise = PREFETCH.promise;
      PREFETCH = { qi: -1, promise: null };
    } else {
      promise = session.predict(chunk);
    }

    promise.then(function (blob) {
      if (gen !== GEN || !SPEAKING) return;
      // Honour a pause that happened during synthesis.
      if (PAUSED) {
        var waitPlay = function () {
          if (gen !== GEN || !SPEAKING) return;
          if (PAUSED) { setTimeout(waitPlay, 150); return; }
          startAudio(blob, session, opts, gen);
        };
        waitPlay();
        return;
      }
      startAudio(blob, session, opts, gen);
    }).catch(function (e) {
      if (gen === GEN) fail(opts, e);
    });
  }

  // Synthesize the next chunk while the current one is playing, so the
  // synthesis gap falls behind audio instead of between paragraphs.
  function prefetchNext(session, gen) {
    if (gen !== GEN || !SPEAKING) return;
    var next = QI + 1;
    if (next >= QUEUE.length) { PREFETCH = { qi: -1, promise: null }; return; }
    if (PREFETCH.qi === next) return;
    PREFETCH = { qi: next, promise: session.predict(QUEUE[next]) };
    PREFETCH.promise.catch(function () {
      if (PREFETCH.qi === next) PREFETCH = { qi: -1, promise: null };
    });
  }

  function startAudio(blob, session, opts, gen) {
    clearAudio();
    CURRENT_URL = URL.createObjectURL(blob);
    CURRENT_AUDIO = new Audio(CURRENT_URL);
    CURRENT_AUDIO.onended = function () {
      if (gen !== GEN) return;
      QI++;
      clearAudio();
      playChunk(session, opts, gen);
    };
    CURRENT_AUDIO.onerror = function () {
      if (gen !== GEN) return;
      QI++;
      clearAudio();
      playChunk(session, opts, gen);
    };
    var p = CURRENT_AUDIO.play();
    if (p && p.catch) {
      p.catch(function (e) {
        // pause() interrupts a pending play() with an AbortError — not a failure.
        if (gen !== GEN || PAUSED || !SPEAKING) return;
        fail(opts, e);
      });
    }
    prefetchNext(session, gen);
  }

  function speak(text, opts) {
    opts = opts || {};
    var savedCb = DONE_CB; // stop() clears it; restore so onDone-set-before-speak still fires
    stop();
    DONE_CB = savedCb;
    var voiceId = opts.voice || "en_US-amy-low";
    var chunks = splitChunks(text);
    if (!chunks.length) return;
    if (!isAvailable()) {
      if (opts.onerror) opts.onerror(new Error("Piper bundle not loaded"));
      return;
    }
    SPEAKING = true;
    PAUSED = false;
    QUEUE = chunks;
    QI = 0;
    PREFETCH = { qi: -1, promise: null };
    var gen = ++GEN;
    ensureSession(voiceId, opts.onProgress).then(function (session) {
      playChunk(session, opts, gen);
    }).catch(function (e) {
      console.error("[Piper] session init failed:", e);
      if (gen === GEN) fail(opts, e);
    });
  }

  // Synthesize one chunk to a WAV blob (kept for API compatibility).
  function synthesize(text, voiceId) {
    return ensureSession(voiceId || "en_US-amy-low").then(function (session) {
      return session.predict(text);
    });
  }

  function pause() {
    if (!SPEAKING || PAUSED) return;
    PAUSED = true;
    if (CURRENT_AUDIO && !CURRENT_AUDIO.paused) {
      try { CURRENT_AUDIO.pause(); } catch (e) {}
    }
  }

  function resume() {
    if (!PAUSED) return;
    PAUSED = false;
    if (CURRENT_AUDIO && CURRENT_AUDIO.paused) {
      var p = CURRENT_AUDIO.play();
      if (p && p.catch) p.catch(function () {});
    }
    // If paused between chunks, playChunk's poll loop picks it up.
  }

  function stop() {
    GEN++;
    SPEAKING = false;
    PAUSED = false;
    QUEUE = [];
    QI = 0;
    PREFETCH = { qi: -1, promise: null };
    DONE_CB = null; // a user stop must not fire a stale chapter-done callback later
    clearAudio();
  }

  function onDone(cb) { DONE_CB = cb; }
  function isSpeaking() { return SPEAKING; }
  function isPaused() { return PAUSED; }

  return {
    isAvailable: isAvailable,
    isModelLoaded: isModelLoaded,
    loadModel: loadModel,
    synthesize: synthesize,
    speak: speak,
    pause: pause,
    resume: resume,
    stop: stop,
    onDone: onDone,
    isSpeaking: isSpeaking,
    isPaused: isPaused,
    getVoices: function () {
      return Object.keys(VOICE_CATALOG).map(function (id) {
        var v = VOICE_CATALOG[id];
        return { id: id, name: v.name, size: v.size, quality: v.quality };
      });
    }
  };
})();
