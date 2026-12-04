// Piper TTS - Lightweight offline AI text-to-speech
// Uses ONNX Runtime Web for neural network inference
// Size: ~3MB (runtime) + 20-40MB per voice model (downloaded on demand)

window.PiperTTS = (function () {
  var SPEAKING = false;
  var PAUSED = false;
  var MODELS = {};
  var CURRENT_MODEL = null;
  var ONNX_RUNTIME = null;
  var WORKER = null;
  var DONE_CB = null;
  var QUEUE = [];
  var QUEUE_IDX = 0;
  var CURRENT_AUDIO = null;

  // Available voice models (check bundled first, then remote)
  var VOICE_CATALOG = {
    'en_US-amy-low': {
      name: 'Amy (US English)',
      size: '22 MB',
      quality: 'Good',
      bundled: true, // Check for bundled version first
      url: 'voices/en_US-amy-low/model.onnx',
      configUrl: 'voices/en_US-amy-low/config.json',
      remoteUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx',
      remoteConfigUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx.json'
    },
    'en_US-amy-medium': {
      name: 'Amy Medium (US English)',
      size: '42 MB',
      quality: 'Better',
      bundled: false,
      url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx',
      configUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx.json'
    },
    'en_GB-alba-low': {
      name: 'Alba (British English)',
      size: '20 MB',
      quality: 'Good',
      bundled: true, // Check for bundled version first
      url: 'voices/en_GB-alba-low/model.onnx',
      configUrl: 'voices/en_GB-alba-low/config.json',
      remoteUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx',
      remoteConfigUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx.json'
    },
    'en_US-lessac-low': {
      name: 'Lessac (US English)',
      size: '24 MB',
      quality: 'Good',
      bundled: false,
      url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/low/en_US-lessac-low.onnx',
      configUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/low/en_US-lessac-low.onnx.json'
    }
  };

  // Check if Piper is available (ONNX Runtime loaded)
  function isAvailable() {
    return typeof window.ort !== 'undefined' || WORKER !== null;
  }

  // Check if a specific model is loaded
  function isModelLoaded(voiceId) {
    return MODELS[voiceId] !== undefined;
  }

  // Initialize ONNX Runtime WebAssembly
  async function initOnnxRuntime() {
    if (ONNX_RUNTIME) return ONNX_RUNTIME;

    try {
      // Check if ONNX Runtime is already loaded
      if (typeof window.ort === 'undefined') {
        // Try bundled ONNX Runtime first
        try {
          await loadScript('js/ort-onnx.min.js');
        } catch (e) {
          // Fall back to CDN
          console.log('Bundled ONNX Runtime not found, loading from CDN...');
          await loadScript('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort.min.js');
        }
      }

      ONNX_RUNTIME = window.ort;
      
      // Configure WASM files location (use bundled if available)
      if (ONNX_RUNTIME && ONNX_RUNTIME.env) {
        try {
          // Try bundled WASM files
          ONNX_RUNTIME.env.wasm = ONNX_RUNTIME.env.wasm || {};
          ONNX_RUNTIME.env.wasm.numThreads = 1;
          ONNX_RUNTIME.env.wasm.simd = true;
          
          // Check if bundled WASM exists
          var wasmCheck = await fetch('wasm/ort-wasm.wasm', { method: 'HEAD' });
          if (wasmCheck.ok) {
            ONNX_RUNTIME.env.wasm.wasmPaths = 'wasm/';
            console.log('Using bundled WASM files');
          } else {
            console.log('Using CDN WASM files');
          }
        } catch (e) {
          console.log('Using default WASM configuration');
        }
      }
      
      return ONNX_RUNTIME;
    } catch (e) {
      console.error('Failed to load ONNX Runtime:', e);
      throw new Error('ONNX Runtime failed to load. Check your internet connection.');
    }
  }

  // Helper: Load script dynamically
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('Failed to load: ' + src)); };
      document.head.appendChild(script);
    });
  }

  // Download and cache a voice model
  async function loadModel(voiceId, onProgress) {
    if (MODELS[voiceId]) return MODELS[voiceId];

    var voiceInfo = VOICE_CATALOG[voiceId];
    if (!voiceInfo) throw new Error('Unknown voice: ' + voiceId);

    try {
      if (onProgress) onProgress(0, 'Initializing…');

      // Initialize ONNX Runtime (use bundled version if available)
      await initOnnxRuntime();

      if (onProgress) onProgress(20, 'Loading voice model…');

      var modelBuffer, configData;

      // Try bundled version first
      if (voiceInfo.bundled) {
        try {
          if (onProgress) onProgress(30, 'Loading bundled voice…');
          
          var modelResponse = await fetch(voiceInfo.url);
          var configResponse = await fetch(voiceInfo.configUrl);
          
          if (modelResponse.ok && configResponse.ok) {
            modelBuffer = await modelResponse.arrayBuffer();
            configData = await configResponse.json();
            if (onProgress) onProgress(90, 'Initializing bundled voice…');
          } else {
            // Bundled files not found, fall back to remote
            console.log('Bundled voice not found, downloading from remote...');
            throw new Error('Bundled files not available');
          }
        } catch (e) {
          // Fall back to remote download
          console.log('Falling back to remote download:', e.message);
          if (onProgress) onProgress(30, 'Downloading voice model…');
          
          // Check cache first
          var cached = await loadFromCache(voiceId);
          if (cached) {
            modelBuffer = cached.model;
            configData = cached.config;
            if (onProgress) onProgress(90, 'Loading from cache…');
          } else {
            // Download from remote
            var remoteUrl = voiceInfo.remoteUrl || voiceInfo.url;
            var remoteConfigUrl = voiceInfo.remoteConfigUrl || voiceInfo.configUrl;
            
            var modelResponse = await fetch(remoteUrl);
            var configResponse = await fetch(remoteConfigUrl);

            if (!modelResponse.ok || !configResponse.ok) {
              throw new Error('Failed to download voice model');
            }

            modelBuffer = await modelResponse.arrayBuffer();
            configData = await configResponse.json();

            if (onProgress) onProgress(80, 'Caching model…');

            // Save to IndexedDB cache
            await saveToCache(voiceId, modelBuffer, configData);
          }
        }
      } else {
        // Not bundled, download or load from cache
        var cached = await loadFromCache(voiceId);
        if (cached) {
          modelBuffer = cached.model;
          configData = cached.config;
          if (onProgress) onProgress(80, 'Loading from cache…');
        } else {
          if (onProgress) onProgress(30, 'Downloading voice model…');
          
          var modelResponse = await fetch(voiceInfo.url);
          var configResponse = await fetch(voiceInfo.configUrl);

          if (!modelResponse.ok || !configResponse.ok) {
            throw new Error('Failed to download voice model');
          }

          modelBuffer = await modelResponse.arrayBuffer();
          configData = await configResponse.json();

          if (onProgress) onProgress(80, 'Caching model…');
          await saveToCache(voiceId, modelBuffer, configData);
        }
      }

      if (onProgress) onProgress(95, 'Initializing voice…');

      // Create ONNX session
      var session = await ONNX_RUNTIME.InferenceSession.create(modelBuffer, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all'
      });

      MODELS[voiceId] = {
        session: session,
        config: configData,
        info: voiceInfo,
        isBundled: voiceInfo.bundled && modelBuffer !== cached?.model
      };

      if (onProgress) onProgress(100, 'Ready');

      return MODELS[voiceId];
    } catch (e) {
      console.error('Failed to load Piper model:', e);
      throw e;
    }
  }

  // Text to phonemes (simplified - in production use espeak-ng)
  function textToIds(text, config) {
    // This is a simplified version - real implementation needs espeak-ng
    // For now, we'll use a basic character-level approach
    var symbols = config.symbols || [];
    var padId = config.pad_id || 0;
    var ids = [];

    // Normalize text
    text = text.toLowerCase().replace(/[^a-z0-9\s\.,!?']/g, '');

    // Character to ID mapping (simplified)
    for (var i = 0; i < text.length && ids.length < 500; i++) {
      var char = text[i];
      var idx = symbols.indexOf(char);
      if (idx >= 0) {
        ids.push(idx);
      } else if (char === ' ') {
        ids.push(padId);
      }
    }

    return ids;
  }

  // Synthesize text to WAV audio
  async function synthesize(text, voiceId) {
    if (!MODELS[voiceId]) {
      throw new Error('Voice model not loaded. Call loadModel() first.');
    }

    var model = MODELS[voiceId];

    // Convert text to input IDs
    var inputIds = textToIds(text, model.config);
    var inputTensor = new ONNX_RUNTIME.Tensor('int64', Int64Array.from(inputIds.map(Number)), [1, inputIds.length]);

    // Run inference
    var results = await model.session.run({ input: inputTensor });

    // Convert output to audio
    var audioData = results.output.data;
    var sampleRate = model.config.audio.sample_rate || 22050;

    // Convert to WAV format
    var wavBlob = createWav(audioData, sampleRate);
    return wavBlob;
  }

  // Create WAV file from Float32Array
  function createWav(audioData, sampleRate) {
    var buffer = new ArrayBuffer(44 + audioData.length * 2);
    var view = new DataView(buffer);

    // WAV header
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + audioData.length * 2, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, 'data');
    view.setUint32(40, audioData.length * 2, true);

    // Convert float samples to 16-bit PCM
    var offset = 44;
    for (var i = 0; i < audioData.length; i++) {
      var sample = Math.max(-1, Math.min(1, audioData[i]));
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
      view.setInt16(offset, sample, true);
      offset += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  function writeString(view, offset, string) {
    for (var i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  // Split text into chunks
  function splitChunks(text) {
    var sentences = String(text).replace(/\s+/g, ' ').match(/[^.!?;:]+[.!?;:]*/g) || [String(text)];
    var chunks = [], cur = '';
    sentences.forEach(function (s) {
      if ((cur + s).length > 150) {
        if (cur.trim()) chunks.push(cur.trim());
        cur = s;
      } else {
        cur += s;
      }
    });
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }

  // Speak text (synthesize and play)
  async function speak(text, opts) {
    opts = opts || {};
    stop();

    var voiceId = opts.voice || 'en_US-amy-low';
    var chunks = splitChunks(text);
    if (!chunks.length) return;

    SPEAKING = true;
    QUEUE = chunks;
    QUEUE_IDX = 0;

    // Check if model is loaded
    if (!MODELS[voiceId]) {
      try {
        await loadModel(voiceId, opts.onProgress);
      } catch (e) {
        SPEAKING = false;
        if (opts.onerror) opts.onerror(e);
        return;
      }
    }

    async function playNext() {
      if (!SPEAKING || QUEUE_IDX >= QUEUE.length) {
        finish();
        return;
      }

      var chunk = QUEUE[QUEUE_IDX++];
      if (opts.onprogress) opts.onprogress(QUEUE_IDX - 1, QUEUE.length);

      try {
        var wavBlob = await synthesize(chunk, voiceId);
        CURRENT_AUDIO = new Audio(URL.createObjectURL(wavBlob));
        CURRENT_AUDIO.onended = function () {
          setTimeout(playNext, 100);
        };
        CURRENT_AUDIO.onerror = function () {
          playNext();
        };
        await CURRENT_AUDIO.play();
      } catch (e) {
        console.error('Playback error:', e);
        playNext();
      }
    }

    playNext();
  }

  function pause() {
    if (CURRENT_AUDIO && !CURRENT_AUDIO.paused) {
      CURRENT_AUDIO.pause();
      PAUSED = true;
    }
  }

  function resume() {
    if (CURRENT_AUDIO && CURRENT_AUDIO.paused) {
      CURRENT_AUDIO.play();
      PAUSED = false;
    }
  }

  function stop() {
    SPEAKING = false;
    PAUSED = false;
    QUEUE = [];
    QUEUE_IDX = 0;
    if (CURRENT_AUDIO) {
      try { CURRENT_AUDIO.pause(); } catch (e) {}
      CURRENT_AUDIO = null;
    }
  }

  function finish() {
    SPEAKING = false;
    PAUSED = false;
    var cb = DONE_CB;
    DONE_CB = null;
    if (cb) cb();
  }

  function onDone(cb) {
    DONE_CB = cb;
  }

  function isSpeaking() {
    return SPEAKING;
  }

  function isPaused() {
    return PAUSED;
  }

  // IndexedDB cache functions
  async function openCache() {
    return new Promise(function (resolve, reject) {
      var request = indexedDB.open('PiperTTS_Cache', 1);
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () { resolve(request.result); };
      request.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('models')) {
          db.createObjectStore('models');
        }
      };
    });
  }

  async function loadFromCache(voiceId) {
    try {
      var db = await openCache();
      return new Promise(function (resolve) {
        var tx = db.transaction('models', 'readonly');
        var store = tx.objectStore('models');
        var request = store.get(voiceId);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { resolve(null); };
      });
    } catch (e) {
      return null;
    }
  }

  async function saveToCache(voiceId, modelBuffer, configData) {
    try {
      var db = await openCache();
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('models', 'readwrite');
        var store = tx.objectStore('models');
        var request = store.put({ model: modelBuffer, config: configData }, voiceId);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error); };
      });
    } catch (e) {
      console.error('Cache save error:', e);
    }
  }

  // Public API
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
