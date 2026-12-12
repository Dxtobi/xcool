// Content packs: bundled at install time, refreshable from a published
// manifest, cached in IndexedDB so updates apply offline too.
window.Content = (function () {
  var DB_NAME = "xcool-content";
  var DB_STORE = "meta";
  var CACHE_KEY = "pack";
  var BUNDLED = window.BUNDLED_CONTENT || { schema: 1, version: "bundled", courses: [], reader: [] };
  var active = BUNDLED;
  var cached = null;
  var dbPromise = null;
  var listeners = [];

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) return resolve(null);
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
    });
    return dbPromise;
  }

  function idbGet(key) {
    return openDB().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(DB_STORE, "readonly");
          var req = tx.objectStore(DB_STORE).get(key);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }

  function idbSet(key, value) {
    return openDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).put(value, key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    });
  }

  function idbDel(key) {
    return openDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).delete(key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    });
  }

  function valid(pack) {
    return !!(pack && pack.schema === 1 && Array.isArray(pack.courses) && Array.isArray(pack.reader));
  }

  function stamp(pack) {
    var t = Date.parse((pack && pack.generatedAt) || "");
    return isNaN(t) ? 0 : t;
  }

  function emit(type, detail) {
    listeners.forEach(function (fn) { try { fn(type, detail); } catch (e) {} });
    try { window.dispatchEvent(new CustomEvent("xcool:content", { detail: { type: type, pack: active } })); } catch (e) {}
  }

  function apply(pack, source) {
    if (!valid(pack)) return false;
    active = pack;
    if (typeof window.applyContentPack === "function") window.applyContentPack(pack);
    emit("apply", { source: source || "bundled", version: pack.version });
    return true;
  }

  function resolveBase() {
    var cfg = window.XCOOL_CONFIG || {};
    var stored = "";
    try { stored = localStorage.getItem("xcool_content_base") || ""; } catch (e) {}
    var base = stored || cfg.contentBase || "";
    if (base) return base.replace(/\/+$/, "");
    // GitHub Pages: the app and its published content share an origin.
    if (/\.github\.io$/i.test(location.hostname)) {
      var path = location.pathname.replace(/\/[^/]*$/, "").replace(/\/+$/, "");
      return location.origin + path + "/content";
    }
    // Capacitor serves from a local origin; a configured base is required.
    return "";
  }

  function setBase(url) {
    try {
      if (url) localStorage.setItem("xcool_content_base", String(url).replace(/\/+$/, ""));
      else localStorage.removeItem("xcool_content_base");
    } catch (e) {}
    emit("base", { base: resolveBase() });
  }

  function getBase() { return resolveBase(); }

  function fetchJSON(url, timeoutMs) {
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, timeoutMs || 9000);
    return fetch(url, { cache: "no-store", signal: controller ? controller.signal : undefined })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .finally(function () { clearTimeout(timer); });
  }

  function init() {
    return idbGet(CACHE_KEY).then(function (pack) {
      if (!valid(pack)) return BUNDLED;
      cached = pack;
      // Use whichever pack is newer. A fresh app release can beat a stale cache.
      if (stamp(pack) >= stamp(BUNDLED) && pack.version !== BUNDLED.version) {
        apply(pack, "cache");
        return pack;
      }
      apply(BUNDLED, "bundled");
      return BUNDLED;
    }).catch(function () {
      apply(BUNDLED, "bundled");
      return BUNDLED;
    });
  }

  function checkForUpdate(opts) {
    opts = opts || {};
    var base = resolveBase();
    if (!base) return Promise.resolve({ status: "unconfigured" });
    var started = Date.now();
    try { localStorage.setItem("xcool_last_check", String(started)); } catch (e) {}
    emit("checking", { base: base });
    var bust = "?t=" + Date.now();
    return fetchJSON(base + "/manifest.json" + bust, opts.timeoutMs)
      .then(function (manifest) {
        try { localStorage.setItem("xcool_remote_manifest", JSON.stringify(manifest)); } catch (e) {}
        if (!manifest || !manifest.version) throw new Error("Manifest is missing a version");
        if (manifest.version === active.version) {
          emit("current", { version: active.version });
          return { status: "current", version: active.version };
        }
        return fetchJSON(base + "/pack.json" + bust, (opts.timeoutMs || 9000) * 2).then(function (pack) {
          if (!valid(pack)) throw new Error("Downloaded pack is not valid");
          if (pack.version !== manifest.version) throw new Error("Pack/manifest version mismatch");
          return idbSet(CACHE_KEY, pack).then(function () {
            cached = pack;
            apply(pack, "remote");
            emit("updated", { version: pack.version, manifest: manifest });
            return { status: "updated", version: pack.version, manifest: manifest };
          });
        });
      })
      .catch(function (err) {
        emit("error", { message: err && err.message });
        return { status: "error", message: (err && err.message) || "Update failed" };
      });
  }

  function clearCache() {
    cached = null;
    return idbDel(CACHE_KEY).then(function () {
      apply(BUNDLED, "bundled");
      return true;
    });
  }

  function info() {
    return {
      version: active.version,
      generatedAt: active.generatedAt,
      courses: (active.courses || []).length,
      lessons: (active.courses || []).reduce(function (n, c) {
        return n + (c.units || []).reduce(function (m, u) { return m + (u.lessons || []).length; }, 0);
      }, 0),
      reader: (active.reader || []).length,
      source: active === BUNDLED ? "bundled" : (cached && cached.version === active.version ? "cache" : "remote"),
      base: resolveBase(),
      cachedVersion: cached && cached.version,
      bundledVersion: BUNDLED.version
    };
  }

  return {
    BUNDLED: BUNDLED,
    init: init,
    apply: apply,
    checkForUpdate: checkForUpdate,
    clearCache: clearCache,
    getBase: getBase,
    setBase: setBase,
    info: info,
    onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }
  };
})();
