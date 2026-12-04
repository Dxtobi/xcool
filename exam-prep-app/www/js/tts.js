// Text-to-speech abstraction.
// Prefers the native Capacitor TTS plugin on Android; falls back to Web Speech API.
window.TTS = (function () {
  var native = null;
  var web = typeof window.speechSynthesis !== "undefined" ? window.speechSynthesis : null;
  var speaking = false, paused = false, queue = [], qi = 0;
  var doneCb = null;
  var cachedVoices = null;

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

  // List available voices. Normalised: [{ name, lang, idx }] where idx works for native,
  // and `obj` holds the raw web voice object when in web mode.
  function getVoices(cb) {
    if (getNative()) {
      window.Capacitor.Plugins.TextToSpeech.getSupportedVoices()
        .then(function (r) {
          var list = (r.voices || []).map(function (v, i) {
            return { idx: i, name: v.name || ("Voice " + i), lang: v.lang || "" };
          });
          cb(list);
        })
        .catch(function () { cb([]); });
    } else if (web) {
      var vs = web.getVoices() || [];
      if (!vs.length) {
        // Chrome loads voices async
        var handler = function () { web.removeEventListener("voiceschanged", handler); deliver(); };
        web.addEventListener("voiceschanged", handler);
        setTimeout(deliver, 800);
      } else deliver();
      function deliver() {
        var list = vs.map(function (v, i) {
          return { idx: i, name: v.name, lang: v.lang, obj: v };
        });
        cachedVoices = list;
        cb(list);
      }
    } else cb([]);
  }

  function speakChunkNative(chunk, opts) {
    var p = { text: chunk, lang: opts.lang || "en-US", rate: opts.rate || 1.0, pitch: opts.pitch || 1.0 };
    if (opts.voiceIdx) p.voice = opts.voiceIdx;
    return window.Capacitor.Plugins.TextToSpeech.speak(p);
  }
  function speakChunkWeb(chunk, opts, onend) {
    var u = new SpeechSynthesisUtterance(chunk);
    u.lang = opts.lang || "en-US";
    u.rate = opts.rate || 1.0;
    u.pitch = opts.pitch || 1.0;
    if (opts.webVoice) u.voice = opts.webVoice;
    u.onend = onend || function () {};
    u.onerror = onend || function () {};
    web.speak(u);
  }

  function speak(text, opts) {
    stop();
    opts = opts || {};
    var chunks = splitChunks(text);
    if (!chunks.length) return;
    speaking = true; paused = false;
    queue = chunks; qi = 0;

    function next() {
      if (!speaking || qi >= queue.length) { finish(); return; }
      var c = queue[qi++];
      if (opts.onprogress) opts.onprogress(qi - 1, queue.length);
      if (getNative()) {
        speakChunkNative(c, opts).then(function () { next(); }).catch(function () { next(); });
      } else if (web) {
        speakChunkWeb(c, opts, function () { setTimeout(next, 60); });
      } else { finish(); }
    }
    setTimeout(next, 120);
  }

  function finish() { speaking = false; paused = false; queue = []; qi = 0; var f = doneCb; doneCb = null; if (f) f(); }

  function pause() {
    if (getNative()) { try { window.Capacitor.Plugins.TextToSpeech.pause(); paused = true; } catch (e) {} }
    else if (web) { web.pause(); paused = true; }
  }
  function resume() {
    if (getNative()) { try { window.Capacitor.Plugins.TextToSpeech.resume(); paused = false; } catch (e) {} }
    else if (web) { web.resume(); paused = false; }
  }
  function stop() {
    speaking = false; paused = false; queue = []; qi = 0;
    if (getNative()) { try { window.Capacitor.Plugins.TextToSpeech.stop(); } catch (e) {} }
    else if (web) { web.cancel(); }
  }
  function isSpeaking() { return speaking; }
  function isPaused() { return paused; }
  function onDone(cb) { doneCb = cb; }

  return {
    speak: speak, pause: pause, resume: resume, stop: stop,
    isSpeaking: isSpeaking, isPaused: isPaused, onDone: onDone,
    getVoices: getVoices,
    available: function () { return getNative() || !!web; }
  };
})();
