// Hash router + app bootstrap.
window.Router = (function () {
  var app = document.getElementById("app");
  var TK = null;
  function toast(msg, kind) { if (window.UI && UI.toast) UI.toast(msg, kind); }

  function navBack(exitAtRoot) {
    var cur = location.hash.replace(/^#\/?/, "").split("?")[0] || "home";
    if (cur === "home") {
      if (exitAtRoot && window.CapApp) window.CapApp.exitApp();
      return;
    }
    if (window.history.length > 1) window.history.back();
    else go("home");
  }
  window.NavBack = navBack;

  function setupBack() {
    window.CapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (window.CapApp) window.CapApp.addListener("backButton", function () { navBack(true); });
  }

  function parse() {
    var h = location.hash.replace(/^#\/?/, "");
    var seg = h.split("?")[0] || "home";
    var qs = {};
    var q = h.split("?")[1];
    if (q) q.split("&").forEach(function (p) {
      var kv = p.split("=");
      qs[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
    });
    return { name: seg, params: qs };
  }

  function go(name, params) {
    var h = "#/" + name;
    if (params) {
      var parts = [];
      for (var k in params) parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(params[k]));
      if (parts.length) h += "?" + parts.join("&");
    }
    if (location.hash === h) render();
    else location.hash = h;
  }

  function isImmersive(name, params) {
    if (name === "learn" || name === "exam" || name === "reviewrun" || name === "reader") return true;
    if (name === "practice" && params && params.id) return true;
    return false;
  }

  function courseIdFromLesson(lessonId) {
    var found = null;
    (window.CURRICULUM || []).forEach(function (c) {
      window.allLessons(c).forEach(function (x) { if (x.lesson.id === lessonId) found = c.id; });
    });
    return found;
  }

  function render() {
    if (!app) return;
    var r = parse();
    var immersive = isImmersive(r.name, r.params);
    document.body.classList.toggle("is-immersive", immersive);
    try {
      if (r.name === "home") Views.home(app);
      else if (r.name === "library") Views.library(app);
      else if (r.name === "course") Views.coursePath(app, r.params.id);
      else if (r.name === "learn") {
        var cid = r.params.courseId || r.params.course || courseIdFromLesson(r.params.lessonId || r.params.lesson);
        var lid = r.params.lessonId || r.params.lesson;
        var ref = cid && lid ? window.findLesson(cid, lid) : null;
        if (ref) Player.runLesson(app, ref); else go("library");
      }
      else if (r.name === "exam") Player.runExam(app, r.params.id);
      else if (r.name === "practice") {
        if (r.params.id) Player.runPractice(app, r.params.id);
        else Views.practice(app);
      }
      else if (r.name === "readers") Views.readerList(app);
      else if (r.name === "reader") Views.readerTopic(app, r.params.id);
      else if (r.name === "review") Views.review(app);
      else if (r.name === "reviewrun") Player.runReview(app);
      else if (r.name === "stats" || r.name === "you") Views.stats(app);
      else if (r.name === "import") Views.importDoc(app);
      else Views.home(app);

      if (!immersive) app.appendChild(UI.tabbar(r.name));
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
    } catch (e) {
      console.error(e);
      app.innerHTML = "<div class='fatal'><h1>Something broke</h1><p>" + UI.esc(e && e.message) + "</p><button class='btn btn-primary' onclick='location.hash=\"#/home\";location.reload()'>Back home</button></div>";
    }
  }

  function applyTheme() {
    try { document.body.classList.toggle("dark", !!(window.Store && Store.isDark())); } catch (e) {}
  }

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    setupBack();
    applyTheme();
    if (!location.hash) location.hash = "#/home";

    var ready = window.Content ? Content.init().catch(function () { return null; }) : Promise.resolve(null);
    ready.then(function () {
      render();
      // Warm the on-device TTS engine in the background right after launch.
      // The engine resolves/loads the neural voice once (several seconds on a
      // low-end phone), and doing it here means the first Play in the reader
      // starts speaking almost immediately instead of waiting for it.
      setTimeout(function () {
        try {
          if (window.TTS && window.TTS.prime && Store.getEngine() !== "piper") {
            window.TTS.prime(Store.getVoiceURI());
          }
        } catch (e) {}
      }, 900);
      if (window.Content && window.XCOOL_CONFIG && window.XCOOL_CONFIG.checkOnLaunch) {
        setTimeout(function () {
          if (!navigator.onLine) return;
          Content.checkForUpdate().then(function (r) {
            if (r && r.status === "updated") toast("New content installed ✓", "ok");
          });
        }, 3500);
      }
    });
  }

  window.addEventListener("hashchange", render);

  // Coming back from the background, the TTS service may have been trimmed;
  // re-warm so the next Play is instant.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !window.TTS || !window.TTS.prime) return;
    try {
      if (Store.getEngine() !== "piper") window.TTS.prime(Store.getVoiceURI());
    } catch (e) {}
  });

  if (window.Content) {
    Content.onChange(function (type) {
      if (type !== "apply" && type !== "updated") return;
      var r = parse();
      if (isImmersive(r.name, r.params)) {
        toast("New content installed — it will show after this session");
      } else {
        render();
      }
    });
  }

  // Wait for all scripts to be ready before booting
  function waitForBoot() {
    // Ensure all critical globals are loaded
    if (typeof Views === 'undefined' || typeof UI === 'undefined' || typeof Store === 'undefined') {
      setTimeout(waitForBoot, 10);
      return;
    }
    boot();
  }

  window.addEventListener("DOMContentLoaded", waitForBoot);
  if (document.readyState !== "loading") waitForBoot();

  // Service worker: app shell offline + content refresh for the web build.
  // Skipped on loopback so local development never serves a stale shell.
  var isLoopback = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
  if ("serviceWorker" in navigator && /^https?:/.test(location.protocol) && !isLoopback) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
  if (isLoopback && "serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (list) {
      list.forEach(function (r) { r.unregister(); });
    }).catch(function () {});
  }

  return { go: go, render: render, parse: parse, navBack: navBack };
})();
