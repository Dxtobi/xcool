// Text-to-speech abstraction.
// Prefers the native Capacitor TTS plugin on Android; falls back to Web Speech API.
//
// Reading flow: a chapter is normalized (paragraphs joined with blank lines)
// and sent to the engine as one continuous utterance whenever possible. That
// keeps punctuation/prosody natural and removes the stop/start and ~2 s silence
// we used to get at every paragraph boundary. Very long chapters are split
// (only at sentence ends) into large chunks that are queued back-to-back.
//
// Highlighting and pause/resume use the characters the engine reports as it
// speaks: each word's offset maps back to its paragraph, and resume continues
// a few words before the last spoken word.
//
// Voice selection: Google's on-device voices include modern neural ones
// (voiceURI like "en-us-x-sfg-local" / "en-us-x-tpf-local"). "Auto" picks the
// best installed English neural voice instead of the bare language default.
window.TTS = (function () {
  var native = null;
  var web = typeof window.speechSynthesis !== "undefined" ? window.speechSynthesis : null;
  var speaking = false, paused = false;
  var ctx = null; // { opts, resolved, layout, chunks, cur, lastAbs, lastPara, resumeAbs }
  var gen = 0; // bumped on pause/stop so in-flight callbacks are ignored
  var doneCb = null;
  var voicesPromise = null; // cached native voice list
  var resolvedCache = {}; // "voiceURI|voiceIdx" -> resolved voice
  var warmed = {}; // voiceURI -> true once the engine has loaded that voice
  var rangeListener = null;

  var QUEUE_ADD = 1; // @capacitor-community/text-to-speech QueueStrategy.Add
  // The engine accepts ~4000 chars per utterance. Staying well below that
  // keeps one chapter to a single utterance (no internal boundary at all).
  var MAX_CHUNK = 3200;
  var MAX_PART = 2800;
  var ENQUEUE_DELAY = 1200; // ms before queueing the rest of a long chapter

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

  function getNative() {
    if (native !== null) return native;
    try { native = !!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech); }
    catch (e) { native = false; }
    return native;
  }

  function nativePlugin() { return window.Capacitor.Plugins.TextToSpeech; }

  // ---- Text layout ------------------------------------------------------
  // Normalised text plus each paragraph's character range, so an engine
  // character offset can be mapped back to the paragraph being spoken.
  function layoutText(text) {
    var raw = String(text).split(/\n{2,}/);
    var paras = [];
    var norm = "";
    for (var i = 0; i < raw.length; i++) {
      var clean = raw[i].replace(/\s+/g, " ").trim();
      if (!clean) continue;
      if (norm) norm += "\n\n";
      paras.push({ idx: paras.length, start: norm.length, end: norm.length + clean.length });
      norm += clean;
    }
    return { text: norm, paras: paras };
  }

  function paraAt(layout, offset) {
    var list = layout.paras;
    for (var i = list.length - 1; i >= 0; i--) {
      if (offset >= list[i].start) return list[i].idx;
    }
    return 0;
  }

  // Step back a few words so a resumed utterance starts with a little context.
  function wordBackoff(layout, offset, words) {
    var text = layout.text;
    var i = Math.max(0, Math.min(offset, text.length));
    var cut = text.lastIndexOf(" ", i);
    if (cut <= 0) return 0;
    for (var n = 0; n < words; n++) {
      var prev = text.lastIndexOf(" ", cut - 1);
      if (prev <= 0) return 0;
      cut = prev;
    }
    return cut + 1;
  }

  // Character range of the sentence containing (or ending just before) offset.
  function sentenceStart(layout, offset) {
    var text = layout.text;
    var i = Math.max(0, Math.min(offset, text.length));
    var prefix = text.slice(0, i);
    var m = prefix.match(/[\s\S]*[.!?](?=\s|$)/);
    var start = m ? m[0].length : 0;
    while (start < text.length && /\s/.test(text[start])) start++;
    return start;
  }

  // Split a long paragraph at sentence boundaries without exceeding MAX_PART.
  function longSegments(text, start, end) {
    var segs = [];
    var body = text.slice(start, end);
    var parts = body.split(/(?<=[.!?])\s+/);
    var pos = start, curStart = start, curLen = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var pieces = [p];
      if (p.length > MAX_PART) {
        // A single monster sentence: wrap at spaces so nothing overflows.
        pieces = [];
        var words = p.split(" ");
        var line = "";
        for (var k = 0; k < words.length; k++) {
          var nx = line ? line + " " + words[k] : words[k];
          if (line && nx.length > MAX_PART) { pieces.push(line); line = words[k]; }
          else line = nx;
        }
        if (line) pieces.push(line);
      }
      for (var q = 0; q < pieces.length; q++) {
        var piece = pieces[q];
        if (curLen && curLen + 1 + piece.length > MAX_PART) {
          segs.push([curStart, curStart + curLen]);
          curStart = pos;
          curLen = piece.length;
        } else {
          curLen = curLen ? curLen + 1 + piece.length : piece.length;
        }
        pos += piece.length + 1; // normalized text separates parts with one space
      }
    }
    if (curLen) segs.push([curStart, Math.min(end, curStart + curLen)]);
    return segs.filter(function (s) { return s[1] > s[0]; });
  }

  // Chunks are large slices of the normalised text, starting at `from`.
  function chunksFrom(layout, from) {
    var segs = [];
    for (var i = 0; i < layout.paras.length; i++) {
      var p = layout.paras[i];
      var s = Math.max(p.start, from);
      if (s >= p.end) continue;
      if (p.end - s <= MAX_CHUNK) {
        segs.push([s, p.end]);
      } else {
        var subs = longSegments(layout.text, s, p.end);
        for (var k = 0; k < subs.length; k++) segs.push(subs[k]);
      }
    }
    var chunks = [];
    var cur = null;
    for (var j = 0; j < segs.length; j++) {
      var seg = segs[j];
      if (cur && seg[1] - cur.start <= MAX_CHUNK) cur.end = seg[1];
      else { if (cur) chunks.push(cur); cur = { start: seg[0], end: seg[1] }; }
    }
    if (cur) chunks.push(cur);
    for (var c = 0; c < chunks.length; c++) chunks[c].text = layout.text.slice(chunks[c].start, chunks[c].end);
    return chunks;
  }

  // ---- Voices -----------------------------------------------------------

  function loadNativeVoices() {
    if (!voicesPromise) {
      voicesPromise = nativePlugin().getSupportedVoices()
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

  function nativeParams(text, opts, resolved, withVoice) {
    var p = {
      text: text,
      lang: (resolved && resolved.voice && resolved.voice.lang) || opts.lang || "en-US",
      rate: opts.rate || 1.0,
      pitch: opts.pitch || 1.0,
      volume: opts.volume == null ? 1.0 : opts.volume,
      queueStrategy: QUEUE_ADD
    };
    if (withVoice && resolved && resolved.idx != null) p.voice = resolved.idx;
    return p;
  }

  // ---- Playback ---------------------------------------------------------

  function clearEnqueueTimer() {
    if (ctx && ctx.enqueueTimer) { clearTimeout(ctx.enqueueTimer); ctx.enqueueTimer = null; }
  }

  // The engine reports character ranges as it speaks; use them for an exact
  // paragraph highlight and as the resume point after a pause.
  function ensureRangeListener() {
    if (!getNative() || rangeListener) return;
    try {
      nativePlugin().addListener("onRangeStart", function (info) {
        if (!ctx || !speaking || paused) return;
        var chunk = ctx.chunks[ctx.cur];
        if (!chunk) return;
        var abs = chunk.start + (info && info.start ? info.start : 0);
        ctx.lastAbs = abs;
        var para = paraAt(ctx.layout, abs);
        if (para !== ctx.lastPara) {
          ctx.lastPara = para;
          if (ctx.opts.onprogress) ctx.opts.onprogress(ctx.cur, ctx.chunks.length, para);
        }
      }).then(function (h) { rangeListener = h; }, function () {});
    } catch (e) {}
  }

  function playNative(myGen) {
    var total = ctx.chunks.length;
    var opts = ctx.opts, resolved = ctx.resolved;
    ensureRangeListener();

    function enqueue(i) {
      var p;
      try {
        p = nativePlugin().speak(nativeParams(ctx.chunks[i].text, opts, resolved, i === 0));
      } catch (e) {
        if (i === total - 1 && myGen === gen) finish();
        return;
      }
      p.then(function () {
        if (myGen !== gen || !speaking || paused) return;
        ctx.cur = i + 1;
        if (i + 1 < total) {
          var next = ctx.chunks[i + 1];
          if (opts.onprogress) opts.onprogress(i + 1, total, paraAt(ctx.layout, next.start));
        } else {
          finish();
        }
      }).catch(function (e) {
        if (myGen !== gen) return; // cancelled by pause/stop — expected
        console.warn("[TTS] utterance failed:", e && e.message ? e.message : e);
        if (paused || !speaking) return;
        if (i === total - 1) { finish(); return; }
        // The engine dropped mid-chapter (low memory). Continue from the last
        // sentence that was spoken instead of stopping the whole chapter.
        if (ctx.retried) { finish(); return; }
        ctx.retried = true;
        ctx.resumeAbs = sentenceStart(ctx.layout, ctx.lastAbs || ctx.chunks[i].start);
        ctx.chunks = chunksFrom(ctx.layout, ctx.resumeAbs);
        ctx.cur = 0;
        setTimeout(function () {
          if (myGen !== gen || !speaking || paused) return;
          playNative(++gen);
        }, 500);
      });
    }

    ctx.cur = 0;
    var first = ctx.chunks[0];
    ctx.lastPara = paraAt(ctx.layout, first.start);
    if (opts.onprogress) opts.onprogress(0, total, ctx.lastPara);
    enqueue(0);
    if (total > 1) {
      clearEnqueueTimer();
      ctx.enqueueTimer = setTimeout(function () {
        if (ctx) ctx.enqueueTimer = null;
        if (myGen !== gen || !speaking || paused) return;
        for (var i = 1; i < total; i++) enqueue(i);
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

  function playWeb(myGen) {
    var total = ctx.chunks.length;
    var opts = ctx.opts, resolved = ctx.resolved;
    function step(i) {
      if (myGen !== gen || !speaking || paused) return;
      if (i >= total) { finish(); return; }
      ctx.cur = i;
      ctx.lastPara = paraAt(ctx.layout, ctx.chunks[i].start);
      if (opts.onprogress) opts.onprogress(i, total, ctx.lastPara);
      speakChunkWeb(ctx.chunks[i], opts, resolved && resolved.webVoice, function () {
        if (myGen !== gen || !speaking || paused) return;
        step(i + 1);
      });
    }
    step(0);
  }

  function begin(myGen) {
    if (getNative()) playNative(myGen);
    else if (web) playWeb(myGen);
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
      var p = nativeParams(".", { rate: 1, pitch: 1, volume: 0 }, resolved, true);
      try {
        var pr = nativePlugin().speak(p);
        if (pr && pr.then) pr.then(function () {}, function () { warmed[vkey] = false; });
      } catch (e) { warmed[vkey] = false; }
    }).catch(function () {});
  }

  function speak(text, opts) {
    var savedCb = doneCb; // stop() clears it; restore so onDone-set-before-speak still fires
    if (speaking || paused) stop();
    doneCb = savedCb;
    opts = opts || {};
    var layout = layoutText(text);
    if (!layout.text) return;
    speaking = true; paused = false;
    ctx = {
      opts: opts, resolved: null, layout: layout,
      chunks: chunksFrom(layout, 0), cur: 0,
      lastAbs: 0, lastPara: -1, resumeAbs: 0, retried: false
    };
    var myGen = ++gen;
    var key = cacheKey(opts);
    if (resolvedCache[key]) {
      ctx.resolved = resolvedCache[key];
      begin(myGen);
      return;
    }
    resolveVoice(opts).then(function (resolved) {
      if (myGen !== gen || !speaking) return;
      resolvedCache[key] = resolved;
      ctx.resolved = resolved;
      begin(myGen);
    }).catch(function () {
      if (myGen !== gen || !speaking) return;
      ctx.resolved = { voice: null };
      begin(myGen);
    });
  }

  function finish() {
    clearEnqueueTimer();
    speaking = false; paused = false; ctx = null;
    var f = doneCb; doneCb = null; if (f) f();
  }

  function nativeStop() {
    if (getNative()) { try { nativePlugin().stop(); } catch (e) {} }
    else if (web) { try { web.cancel(); } catch (e) {} }
  }

  function pause() {
    if (!speaking || paused) return;
    paused = true;
    clearEnqueueTimer();
    if (ctx) ctx.resumeAbs = wordBackoff(ctx.layout, ctx.lastAbs || 0, 3);
    gen++; // invalidate the in-flight utterance callbacks
    nativeStop();
  }

  function resume() {
    if (!speaking || !paused || !ctx) return;
    paused = false;
    var from = ctx.resumeAbs || 0;
    ctx.chunks = chunksFrom(ctx.layout, from);
    ctx.cur = 0;
    ctx.retried = false;
    if (!ctx.chunks.length) { finish(); return; }
    playNative(++gen);
  }

  function stop() {
    clearEnqueueTimer();
    speaking = false; paused = false; ctx = null;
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
