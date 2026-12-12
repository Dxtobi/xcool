// Text-to-speech abstraction.
// Prefers the native Capacitor TTS plugin on Android; falls back to Web Speech API.
//
// Reading flow: text is split at paragraph boundaries (blank lines) and every
// paragraph is queued into the engine at once with QUEUE_ADD. The engine then
// streams them back-to-back, so there is no stop/start (and no silence) at each
// boundary, and it keeps sentence context for natural punctuation/prosody.
// Only very long paragraphs are cut, at sentence boundaries.
//
// The native plugin has no pause/resume: pause stops the engine, remembers the
// paragraph being spoken, and resume re-queues from that paragraph.
//
// Voice selection: Google's on-device voices include modern neural ones
// (voiceURI like "en-us-x-sfg-local" / "en-us-x-tpf-local"). "Auto" picks the
// best installed English neural voice instead of the bare language default.
window.TTS = (function () {
  var native = null;
  var web = typeof window.speechSynthesis !== "undefined" ? window.speechSynthesis : null;
  var speaking = false, paused = false;
  var queue = [], curIdx = -1; // queue: [{ text, para }]
  var gen = 0; // bumped on pause/stop so in-flight chunk callbacks are ignored
  var doneCb = null;
  var ctx = null; // { opts, resolved } for the current utterance sequence
  var voicesPromise = null; // cached native voice list
  var resolvedCache = {}; // "voiceURI|voiceIdx" -> resolved voice, skips the bridge on later plays
  var warmed = {}; // voiceURI -> true once the engine has loaded that voice
  var warmAt = {}; // voiceURI -> ms timestamp of the warm request

  var QUEUE_ADD = 1; // @capacitor-community/text-to-speech QueueStrategy.Add
  var MAX_PARA = 800; // longer paragraphs are cut at sentence ends
  var MAX_PART = 600;

  // Fastest reliable neural voices on low-end devices first. On the TECNO KF6i
  // "sfg" (Locomel) has no working synthesizer and costs ~6s per utterance in
  // failed fallbacks, while "tpf"/"tpc"/"iom" start in under a second.
  var PREFERRED_URIS = [
    "en-us-x-tpf-local", // multi-seanet neural superpack
    "en-us-x-tpc-local",
    "en-us-x-iom-local",
    "en-us-x-tpd-local",
    "en-us-x-sfg-local" // multi-locomel (may be missing on some devices)
  ];

  var ENQUEUE_DELAY = 1200; // ms before queueing the rest of the chapter

  function getNative() {
    if (native !== null) return native;
    try { native = !!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech); }
    catch (e) { native = false; }
    return native;
  }

  // Paragraph-first chunking. Each chunk remembers which paragraph of the
  // article it came from, so the reader can highlight the paragraph that is
  // actually being spoken (paragraphs are joined with "\n\n" by the reader).
  function splitChunks(text) {
    var paras = String(text).split(/\n{2,}/);
    var out = [];
    for (var pi = 0; pi < paras.length; pi++) {
      var clean = paras[pi].replace(/\s+/g, " ").trim();
      if (!clean) continue;
      if (clean.length <= MAX_PARA) { out.push({ text: clean, para: pi }); continue; }
      // Very long paragraph: break at sentence ends only, never mid-sentence.
      var sentences = clean.split(/(?<=[.!?])\s+/);
      var cur = "";
      sentences.forEach(function (s) {
        var next = cur ? cur + " " + s : s;
        if (cur && next.length > MAX_PART) { out.push({ text: cur, para: pi }); cur = s; }
        else cur = next;
      });
      if (cur) out.push({ text: cur, para: pi });
    }
    return out;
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

  function cacheKey(opts) {
    return (opts.voiceURI || "") + "|" + (opts.voiceIdx == null ? "" : opts.voiceIdx);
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

  function nativeParams(chunk, opts, resolved, withVoice) {
    var p = {
      text: chunk.text,
      lang: (resolved && resolved.voice && resolved.voice.lang) || opts.lang || "en-US",
      rate: opts.rate || 1.0,
      pitch: opts.pitch || 1.0,
      volume: opts.volume == null ? 1.0 : opts.volume,
      queueStrategy: QUEUE_ADD
    };
    // The engine keeps the selected voice for subsequently queued utterances,
    // and passing voice=idx makes the plugin enumerate all voices every call —
    // only the first utterance of a run needs it.
    if (withVoice && resolved && resolved.idx != null) {
      // If the voice was just warmed, the engine already has it selected;
      // re-sending voice=idx makes the engine re-enumerate/reset and can
      // cancel the warm-up that is still loading.
      var wk = (resolved.voice && resolved.voice.voiceURI) || "default";
      if (!(warmAt[wk] && Date.now() - warmAt[wk] < 20000)) p.voice = resolved.idx;
    }
    return p;
  }

  function clearEnqueueTimer() {
    if (ctx && ctx.enqueueTimer) { clearTimeout(ctx.enqueueTimer); ctx.enqueueTimer = null; }
  }

  function playNativeQueue(myGen, startAt) {
    startAt = Math.max(0, startAt || 0);
    var opts = ctx.opts, resolved = ctx.resolved;
    var total = queue.length;
    curIdx = startAt;
    if (opts.onprogress) opts.onprogress(startAt, total, queue[startAt].para);

    function enqueue(i) {
      var promise;
      try {
        promise = window.Capacitor.Plugins.TextToSpeech.speak(
          nativeParams(queue[i], opts, resolved, i === startAt)
        );
      } catch (e) {
        if (i === total - 1 && myGen === gen) finish();
        return;
      }
      promise.then(function () {
        if (myGen !== gen || !speaking || paused) return;
        curIdx = i + 1;
        if (i + 1 < total) {
          if (opts.onprogress) opts.onprogress(i + 1, total, queue[i + 1].para);
        } else {
          finish();
        }
      }).catch(function (e) {
        if (myGen !== gen) return; // cancelled by pause/stop — expected
        console.warn("[TTS] utterance failed:", e && e.message ? e.message : e);
        if (i === total - 1 && speaking && !paused) finish();
      });
    }

    // Start the first paragraph immediately, then queue the rest shortly
    // after. Queueing every paragraph in the same tick makes the engine reset
    // its synthesizer and delays the first word by several seconds; the short
    // delay starts audio right away and the rest still queues long before the
    // first paragraph ends.
    enqueue(startAt);
    if (startAt + 1 < total) {
      clearEnqueueTimer();
      ctx.enqueueTimer = setTimeout(function () {
        if (ctx) ctx.enqueueTimer = null;
        if (myGen !== gen || !speaking || paused) return;
        for (var i = startAt + 1; i < total; i++) enqueue(i);
      }, ENQUEUE_DELAY);
    }
  }

  function speakChunkWeb(chunk, opts, webVoice, onend) {
    var u = new SpeechSynthesisUtterance(chunk.text);
    u.lang = opts.lang || "en-US";
    u.rate = opts.rate || 1.0;
    u.pitch = opts.pitch || 1.0;
    if (webVoice) u.voice = webVoice;
    u.onend = onend || function () {};
    u.onerror = onend || function () {};
    web.speak(u);
  }

  function playWebQueue(myGen, startAt) {
    startAt = Math.max(0, startAt || 0);
    var opts = ctx.opts, resolved = ctx.resolved;
    function step(i) {
      if (myGen !== gen || !speaking || paused) return;
      if (i >= queue.length) { finish(); return; }
      curIdx = i;
      if (opts.onprogress) opts.onprogress(i, queue.length, queue[i].para);
      speakChunkWeb(queue[i], opts, resolved && resolved.webVoice, function () {
        if (myGen !== gen || !speaking || paused) return;
        step(i + 1);
      });
    }
    step(startAt);
  }

  function begin(myGen, startAt) {
    if (getNative()) playNativeQueue(myGen, startAt);
    else if (web) playWebQueue(myGen, startAt);
    else finish();
  }

  // Load the voice list + warm the chosen voice now, before the first Play, so
  // tapping Play starts speaking immediately (the first utterance otherwise
  // pays for voice-list marshalling and the neural pack loading).
  function prime(voiceURI) {
    if (!getNative()) return;
    var opts = { voiceURI: voiceURI || "" };
    var key = cacheKey(opts);
    resolveVoice(opts).then(function (resolved) {
      resolvedCache[key] = resolved;
      if (speaking || paused) return;
      var vkey = (resolved && resolved.voice && resolved.voice.voiceURI) || "default";
      if (warmed[vkey]) return;
      warmed[vkey] = true;
      warmAt[vkey] = Date.now();
      var p = nativeParams({ text: "." }, { rate: 1, pitch: 1, volume: 0 }, resolved, true);
      try {
        var pr = window.Capacitor.Plugins.TextToSpeech.speak(p);
        if (pr && pr.then) pr.then(function () {}, function () { warmed[vkey] = false; warmAt[vkey] = 0; });
      } catch (e) { warmed[vkey] = false; warmAt[vkey] = 0; }
    }).catch(function () {});
  }

  function speak(text, opts) {
    var savedCb = doneCb; // stop() clears it; restore so onDone-set-before-speak still fires
    // Only cancel active playback. Calling stop() while a silent warm-up is
    // still loading the voice throws that work away and re-adds the cold-start
    // delay to the first real paragraph.
    if (speaking || paused) stop();
    doneCb = savedCb;
    opts = opts || {};
    var chunks = splitChunks(text);
    if (!chunks.length) return;
    speaking = true; paused = false;
    queue = chunks; curIdx = -1;
    ctx = { opts: opts, resolved: null };
    var myGen = ++gen;
    var key = cacheKey(opts);
    if (resolvedCache[key]) {
      ctx.resolved = resolvedCache[key];
      begin(myGen, 0);
      return;
    }
    resolveVoice(opts).then(function (resolved) {
      if (myGen !== gen || !speaking) return;
      resolvedCache[key] = resolved;
      ctx.resolved = resolved;
      begin(myGen, 0);
    }).catch(function () {
      if (myGen !== gen || !speaking) return;
      ctx.resolved = { voice: null };
      begin(myGen, 0);
    });
  }

  function finish() {
    clearEnqueueTimer();
    speaking = false; paused = false; queue = []; curIdx = -1; ctx = null;
    var f = doneCb; doneCb = null; if (f) f();
  }

  function nativeStop() {
    if (getNative()) { try { window.Capacitor.Plugins.TextToSpeech.stop(); } catch (e) {} }
    else if (web) { try { web.cancel(); } catch (e) {} }
  }

  // The plugin has no pause: stop the engine and remember the paragraph.
  // Resume re-queues from that paragraph.
  function pause() {
    if (!speaking || paused) return;
    paused = true;
    clearEnqueueTimer();
    gen++; // invalidate the in-flight chunk callbacks
    nativeStop();
  }

  function resume() {
    if (!speaking || !paused || !ctx) return;
    paused = false;
    begin(++gen, curIdx >= 0 ? curIdx : 0);
  }

  function stop() {
    clearEnqueueTimer();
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
    getVoices: getVoices, prime: prime,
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
