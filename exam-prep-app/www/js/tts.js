// Text-to-speech abstraction.
// Prefers the native Capacitor TTS plugin on Android; falls back to Web Speech API.
// The native plugin has no pause/resume, so pause is implemented here at the
// chunk level: stop the current utterance, remember the chunk, re-speak on resume.
//
// Voice selection: Google's on-device voices include modern neural ones
// (voiceURI like "en-us-x-sfg-local" / "en-us-x-tpf-local"). "Auto" picks the
// best installed English neural voice instead of the bare language default.
window.TTS = (function () {
  var native = null;
  var web = typeof window.speechSynthesis !== "undefined" ? window.speechSynthesis : null;
  var speaking = false, paused = false;
  var queue = [], curIdx = -1;
  var gen = 0; // bumped on pause/stop so in-flight chunk callbacks are ignored
  var doneCb = null;
  var ctx = null; // { opts, voice, webVoice } for the current utterance sequence
  var voicesPromise = null; // cached native voice list

  // Preferred installed neural voices, best first (local = works offline).
  var PREFERRED_URIS = [
    "en-us-x-sfg-local", // multi-locomel neural superpack
    "en-us-x-tpf-local", // multi-seanet neural superpack
    "en-us-x-tpd-local",
    "en-us-x-tpc-local",
    "en-us-x-iom-local"
  ];

  function getNative() {
    if (native !== null) return native;
    try { native = !!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech); }
    catch (e) { native = false; }
    return native;
  }

  function splitChunks(text) {
    var sentences = String(text).replace(/\s+/g, " ").match(/[^.!?;:]+[.!?;:]*/g) || [String(text)];
    var chunks = [], cur = "";
    sentences.forEach(function (s) {
      if ((cur + s).length > 180) { if (cur.trim()) chunks.push(cur.trim()); cur = s; }
      else cur += s;
    });
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }

  function loadNativeVoices() {
    if (!voicesPromise) {
      voicesPromise = window.Capacitor.Plugins.TextToSpeech.getSupportedVoices()
        .then(function (r) { return r.voices || []; })
        .catch(function () { return []; });
    }
    return voicesPromise;
  }

  function pickPreferred(list) {
    if (!list || !list.length) return null;
    var i, j;
    for (i = 0; i < PREFERRED_URIS.length; i++) {
      for (j = 0; j < list.length; j++) {
        if (list[j].voiceURI === PREFERRED_URIS[i]) return { voice: list[j], idx: j };
      }
    }
    // Any installed English neural ("-x-...-local") voice.
    for (j = 0; j < list.length; j++) {
      var v = list[j];
      if (/^en[-_]/i.test(v.lang || "") && /-x-.+-local$/i.test(v.voiceURI || "")) {
        return { voice: v, idx: j };
      }
    }
    return null;
  }

  // List available voices. Normalised:
  // [{ idx, name, lang, voiceURI, localService, isDefault }] — idx is the
  // position in the plugin's full voice list (what the plugin expects).
  function getVoices(cb) {
    if (getNative()) {
      loadNativeVoices().then(function (list) {
        cb(list.map(function (v, i) {
          return {
            idx: i, name: v.name || ("Voice " + i), lang: v.lang || "",
            voiceURI: v.voiceURI || "", localService: !!v.localService, isDefault: !!v.default
          };
        }));
      });
    } else if (web) {
      var deliver = function () {
        var vs = web.getVoices() || [];
        cb(vs.map(function (v, i) {
          return {
            idx: i, name: v.name, lang: v.lang, voiceURI: v.voiceURI || v.name,
            localService: !!v.localService, isDefault: !!v.default, obj: v
          };
        }));
      };
      if (!(web.getVoices() || []).length) {
        var handler = function () { web.removeEventListener("voiceschanged", handler); deliver(); };
        web.addEventListener("voiceschanged", handler);
        setTimeout(deliver, 800);
      } else deliver();
    } else cb([]);
  }

  // Resolve which voice to use: explicit voiceURI/voiceIdx wins; otherwise
  // the preferred installed neural English voice; otherwise language default.
  function resolveVoice(opts) {
    if (!getNative()) {
      var wv = null;
      if (web && opts.voiceURI) {
        (web.getVoices() || []).forEach(function (v) {
          if ((v.voiceURI || v.name) === opts.voiceURI) wv = v;
        });
      }
      return Promise.resolve({ voice: null, webVoice: wv });
    }
    if (opts.voiceURI) {
      return loadNativeVoices().then(function (list) {
        for (var i = 0; i < list.length; i++) {
          if (list[i].voiceURI === opts.voiceURI) return { voice: list[i], idx: i };
        }
        return { voice: null };
      });
    }
    if (opts.voiceIdx != null) {
      return loadNativeVoices().then(function (list) {
        var v = list[opts.voiceIdx];
        return v ? { voice: v, idx: opts.voiceIdx } : { voice: null };
      });
    }
    return loadNativeVoices().then(function (list) {
      return pickPreferred(list) || { voice: null };
    });
  }

  function speakChunkNative(chunk, opts, resolved) {
    var p = {
      text: chunk,
      lang: (resolved && resolved.voice && resolved.voice.lang) || opts.lang || "en-US",
      rate: opts.rate || 1.0,
      pitch: opts.pitch || 1.0
    };
    if (resolved && resolved.idx != null) p.voice = resolved.idx;
    return window.Capacitor.Plugins.TextToSpeech.speak(p);
  }

  function speakChunkWeb(chunk, opts, webVoice, onend) {
    var u = new SpeechSynthesisUtterance(chunk);
    u.lang = opts.lang || "en-US";
    u.rate = opts.rate || 1.0;
    u.pitch = opts.pitch || 1.0;
    if (webVoice) u.voice = webVoice;
    u.onend = onend || function () {};
    u.onerror = onend || function () {};
    web.speak(u);
  }

  function playFrom(i, myGen) {
    if (myGen !== gen || !speaking || paused) return;
    if (i >= queue.length) { finish(); return; }
    curIdx = i;
    if (ctx.opts.onprogress) ctx.opts.onprogress(i, queue.length);
    var advance = function () {
      if (myGen !== gen || !speaking || paused) return;
      setTimeout(function () { playFrom(i + 1, myGen); }, 60);
    };
    if (getNative()) {
      speakChunkNative(queue[i], ctx.opts, ctx.resolved).then(advance).catch(advance);
    } else if (web) {
      speakChunkWeb(queue[i], ctx.opts, ctx.resolved && ctx.resolved.webVoice, advance);
    } else finish();
  }

  function speak(text, opts) {
    var savedCb = doneCb; // stop() clears it; restore so onDone-set-before-speak still fires
    stop();
    doneCb = savedCb;
    opts = opts || {};
    var chunks = splitChunks(text);
    if (!chunks.length) return;
    speaking = true; paused = false;
    queue = chunks; curIdx = -1;
    ctx = { opts: opts, resolved: null };
    var myGen = ++gen;
    resolveVoice(opts).then(function (resolved) {
      if (myGen !== gen || !speaking) return;
      ctx.resolved = resolved;
      playFrom(0, myGen);
    });
  }

  function finish() {
    speaking = false; paused = false; queue = []; curIdx = -1; ctx = null;
    var f = doneCb; doneCb = null; if (f) f();
  }

  function nativeStop() {
    if (getNative()) { try { window.Capacitor.Plugins.TextToSpeech.stop(); } catch (e) {} }
    else if (web) { try { web.cancel(); } catch (e) {} }
  }

  // The plugin has no pause: stop the current utterance and remember the
  // chunk. Resume re-speaks the interrupted chunk from its start.
  function pause() {
    if (!speaking || paused) return;
    paused = true;
    gen++; // invalidate the in-flight chunk callback
    nativeStop();
  }

  function resume() {
    if (!speaking || !paused || !ctx) return;
    paused = false;
    playFrom(curIdx >= 0 ? curIdx : 0, ++gen);
  }

  function stop() {
    speaking = false; paused = false; queue = []; curIdx = -1; ctx = null;
    doneCb = null; // a user stop must not fire a stale chapter-done callback later
    gen++;
    nativeStop();
  }

  function isSpeaking() { return speaking; }
  function isPaused() { return paused; }
  function onDone(cb) { doneCb = cb; }

  return {
    speak: speak, pause: pause, resume: resume, stop: stop,
    isSpeaking: isSpeaking, isPaused: isPaused, onDone: onDone,
    getVoices: getVoices,
    pickPreferredURI: function (cb) {
      if (!getNative()) { cb(null); return; }
      loadNativeVoices().then(function (list) {
        var p = pickPreferred(list);
        cb(p && p.voice ? p.voice.voiceURI : null);
      });
    },
    available: function () { return getNative() || !!web; }
  };
})();
