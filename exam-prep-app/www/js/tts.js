// Text-to-speech abstraction.
// Prefers the native Capacitor TTS plugin on Android; falls back to Web Speech API.
//
// Reading flow (device voice): paragraphs are pre-rendered to cached WAV files
// by the native TtsFile plugin (synthesizeToFile) and played back-to-back as
// plain audio files. Live-speak on this class of phone is not viable for
// fluent reading: the on-device engine synthesizes barely at real time and
// stalls 1-2 s whenever it falls behind playback under memory pressure, even
// for a single continuous utterance. Rendering to disk is several times
// faster than real time, so the next paragraph is always ready before the
// current one ends — gapless, with punctuation flow intact. Rendering starts
// when the reader opens (prefetch) and results are cached, so replays start
// instantly. If rendering fails, playback falls back to the live engine.
//
// Highlighting: in file mode each unit's paragraph is reported as its audio
// starts; in live mode the engine's spoken-word offsets map back to paragraphs
// (and double as the resume point after a pause).
//
// Voice selection: Google's on-device voices include modern neural ones
// (voiceURI like "en-us-x-tpf-local"). "Auto" picks the best installed English
// neural voice instead of the bare language default.
window.TTS = (function () {
  var native = null;
  var web = typeof window.speechSynthesis !== "undefined" ? window.speechSynthesis : null;
  var speaking = false, paused = false;
  var ctx = null; // { opts, resolved, layout, chunks, units, cur, lastAbs, lastPara, resumeAbs, mode, audio, audioStarted }
  var gen = 0; // bumped on pause/stop so in-flight callbacks are ignored
  var doneCb = null;
  var voicesPromise = null; // cached native voice list
  var resolvedCache = {}; // "voiceURI|voiceIdx" -> resolved voice
  var warmed = {}; // voiceURI -> true once the engine has loaded that voice
  var rangeListener = null;

  // --- Pre-rendered file playback -------------------------------------------
  var rendered = {}; // fileKey -> absolute wav path
  var inFlight = {}; // fileKey -> Promise<path> (dedupes prefetch + playback)
  var activeRenders = 0;
  var renderTail = Promise.resolve(); // serializes engine renders (one at a time)
  var synthDiag = { started: 0, done: 0, failed: 0, errors: [] };

  var QUEUE_ADD = 1; // @capacitor-community/text-to-speech QueueStrategy.Add
  // The engine accepts ~4000 chars per utterance. Staying well below that
  // keeps one chapter to a single utterance in live fallback mode.
  var MAX_CHUNK = 3200;
  var MAX_PART = 2800;
  var MAX_FILE_PART = 280; // longest paragraph piece rendered to one file
  // (smaller pieces = first audio sooner on a cold cache; renders still run
  // ahead of playback, so gaps stay inaudible)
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

  function getFilePlugin() {
    try {
      var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TtsFile;
      return p && typeof p.synthesize === "function" ? p : null;
    } catch (e) { return null; }
  }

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

  // Split a long paragraph at sentence boundaries without exceeding maxPart.
  function longSegments(text, start, end, maxPart) {
    var segs = [];
    var body = text.slice(start, end);
    var parts = body.split(/(?<=[.!?])\s+/);
    var pos = start, curStart = start, curLen = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var pieces = [p];
      if (p.length > maxPart) {
        // A single monster sentence: wrap at spaces so nothing overflows.
        pieces = [];
        var words = p.split(" ");
        var line = "";
        for (var k = 0; k < words.length; k++) {
          var nx = line ? line + " " + words[k] : words[k];
          if (line && nx.length > maxPart) { pieces.push(line); line = words[k]; }
          else line = nx;
        }
        if (line) pieces.push(line);
      }
      for (var q = 0; q < pieces.length; q++) {
        var piece = pieces[q];
        if (curLen && curLen + 1 + piece.length > maxPart) {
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

  // Chunks are large slices of the normalised text, starting at `from`
  // (used by the live fallback path).
  function chunksFrom(layout, from) {
    var segs = [];
    for (var i = 0; i < layout.paras.length; i++) {
      var p = layout.paras[i];
      var s = Math.max(p.start, from);
      if (s >= p.end) continue;
      if (p.end - s <= MAX_CHUNK) {
        segs.push([s, p.end]);
      } else {
        var subs = longSegments(layout.text, s, p.end, MAX_PART);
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

  // One unit per paragraph (very long paragraphs split at sentence ends).
  function fileUnits(layout, from) {
    var units = [];
    for (var i = 0; i < layout.paras.length; i++) {
      var p = layout.paras[i];
      var s = Math.max(p.start, from || 0);
      if (s >= p.end) continue;
      if (p.end - s <= MAX_FILE_PART) {
        units.push({ para: p.idx, start: s, end: p.end, text: layout.text.slice(s, p.end) });
      } else {
        var subs = longSegments(layout.text, s, p.end, MAX_FILE_PART);
        for (var k = 0; k < subs.length; k++) {
          units.push({ para: p.idx, start: subs[k][0], end: subs[k][1], text: layout.text.slice(subs[k][0], subs[k][1]) });
        }
      }
    }
    return units;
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

  // ---- Pre-rendering ----------------------------------------------------

  function hashStr(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ("0000000" + h.toString(16)).slice(-8);
  }

  function voiceURIOf(opts, resolved) {
    return (resolved && resolved.voice && resolved.voice.voiceURI) || opts.voiceURI || "auto";
  }

  function fileKey(text, opts, resolved) {
    return "tts-" + hashStr(text + "|" + voiceURIOf(opts, resolved) + "|" +
      (opts.rate || 1) + "|" + (opts.pitch || 1));
  }

  function enqueueRender(taskFn) {
    var run = renderTail.then(taskFn, taskFn);
    renderTail = run.then(function () {}, function () {});
    return run;
  }

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // Render one unit to its cached WAV (deduped + serialized). Resolves path.
  function renderUnit(text, opts, resolved) {
    var key = fileKey(text, opts, resolved);
    if (rendered[key]) return Promise.resolve(rendered[key]);
    if (inFlight[key]) return inFlight[key];
    var plugin = getFilePlugin();
    if (!plugin) return Promise.reject(new Error("TtsFile plugin unavailable"));

    var job = enqueueRender(function () {
      if (rendered[key]) return rendered[key]; // rendered while queued
      synthDiag.started++;
      activeRenders++;
      var attempt = function () {
        return Promise.resolve(plugin.synthesize({
          text: text, name: key,
          rate: opts.rate || 1, pitch: opts.pitch || 1,
          voice: voiceURIOf(opts, resolved) === "auto" ? "" : voiceURIOf(opts, resolved)
        })).then(function (r) {
          rendered[key] = r && r.path;
          synthDiag.done++;
          return rendered[key];
        });
      };
      return attempt().catch(function (err) {
        var m = String(err && (err.message || err));
        if (/cancel/i.test(m)) throw err; // user stopped: do not retry
        // Engine still loading (cold start) or a transient drop: retry once.
        return delay(1200).then(attempt);
      }).then(function (path) {
        activeRenders--;
        return path;
      }, function (err) {
        activeRenders--;
        synthDiag.failed++;
        var m2 = String(err && (err.message || err));
        if (synthDiag.errors.length < 5) synthDiag.errors.push(m2);
        console.warn("[TTS] paragraph render failed:", m2);
        throw err;
      });
    });
    inFlight[key] = job;
    job.then(function () { if (inFlight[key] === job) delete inFlight[key]; },
             function () { if (inFlight[key] === job) delete inFlight[key]; });
    return job;
  }

  // Warm the file cache for a chapter without playing anything: sequential
  // renders while the user is looking at the reader, so Play starts from
  // disk whenever the chapter was opened a few seconds earlier.
  function prefetch(text, opts) {
    var plugin = getFilePlugin();
    if (!getNative() || !plugin) return;
    opts = opts || {};
    var layout = layoutText(text);
    if (!layout.text) return;
    var key = cacheKey(opts);
    var ready = resolvedCache[key]
      ? Promise.resolve(resolvedCache[key])
      : resolveVoice(opts).then(function (r) { resolvedCache[key] = r; return r; });
    ready.then(function (resolved) {
      var units = fileUnits(layout, 0);
      var chain = Promise.resolve();
      units.forEach(function (u) {
        chain = chain.then(function () {
          return renderUnit(u.text, opts, resolved).then(function () {}, function () {});
        });
      });
      return chain;
    }).catch(function () {});
  }

  // ---- File playback ------------------------------------------------------

  function audioSrc(path) {
    try {
      if (window.Capacitor && typeof window.Capacitor.convertFileSrc === "function") {
        return window.Capacitor.convertFileSrc(path);
      }
    } catch (e) {}
    return path;
  }

  function playFiles(myGen) {
    var opts = ctx.opts, resolved = ctx.resolved;
    var units = ctx.units;
    var total = units.length;
    ctx.mode = "file";
    // Kick off every render now; the queue serializes them and the first
    // paragraph is usually already done or finishes within a few seconds.
    units.forEach(function (u) { renderUnit(u.text, opts, resolved).then(function () {}, function () {}); });

    function step(i) {
      if (myGen !== gen || !speaking || !ctx) return;
      if (i >= total) { finish(); return; }
      ctx.cur = i;
      if (paused) return; // resume() re-enters step(ctx.cur)
      var unit = units[i];
      renderUnit(unit.text, opts, resolved).then(function (path) {
        if (myGen !== gen || !speaking || !ctx || paused) return;
        startAudio(i, path);
      }, function () {
        if (myGen !== gen || !speaking || !ctx || paused) return;
        // This paragraph would not render: continue live from here.
        console.warn("[TTS] falling back to live voice at paragraph", unit.para);
        fallbackToLive(myGen, unit.start);
      });
    }

    function startAudio(i, path) {
      var unit = units[i];
      var audio = new Audio(audioSrc(path));
      ctx.audio = audio;
      ctx.audioStarted = false;
      audio.onended = function () {
        if (myGen !== gen || !speaking || !ctx) return;
        ctx.audio = null; ctx.audioStarted = false;
        step(i + 1);
      };
      audio.onerror = function () {
        if (myGen !== gen || !speaking || !ctx) return;
        fallbackToLive(myGen, unit.start);
      };
      ctx.lastPara = unit.para;
      if (opts.onprogress) opts.onprogress(i, total, unit.para);
      var pr = audio.play();
      if (pr && pr.then) pr.then(function () {
        if (myGen !== gen || !ctx || ctx.audio !== audio) return;
        ctx.audioStarted = true;
      }, function (e) {
        if (myGen !== gen || !speaking || paused) return;
        console.warn("[TTS] audio play failed:", e && e.message ? e.message : e);
        fallbackToLive(myGen, unit.start);
      });
      if (audio.paused === false) ctx.audioStarted = true;
    }

    step(0);
  }

  function fallbackToLive(myGen, fromAbs) {
    if (!ctx) return;
    if (ctx.audio) { try { ctx.audio.pause(); } catch (e) {} ctx.audio = null; ctx.audioStarted = false; }
    ctx.mode = "live";
    ctx.retried = false;
    ctx.lastAbs = fromAbs || 0;
    ctx.resumeAbs = fromAbs || 0;
    ctx.chunks = chunksFrom(ctx.layout, fromAbs || 0);
    ctx.cur = 0;
    if (!ctx.chunks.length) { finish(); return; }
    playNative(myGen);
  }

  // ---- Live playback (fallback + browser) --------------------------------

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
    if (getNative() && getFilePlugin()) {
      ctx.units = fileUnits(ctx.layout, 0);
      if (ctx.units.length) { playFiles(myGen); return; }
      finish(); return;
    }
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
      if (speaking || paused || activeRenders > 0) return; // engine busy rendering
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
      chunks: chunksFrom(layout, 0), units: null, cur: 0,
      lastAbs: 0, lastPara: -1, resumeAbs: 0, retried: false,
      mode: "pending", audio: null, audioStarted: false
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
    if (ctx && ctx.audio) { try { ctx.audio.pause(); } catch (e) {} }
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
    gen++; // invalidate in-flight callbacks (render waits / utterance ends)
    if (ctx && ctx.mode === "file") {
      // Exact pause: the audio element keeps its position. Renders continue
      // in the background (they only fill the cache; playback resumes later).
      if (ctx.audio && !ctx.audio.paused) { try { ctx.audio.pause(); } catch (e) {} }
    } else {
      if (ctx) ctx.resumeAbs = wordBackoff(ctx.layout, ctx.lastAbs || 0, 3);
      nativeStop();
    }
  }

  function resume() {
    if (!speaking || !paused || !ctx) return;
    paused = false;
    var myGen = ++gen;
    if (ctx.mode === "file") {
      if (ctx.audio && ctx.audioStarted) {
        var pr = ctx.audio.play();
        if (pr && pr.catch) pr.catch(function () {});
        return;
      }
      ctx.audio = null; ctx.audioStarted = false;
      // Re-enter file playback at the current unit with the new generation.
      playFilesResume(myGen);
      return;
    }
    var from = ctx.resumeAbs || 0;
    ctx.chunks = chunksFrom(ctx.layout, from);
    ctx.cur = 0;
    ctx.retried = false;
    if (!ctx.chunks.length) { finish(); return; }
    playNative(myGen);
  }

  // Resume file playback without re-kicking renders from scratch is handled
  // by renderUnit dedupe inside playFiles; this just re-runs it at ctx.cur.
  function playFilesResume(myGen) {
    var opts = ctx.opts, resolved = ctx.resolved;
    var units = ctx.units;
    var total = units.length;
    function step(i) {
      if (myGen !== gen || !speaking || !ctx) return;
      if (i >= total) { finish(); return; }
      ctx.cur = i;
      if (paused) return;
      var unit = units[i];
      renderUnit(unit.text, opts, resolved).then(function (path) {
        if (myGen !== gen || !speaking || !ctx || paused) return;
        var audio = new Audio(audioSrc(path));
        ctx.audio = audio; ctx.audioStarted = false;
        audio.onended = function () {
          if (myGen !== gen || !speaking || !ctx) return;
          ctx.audio = null; ctx.audioStarted = false;
          step(i + 1);
        };
        audio.onerror = function () {
          if (myGen !== gen || !speaking || !ctx) return;
          fallbackToLive(myGen, unit.start);
        };
        ctx.lastPara = unit.para;
        if (opts.onprogress) opts.onprogress(i, total, unit.para);
        var pr = audio.play();
        if (pr && pr.then) pr.then(function () {
          if (myGen === gen && ctx && ctx.audio === audio) ctx.audioStarted = true;
        }, function () {
          if (myGen === gen && speaking && !paused) fallbackToLive(myGen, unit.start);
        });
      }, function () {
        if (myGen !== gen || !speaking || !ctx || paused) return;
        fallbackToLive(myGen, unit.start);
      });
    }
    step(ctx.cur);
  }

  function stop() {
    clearEnqueueTimer();
    if (ctx && ctx.audio) { try { ctx.audio.pause(); } catch (e) {} }
    var wasFile = !!(ctx && ctx.mode === "file");
    speaking = false; paused = false; ctx = null;
    doneCb = null; // a user stop must not fire a stale chapter-done callback later
    gen++;
    nativeStop();
    // Cancel any in-flight render so a stopped chapter stops consuming the
    // engine; already-rendered paragraphs stay cached for the next play.
    if (wasFile) {
      var plugin = getFilePlugin();
      if (plugin) { try { plugin.stop(); } catch (e) {} }
    }
  }

  function isSpeaking() { return speaking; }
  function isPaused() { return paused; }
  function onDone(cb) { doneCb = cb; }

  return {
    speak: speak, pause: pause, resume: resume, stop: stop,
    isSpeaking: isSpeaking, isPaused: isPaused, onDone: onDone,
    getVoices: getVoices, prime: prime, prefetch: prefetch,
    _diag: function () {
      return {
        synth: synthDiag,
        mode: ctx ? ctx.mode : null,
        cur: ctx ? ctx.cur : -1,
        units: ctx && ctx.units ? ctx.units.length : 0,
        renderedKeys: Object.keys(rendered).length,
        inFlight: Object.keys(inFlight).length,
        audio: !!(ctx && ctx.audio),
        audioTime: ctx && ctx.audio ? ctx.audio.currentTime : null
      };
    },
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
