// Persistent state via localStorage.
(function () {
  var KEY = "examprep_state_v1";
  var DOC_KEY = "examprep_userdocs_v1";

  function todayKey(d) {
    var x = d || new Date();
    return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  }

  function defaults() {
    return {
      xp: 0,
      level: 1,
      hearts: 10,
      maxHearts: 10,
      unlimited: true,
      streak: 0,
      lastPractice: null,
      lessonsDone: {},
      mistakes: {},
      courseProgress: {},
      daily: {},
      dark: false,
      strictMode: false,
      voiceIdx: 0,
      rate: 1.0,
      pitch: 1.0,
      autoNext: true,
      engine: "system",
      elKey: "",
      elVoice: "",
      piperVoice: "en_US-amy-low",
      hfKey: "",
      geminiKey: "",
      groqKey: ""
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      var d = defaults();
      for (var k in d) if (!(k in parsed)) parsed[k] = d[k];
      if (parsed.maxHearts === 5) { parsed.maxHearts = 10; if (parsed.hearts === 5) parsed.hearts = 10; }
      if (parsed.maxHearts < 10) parsed.maxHearts = 10;
      if (!parsed.daily) parsed.daily = {};
      // Never inherit a baked-in provider key from an older build.
      if (parsed.elKey === "sk_37bce7c021eab00e0df081ee3663bec6284965a8279e7a94") parsed.elKey = "";
      if (!parsed.elVoice) parsed.elVoice = "";
      return parsed;
    } catch (e) {
      return defaults();
    }
  }

  var state = load();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function day() {
    var k = todayKey();
    if (!state.daily[k]) state.daily[k] = { xp: 0, lessons: 0, questions: 0 };
    return state.daily[k];
  }

  function pruneDaily() {
    var keys = Object.keys(state.daily).sort();
    while (keys.length > 60) {
      delete state.daily[keys.shift()];
    }
  }

  var Store = {
    get: function () { return state; },
    save: save,
    reset: function () {
      var keep = { dark: state.dark, strictMode: state.strictMode, unlimited: state.unlimited,
        elKey: state.elKey, elVoice: state.elVoice, piperVoice: state.piperVoice,
        hfKey: state.hfKey, geminiKey: state.geminiKey, groqKey: state.groqKey,
        voiceIdx: state.voiceIdx, rate: state.rate, pitch: state.pitch, autoNext: state.autoNext, engine: state.engine };
      state = defaults();
      Object.keys(keep).forEach(function (k) { state[k] = keep[k]; });
      save();
    },
    addXP: function (n) {
      state.xp += n;
      day().xp += n;
      var newLevel = Math.floor(state.xp / 100) + 1;
      if (newLevel > state.level) state.level = newLevel;
      pruneDaily();
      save();
      return newLevel;
    },
    levelProgress: function () {
      var inLevel = state.xp % 100;
      return { inLevel: inLevel, need: 100, level: state.level, pct: inLevel };
    },
    loseHeart: function () {
      if (state.unlimited) return state.hearts;
      if (state.hearts > 0) state.hearts--;
      save();
      return state.hearts;
    },
    isUnlimited: function () { return !!state.unlimited; },
    setUnlimited: function (v) { state.unlimited = !!v; save(); },
    toggleUnlimited: function () { this.setUnlimited(!state.unlimited); return state.unlimited; },
    refillHearts: function () { state.hearts = state.maxHearts; save(); },
    regenHeart: function () { if (state.hearts < state.maxHearts) { state.hearts++; save(); } },
    recordLesson: function (lessonId, correct, total) {
      var rec = state.lessonsDone[lessonId] || { score: 0, total: 0, best: 0, count: 0, done: false };
      rec.count++;
      rec.score = correct;
      rec.total = total;
      if (correct / total >= 0.7) rec.done = true;
      if (correct > rec.best) rec.best = correct;
      state.lessonsDone[lessonId] = rec;
      day().lessons += 1;
      day().questions += total;
      pruneDaily();
      save();
    },
    isLessonDone: function (lessonId) {
      return !!(state.lessonsDone[lessonId] && state.lessonsDone[lessonId].done);
    },
    recordQuestion: function () { day().questions += 1; pruneDaily(); save(); },
    recordMistake: function (key) {
      state.mistakes[key] = (state.mistakes[key] || 0) + 1;
      save();
    },
    mistakeList: function () { return Object.keys(state.mistakes); },
    clearMistake: function (key) { delete state.mistakes[key]; save(); },
    touchStreak: function () {
      var today = new Date().toDateString();
      var yest = new Date(Date.now() - 86400000).toDateString();
      if (state.lastPractice === today) return state.streak;
      if (state.lastPractice === yest) state.streak++;
      else state.streak = 1;
      state.lastPractice = today;
      save();
      return state.streak;
    },
    isUnlocked: function (courseId, lessonIndex) {
      if (!state.strictMode) return true;
      if (lessonIndex === 0) return true;
      var cp = state.courseProgress[courseId] || 0;
      return lessonIndex <= cp;
    },
    unlockUpTo: function (courseId, lessonIndex) {
      var cur = state.courseProgress[courseId] || 0;
      if (lessonIndex > cur) { state.courseProgress[courseId] = lessonIndex; save(); }
    },
    isDark: function () { return !!state.dark; },
    setDark: function (v) { state.dark = !!v; save(); try { document.body.classList.toggle("dark", !!v); } catch (e) {} },
    toggleDark: function () { this.setDark(!state.dark); return state.dark; },
    isStrict: function () { return !!state.strictMode; },
    setStrict: function (v) { state.strictMode = !!v; save(); },
    toggleStrict: function () { this.setStrict(!state.strictMode); return state.strictMode; },
    getVoice: function () { return state.voiceIdx == null ? 0 : state.voiceIdx; },
    setVoice: function (i) { state.voiceIdx = i; save(); },
    getRate: function () { return state.rate || 1.0; },
    setRate: function (r) { state.rate = r; save(); },
    getPitch: function () { return state.pitch == null ? 1.0 : state.pitch; },
    setPitch: function (p) { state.pitch = p; save(); },
    getAutoNext: function () { return state.autoNext !== false; },
    setAutoNext: function (v) { state.autoNext = !!v; save(); },
    getEngine: function () { return state.engine || "system"; },
    setEngine: function (e) { state.engine = e; save(); },
    getElKey: function () { return state.elKey || ""; },
    setElKey: function (k) { state.elKey = k; save(); },
    getElVoice: function () { return state.elVoice || ""; },
    setElVoice: function (v) { state.elVoice = v; save(); },
    getPiperVoice: function () { return state.piperVoice || "en_US-amy-low"; },
    setPiperVoice: function (v) { state.piperVoice = v; save(); },
    getHFKey: function () { return state.hfKey || ""; },
    setHFKey: function (k) { state.hfKey = k; save(); },
    getGeminiKey: function () { return state.geminiKey || ""; },
    setGeminiKey: function (k) { state.geminiKey = k; save(); },
    getGroqKey: function () { return state.groqKey || ""; },
    setGroqKey: function (k) { state.groqKey = k; save(); },

    // 7-day activity for the progress screen.
    activity: function (days) {
      var out = [];
      var n = days || 7;
      for (var i = n - 1; i >= 0; i--) {
        var d = new Date(Date.now() - i * 86400000);
        var k = todayKey(d);
        var rec = state.daily[k] || { xp: 0, lessons: 0, questions: 0 };
        out.push({
          key: k,
          label: ["S", "M", "T", "W", "T", "F", "S"][d.getDay()],
          xp: rec.xp || 0,
          lessons: rec.lessons || 0,
          questions: rec.questions || 0,
          today: i === 0
        });
      }
      return out;
    },
    todayXP: function () { return day().xp; },

    // ---- User docs (dynamic courses from PDF/DOCX) ----
    _loadDocs: function () {
      try {
        var raw = localStorage.getItem(DOC_KEY);
        if (!raw) return { courses: [], reader: [] };
        var p = JSON.parse(raw);
        if (!p.courses) p.courses = [];
        if (!p.reader) p.reader = [];
        return p;
      } catch (e) { return { courses: [], reader: [] }; }
    },
    _saveDocs: function (obj) {
      try { localStorage.setItem(DOC_KEY, JSON.stringify(obj)); } catch (e) {}
    },
    getUserCourses: function () { return this._loadDocs().courses; },
    getUserReader: function () { return this._loadDocs().reader; },
    saveUserCourse: function (course, readerEntries) {
      var docs = this._loadDocs();
      docs.courses.push(course);
      if (readerEntries && readerEntries.length) docs.reader = docs.reader.concat(readerEntries);
      this._saveDocs(docs);
      try {
        if (window.reloadCurriculum) window.reloadCurriculum();
        else {
          if (window.CURRICULUM) window.CURRICULUM.push(course);
          if (window.READER && readerEntries) Array.prototype.push.apply(window.READER, readerEntries);
        }
      } catch (e) {}
    },
    deleteUserCourse: function (courseId) {
      var docs = this._loadDocs();
      var c = docs.courses.find(function (x) { return x.id === courseId; });
      docs.courses = docs.courses.filter(function (x) { return x.id !== courseId; });
      if (c) {
        var pref = c.id + "-l";
        docs.reader = docs.reader.filter(function (r) { return r.id.indexOf(pref) !== 0 && r.course !== c.title; });
        Object.keys(state.lessonsDone).forEach(function (k) { if (k.indexOf(c.id) === 0 || k.indexOf(pref) === 0) delete state.lessonsDone[k]; });
        Object.keys(state.mistakes).forEach(function (k) { if (k.indexOf(c.id) === 0) delete state.mistakes[k]; });
        delete state.courseProgress[courseId];
        save();
      }
      this._saveDocs(docs);
      try { if (window.reloadCurriculum) window.reloadCurriculum(); } catch (e) {}
    },
    clearAllUserDocs: function () {
      try { localStorage.removeItem(DOC_KEY); } catch (e) {}
      try { if (window.reloadCurriculum) window.reloadCurriculum(); } catch (e) {}
    }
  };

  window.Store = Store;
  window.DOC_KEY = DOC_KEY;
})();
