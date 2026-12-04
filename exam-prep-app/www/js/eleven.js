// ElevenLabs TTS engine - plays study material with your chosen cloud voice.
window.ElevenTTS = (function () {
  var audio = null;
  var speaking = false, paused = false;
  var doneCb = null;

  function splitChunks(text) {
    var sentences = String(text).replace(/\s+/g, " ").match(/[^.!?;:]+[.!?;:]*/g) || [String(text)];
    var chunks = [], cur = "";
    // keep requests well under limits
    sentences.forEach(function (s) {
      if ((cur + s).length > 900) { if (cur.trim()) chunks.push(cur.trim()); cur = s; }
      else cur += s;
    });
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }

  function fetchAudio(chunk, apiKey, voiceId, cacheKey) {
    // 1) try on-device cache first (zero API cost)
    var useCache = !!(window.AudioCache && cacheKey);
    var cached = useCache ? window.AudioCache.get(cacheKey) : Promise.resolve(null);
    return cached.then(function (blob) {
      if (blob) { blob._fromCache = true; return blob; }
      // 2) miss -> call API
      return fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId), {
        method: "POST",
        headers: { "xi-api-key": apiKey, "Content-Type": "application/json", "Accept": "audio/mpeg" },
        body: JSON.stringify({
          text: chunk,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true }
        })
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error("HTTP " + r.status + ": " + t.slice(0, 120)); });
        return r.blob();
      }).then(function (b) {
        if (useCache) window.AudioCache.put(cacheKey, b); // save for next time - free
        return b;
      });
    });
  }

  function speak(text, opts) {
    stop();
    opts = opts || {};
    var chunks = splitChunks(text);
    if (!chunks.length) { finish(); return; }
    speaking = true; paused = false;
    var i = 0;

    function next() {
      if (!speaking || i >= chunks.length) { finish(); return; }
      var c = chunks[i++];
      if (opts.onprogress) opts.onprogress(i - 1, chunks.length);
      var ckey = window.AudioCache ? window.AudioCache.key(opts.voiceId, c) : null;
      fetchAudio(c, opts.apiKey, opts.voiceId, ckey)
        .then(function (blob) {
          if (opts.oncache) opts.oncache(!!blob._fromCache);
          return URL.createObjectURL(blob);
        })
        .then(function (url) {
          if (!speaking) { finish(); return; }
          audio = new Audio(url);
          audio.onended = function () { next(); };
          audio.onerror = function () { opts.onerror ? opts.onerror(new Error("audio playback failed")) : finish(); };
          return audio.play();
        })
        .catch(function (e) {
          speaking = false;
          if (opts.onerror) opts.onerror(e); else finish();
        });
    }
    next();
  }

  function finish() { speaking = false; paused = false; var f = doneCb; doneCb = null; if (f) f(); }

  function pause() { if (audio && !audio.paused) { audio.pause(); paused = true; } }
  function resume() { if (audio && audio.paused) { audio.play(); paused = false; } }
  function stop() {
    speaking = false; paused = false;
    if (audio) { try { audio.pause(); } catch (e) {} audio = null; }
  }
  function onDone(cb) { doneCb = cb; }

  function precache(text, apiKey, voiceId, onOk, onFail, onDone) {
    var chunks = splitChunks(text);
    var i = 0, failed = false;
    function next() {
      if (i >= chunks.length) { (onDone || function () {})(); return; }
      var c = chunks[i++];
      var ckey = window.AudioCache ? window.AudioCache.key(voiceId, c) : null;
      fetchAudio(c, apiKey, voiceId, ckey)
        .then(function (blob) { if (!failed && blob._fromCache !== undefined && !blob._fromCache) {} if (onOk && !blob._fromCache) onOk(); next(); })
        .catch(function () { failed = true; if (onFail) onFail(); next(); });
    }
    // skip already-cached quickly: fetchAudio handles cache-hit internally
    next();
  }

  return {
    speak: speak, pause: pause, resume: resume, stop: stop, onDone: onDone,
    precache: precache,
    isSpeaking: function () { return speaking; },
    isPaused: function () { return paused; },
    configured: function (opts) { return !!(opts && opts.apiKey && opts.voiceId); }
  };
})();
