// Lesson, exam, practice and review engines.
window.Player = (function () {
  var el = UI.el, clear = UI.clear, icon = UI.icon, toast = UI.toast;

  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function normalize(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  }

  function promptText(q) {
    if (q && q.q) return q.q;
    if (q && q.type === "match") return "Match each term to its definition.";
    return "Answer the question.";
  }

  function promptHtml(s) {
    return UI.esc(s).replace(/____/g, '<span class="blank">____</span>');
  }

  function typeLabel(q) {
    if (q.type === "mc") return "Multiple choice";
    if (q.type === "tf") return "True or false";
    if (q.type === "fill") return "Fill the gap";
    if (q.type === "match") return "Match the pairs";
    return "Question";
  }

  function heartsChip(n, max) {
    if (Store.isUnlimited()) {
      return el("span", { class: "hearts-chip unlimited" }, [icon("heart", "", 15), el("span", { text: "∞" })]);
    }
    return el("span", { class: "hearts-chip" + (n <= 2 ? " low" : "") }, [icon("heart", "", 15), el("span", { text: n + "/" + max })]);
  }

  // ---------------------------------------------------------- renderers
  function renderMC(q, onAnswered) {
    var wrap = el("div", { class: "question-card" });
    var chosen = null, locked = false;
    var grid = el("div", { class: "answers" });
    var opts = shuffle(q.options.map(function (t, i) { return { t: t, i: i }; }));
    opts.forEach(function (o, idx) {
      var b = el("button", { class: "answer", onclick: function () {
        if (locked) return;
        chosen = o.i;
        Array.prototype.forEach.call(grid.children, function (c) { c.classList.remove("is-selected"); });
        b.classList.add("is-selected");
        onAnswered();
      } }, [
        el("span", { class: "answer-key", text: String.fromCharCode(65 + idx) }),
        el("span", { class: "answer-text", text: o.t }),
        el("span", { class: "answer-mark" })
      ]);
      grid.appendChild(b);
    });
    wrap.appendChild(grid);
    return {
      node: wrap,
      answered: function () { return chosen !== null; },
      check: function () {
        locked = true;
        Array.prototype.forEach.call(grid.children, function (c, idx) {
          var oi = opts[idx].i;
          var mark = c.querySelector(".answer-mark");
          if (oi === q.answer) { c.classList.add("is-correct"); mark.innerHTML = icon("check", "", 16).outerHTML; }
          else if (oi === chosen) { c.classList.add("is-wrong"); mark.innerHTML = icon("x", "", 16).outerHTML; }
        });
        return chosen === q.answer;
      },
      reveal: function () { return q.explain || ""; }
    };
  }

  function renderTF(q, onAnswered) {
    var wrap = el("div", { class: "question-card" });
    var chosen = null, locked = false;
    var grid = el("div", { class: "answers tf" });
    [["True", true, "check"], ["False", false, "x"]].forEach(function (p) {
      var b = el("button", { class: "answer tf-answer", onclick: function () {
        if (locked) return;
        chosen = p[1];
        Array.prototype.forEach.call(grid.children, function (c) { c.classList.remove("is-selected"); });
        b.classList.add("is-selected");
        onAnswered();
      } }, [el("span", { class: "answer-key" }, [icon(p[2], "", 18)]), el("span", { class: "answer-text", text: p[0] })]);
      grid.appendChild(b);
    });
    wrap.appendChild(grid);
    return {
      node: wrap,
      answered: function () { return chosen !== null; },
      check: function () {
        locked = true;
        Array.prototype.forEach.call(grid.children, function (c, idx) {
          var val = idx === 0;
          if (val === q.answer) c.classList.add("is-correct");
          else if (val === chosen) c.classList.add("is-wrong");
        });
        return chosen === q.answer;
      },
      reveal: function () { return q.explain || ""; }
    };
  }

  function renderFill(q, onAnswered) {
    var wrap = el("div", { class: "question-card" });
    var input = el("input", { class: "answer-input", type: "text", placeholder: "Type your answer", autocomplete: "off", spellcheck: "false" });
    input.oninput = function () { onAnswered(); };
    input.onkeydown = function (e) { if (e.key === "Enter" && input.value.trim()) onAnswered(true); };
    wrap.appendChild(input);
    return {
      node: wrap,
      answered: function () { return input.value.trim().length > 0; },
      check: function () {
        var val = normalize(input.value);
        var ok = (q.accept || []).some(function (a) { return normalize(a) === val; });
        input.disabled = true;
        input.classList.add(ok ? "is-correct" : "is-wrong");
        return ok;
      },
      reveal: function () { return (q.accept ? "Answer: " + q.accept[0] + ". " : "") + (q.explain || ""); }
    };
  }

  function renderMatch(q, onAnswered) {
    var wrap = el("div", { class: "question-card" });
    var pairs = shuffle(q.pairs || []);
    var all = shuffle(pairs.map(function (p) { return p[1]; }));
    var selects = [];
    var list = el("div", { class: "match-list" });
    var locked = false;

    pairs.forEach(function (pair) {
      var sel = el("select", { class: "match-select" });
      sel.appendChild(el("option", { value: "", text: "Choose the match…" }));
      all.forEach(function (def) { sel.appendChild(el("option", { value: def, text: def })); });
      sel.onchange = function () { onAnswered(); };
      selects.push({ term: pair[0], right: pair[1], sel: sel });
      list.appendChild(el("div", { class: "match-row" }, [
        el("div", { class: "match-term", text: pair[0] }),
        sel
      ]));
    });
    wrap.appendChild(list);

    return {
      node: wrap,
      answered: function () { return selects.every(function (s) { return !!s.sel.value; }); },
      check: function () {
        locked = true;
        var ok = 0;
        selects.forEach(function (s) {
          var good = s.sel.value === s.right;
          s.sel.classList.add(good ? "is-correct" : "is-wrong");
          s.sel.disabled = true;
          if (good) ok++;
        });
        this._score = ok / Math.max(1, selects.length);
        return ok === selects.length;
      },
      reveal: function () { return q.explain || "Match each term to its definition."; },
      isMulti: true
    };
  }

  function rendererFor(q, onAnswered) {
    if (q.type === "mc") return renderMC(q, onAnswered);
    if (q.type === "tf") return renderTF(q, onAnswered);
    if (q.type === "fill") return renderFill(q, onAnswered);
    if (q.type === "match") return renderMatch(q, onAnswered);
    return renderMC(q, onAnswered);
  }

  function playerShell(onClose, label) {
    var bar = el("span", { class: "player-bar-fill", style: { width: "0%" } });
    var count = el("span", { class: "player-count", text: "" });
    var heartsWrap = el("span", { class: "player-hearts" });
    var head = el("header", { class: "player-top" }, [
      el("button", { class: "icon-btn", onclick: onClose, "aria-label": "Close" }, [icon("x", "", 20)]),
      el("div", { class: "player-progress" }, [bar]),
      count,
      heartsWrap
    ]);
    var eyebrow = el("div", { class: "player-eyebrow", text: label || "" });
    var body = el("div", { class: "player-body" });
    var feedback = el("div", { class: "player-feedback" });
    var action = el("button", { class: "btn btn-primary btn-block", disabled: true, onclick: function () {} }, ["Check"]);
    var foot = el("footer", { class: "player-foot" }, [feedback, action]);
    var root = el("div", { class: "player" }, [head, el("div", { class: "player-scroll" }, [eyebrow, body]), foot]);
    function setProgress(pct, text) {
      bar.style.width = Math.max(0, Math.min(100, pct)) + "%";
      if (text !== undefined) count.textContent = text;
    }
    function setHearts(node) { clear(heartsWrap); if (node) heartsWrap.appendChild(node); }
    return { root: root, body: body, eyebrow: eyebrow, feedback: feedback, action: action, setProgress: setProgress, setHearts: setHearts };
  }

  // ------------------------------------------------------------ LESSON
  function runLesson(app, ref) {
    var lesson = ref.lesson, course = ref.course;
    var cards = (lesson.cards || []).slice();
    var questions = (lesson.questions || []).slice();
    var totalSteps = cards.length + questions.length;
    var step = 0, qIndex = 0, correct = 0;
    var hearts = Store.get().hearts;
    var shell;

    clear(app);

    function close() {
      if (confirm("Leave this lesson? Progress here won't be saved.")) {
        if (window.NavBack) window.NavBack(false); else Router.go("course", { id: course.id });
      }
    }

    shell = playerShell(close, course.code + " · " + lesson.title);
    app.appendChild(shell.root);
    shell.setHearts(heartsChip(hearts, Store.get().maxHearts));

    function render() {
      shell.setProgress((step / totalSteps) * 100, (Math.min(step + 1, totalSteps)) + " / " + totalSteps);
      clear(shell.body);
      clear(shell.feedback);
      shell.feedback.className = "player-feedback";
      shell.action.disabled = true;
      shell.action.className = "btn btn-primary btn-block";
      shell.action.innerHTML = "";
      shell.action.textContent = "Check";
      shell.action.onclick = function () {};
      if (step < cards.length) renderCard(cards[step]);
      else renderQuestion(questions[qIndex]);
    }

    function renderCard(card) {
      shell.eyebrow.textContent = "FLASHCARD " + (step + 1) + " OF " + cards.length;
      var flipped = false;
      var back = el("div", { class: "flash-back" }, [
        el("div", { class: "flash-label", text: "ANSWER" }),
        el("div", { class: "flash-text", text: card.back })
      ]);
      var cardEl = el("div", { class: "flashcard", role: "button", tabindex: "0", onclick: function () { flip(); } }, [
        el("div", { class: "flash-label", text: "PROMPT" }),
        el("div", { class: "flash-text", text: card.front }),
        el("div", { class: "flash-tap", text: "Tap to reveal" }),
        back
      ]);
      cardEl.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };
      function flip() {
        if (flipped) return;
        flipped = true;
        cardEl.classList.add("is-flipped");
        shell.action.disabled = false;
        shell.action.innerHTML = "";
        shell.action.appendChild(icon("check", "", 17));
        shell.action.appendChild(document.createTextNode(" Got it"));
        shell.action.onclick = function () { step++; render(); };
      }
      shell.body.appendChild(cardEl);
      shell.body.appendChild(el("p", { class: "player-hint", text: "Say the answer in your head before you flip." }));
    }

    function renderQuestion(q) {
      shell.eyebrow.textContent = typeLabel(q).toUpperCase() + " · " + (qIndex + 1) + " OF " + questions.length;
      var qc = rendererFor(q, function (allowEnter) {
        shell.action.disabled = !qc.answered();
      });
      shell.body.appendChild(el("div", { class: "question-prompt", html: promptHtml(promptText(q)) }));
      shell.body.appendChild(qc.node);
      shell.action.textContent = qc.isMulti ? "Check all" : "Check";
      shell.action.onclick = function () { submit(qc, q); };
    }

    function submit(qc, q) {
      if (!qc.answered()) return;
      var ok = qc.check();
      shell.action.disabled = false;
      shell.feedback.className = "player-feedback is-visible " + (ok ? "ok" : "bad");
      clear(shell.feedback);
      shell.feedback.appendChild(el("span", { class: "fb-ic" }, [icon(ok ? "check" : "x", "", 16)]));
      shell.feedback.appendChild(el("div", { class: "fb-copy" }, [
        el("div", { class: "fb-title", text: ok ? "Correct" : "Not quite" }),
        el("div", { class: "fb-text", text: ok ? "Keep the streak going." : (qc.reveal() || "Review this one in the reader.") })
      ]));
      if (ok) {
        correct++;
        if (window.Sound) Sound.correct();
      } else {
        hearts = Store.loseHeart();
        shell.setHearts(heartsChip(hearts, Store.get().maxHearts));
        if (window.Sound) Sound.wrong();
        Store.recordMistake(course.id + ":" + lesson.id + ":" + questions.indexOf(q));
      }
      shell.action.innerHTML = "";
      shell.action.appendChild(document.createTextNode(qIndex + 1 >= questions.length ? "See results" : "Continue"));
      shell.action.appendChild(icon("arrowRight", "", 17));
      shell.action.onclick = function () {
        qIndex++;
        if (qIndex >= questions.length) finish();
        else { step++; render(); }
      };
    }

    function finish() {
      var total = questions.length || 1;
      var ratio = correct / total;
      Store.recordLesson(lesson.id, correct, total);
      var xp = 10 + (ratio >= 0.7 ? 5 : 0) + (ratio === 1 ? 5 : 0);
      var oldLevel = Store.get().level;
      var newLevel = Store.addXP(xp);
      Store.touchStreak();
      var flat = window.allLessons(course);
      var idx = flat.findIndex(function (x) { return x.lesson.id === lesson.id; });
      if (idx >= 0 && idx + 1 < flat.length) Store.unlockUpTo(course.id, idx + 1);
      summary(correct, total, xp, newLevel > oldLevel);
    }

    function summary(correctN, totalN, xp, leveledUp) {
      clear(app);
      var pct = Math.round(correctN / Math.max(1, totalN) * 100);
      var root = el("div", { class: "summary-screen" });
      root.appendChild(el("div", { class: "summary-glow" }));
      root.appendChild(el("div", { class: "summary-ic" }, [icon(pct === 100 ? "trophy" : pct >= 70 ? "sparkles" : "refresh", "", 34)]));
      root.appendChild(el("div", { class: "eyebrow", text: "LESSON COMPLETE" }));
      root.appendChild(el("h1", { class: "summary-title", text: pct === 100 ? "Perfect run." : pct >= 70 ? "Lesson locked in." : "Good reps." }));
      root.appendChild(el("p", { class: "summary-sub", text: pct >= 70 ? "Your understanding is trending up. Keep the pace." : "Mistakes are queued for review — that's how it sticks." }));
      root.appendChild(el("div", { class: "summary-stats" }, [
        UI.statTile("check", correctN + "/" + totalN, "Correct"),
        UI.statTile("star", "+" + xp, "XP earned"),
        UI.statTile("target", pct + "%", "Accuracy")
      ]));
      if (leveledUp) root.appendChild(el("div", { class: "level-up" }, [icon("sparkles", "", 16), "Level up — you're on a tear."]));
      root.appendChild(el("div", { class: "summary-actions" }, [
        el("button", { class: "btn btn-primary btn-block", onclick: function () { Router.go("course", { id: course.id }); } }, ["Back to course"]),
        el("button", { class: "btn btn-secondary btn-block", onclick: function () { Router.go("learn", { lesson: lesson.id }); } }, ["Repeat lesson"]),
        el("button", { class: "btn btn-ghost btn-block", onclick: function () { Router.go("library"); } }, ["Browse library"])
      ]));
      app.appendChild(root);
      if (window.Sound) leveledUp ? Sound.levelup() : Sound.complete();
    }

    render();
  }

  // -------------------------------------------------------------- EXAM
  function runExam(app, courseId) {
    var course = window.getCourse(courseId);
    if (!course) { Router.go("library"); return; }
    var pool = [];
    window.allLessons(course).forEach(function (x) {
      (x.lesson.questions || []).forEach(function (q, i) { pool.push({ q: q, key: course.id + ":" + x.lesson.id + ":" + i }); });
    });
    if (!pool.length) { toast("This course has no questions yet", "warn"); Router.go("course", { id: course.id }); return; }
    var set = shuffle(pool).slice(0, Math.min(20, pool.length));
    var idx = 0, correct = 0;
    var hearts = Store.get().maxHearts;
    clear(app);
    var shell = playerShell(function () { if (confirm("Quit the exam?")) { if (window.NavBack) window.NavBack(false); else Router.go("course", { id: course.id }); } }, "EXAM · " + course.code);
    app.appendChild(shell.root);
    shell.setHearts(heartsChip(hearts, Store.get().maxHearts));

    function render() {
      shell.setProgress((idx / set.length) * 100, (idx + 1) + " / " + set.length);
      clear(shell.body); clear(shell.feedback);
      shell.feedback.className = "player-feedback";
      shell.action.disabled = true;
      shell.action.className = "btn btn-primary btn-block";
      shell.action.textContent = "Check";
      shell.eyebrow.textContent = "EXAM QUESTION " + (idx + 1);
      var q = set[idx].q;
      var qc = rendererFor(q, function () { shell.action.disabled = !qc.answered(); });
      shell.body.appendChild(el("div", { class: "question-prompt", html: promptHtml(promptText(q)) }));
      shell.body.appendChild(qc.node);
      shell.action.textContent = qc.isMulti ? "Check all" : "Check";
      shell.action.onclick = function () { submit(qc, q); };
    }

    function submit(qc, q) {
      if (!qc.answered()) return;
      var ok = qc.check();
      if (ok) correct++;
      else {
        hearts = Store.loseHeart();
        shell.setHearts(heartsChip(hearts, Store.get().maxHearts));
        Store.recordMistake(set[idx].key);
      }
      shell.action.disabled = false;
      shell.feedback.className = "player-feedback is-visible " + (ok ? "ok" : "bad");
      clear(shell.feedback);
      shell.feedback.appendChild(el("span", { class: "fb-ic" }, [icon(ok ? "check" : "x", "", 16)]));
      shell.feedback.appendChild(el("div", { class: "fb-copy" }, [
        el("div", { class: "fb-title", text: ok ? "Correct" : "Not quite" }),
        el("div", { class: "fb-text", text: ok ? "Next one." : (qc.reveal() || "") })
      ]));
      shell.action.innerHTML = "";
      shell.action.appendChild(document.createTextNode(idx + 1 >= set.length ? "See results" : "Next"));
      shell.action.appendChild(icon("arrowRight", "", 17));
      shell.action.onclick = function () { idx++; if (idx >= set.length) finish(); else render(); };
    }

    function finish() {
      var r = correct / set.length;
      var xp = 15 + Math.round(r * 25);
      Store.addXP(xp);
      Store.touchStreak();
      clear(app);
      var root = el("div", { class: "summary-screen" });
      root.appendChild(el("div", { class: "summary-glow" }));
      root.appendChild(el("div", { class: "summary-ic" }, [icon(r >= 0.7 ? "graduation" : "refresh", "", 34)]));
      root.appendChild(el("div", { class: "eyebrow", text: "EXAM COMPLETE" }));
      root.appendChild(el("h1", { class: "summary-title", text: r >= 0.9 ? "Outstanding." : r >= 0.7 ? "You passed." : "More reps needed." }));
      root.appendChild(el("p", { class: "summary-sub", text: r >= 0.7 ? "You're exam-ready on this material. Keep it warm with a practice run." : "Review the missed questions, then run it back." }));
      root.appendChild(el("div", { class: "summary-stats" }, [
        UI.statTile("check", correct + "/" + set.length, "Correct"),
        UI.statTile("target", Math.round(r * 100) + "%", "Score"),
        UI.statTile("star", "+" + xp, "XP")
      ]));
      root.appendChild(el("div", { class: "summary-actions" }, [
        el("button", { class: "btn btn-primary btn-block", onclick: function () { Router.go("course", { id: course.id }); } }, ["Back to course"]),
        el("button", { class: "btn btn-secondary btn-block", onclick: function () { Router.go("exam", { id: course.id }); } }, ["Retake exam"])
      ]));
      app.appendChild(root);
      if (window.Sound) Sound.complete();
    }

    render();
  }

  // ------------------------------------------------------------ REVIEW
  function runReview(app) {
    var keys = Store.mistakeList();
    if (!keys.length) { Router.go("review"); return; }
    var byLesson = {};
    keys.forEach(function (k) {
      var parts = k.split(":");
      var ref = window.findLesson(null, parts[1]);
      if (ref) byLesson[parts[1]] = ref;
    });
    var pool = [];
    Object.keys(byLesson).forEach(function (lid) {
      var ref = byLesson[lid];
      var flat = window.allLessons(ref.course);
      var found = flat.find(function (x) { return x.lesson.id === lid; });
      if (found) (found.lesson.questions || []).forEach(function (q, i) {
        pool.push({ q: q, key: ref.course.id + ":" + lid + ":" + i });
      });
    });
    var set = shuffle(pool).slice(0, 15);
    if (!set.length) { Router.go("review"); return; }
    var idx = 0, correct = 0;
    clear(app);
    var shell = playerShell(function () { Router.go("review"); }, "SMART REVIEW");
    app.appendChild(shell.root);

    function render() {
      shell.setProgress((idx / set.length) * 100, (idx + 1) + " / " + set.length);
      clear(shell.body); clear(shell.feedback);
      shell.feedback.className = "player-feedback";
      shell.action.disabled = true;
      shell.action.className = "btn btn-primary btn-block";
      shell.action.textContent = "Check";
      shell.eyebrow.textContent = "REVIEW " + (idx + 1) + " OF " + set.length;
      var q = set[idx].q;
      var qc = rendererFor(q, function () { shell.action.disabled = !qc.answered(); });
      shell.body.appendChild(el("div", { class: "question-prompt", html: promptHtml(promptText(q)) }));
      shell.body.appendChild(qc.node);
      shell.action.textContent = qc.isMulti ? "Check all" : "Check";
      shell.action.onclick = function () { submit(qc); };
    }

    function submit(qc) {
      if (!qc.answered()) return;
      var ok = qc.check();
      if (ok) { correct++; Store.clearMistake(set[idx].key); }
      shell.action.disabled = false;
      shell.feedback.className = "player-feedback is-visible " + (ok ? "ok" : "bad");
      clear(shell.feedback);
      shell.feedback.appendChild(el("span", { class: "fb-ic" }, [icon(ok ? "check" : "x", "", 16)]));
      shell.feedback.appendChild(el("div", { class: "fb-copy" }, [
        el("div", { class: "fb-title", text: ok ? "Cleared" : "Still shaky" }),
        el("div", { class: "fb-text", text: ok ? "Removed from your review queue." : (qc.reveal() || "") })
      ]));
      shell.action.innerHTML = "";
      shell.action.appendChild(document.createTextNode(idx + 1 >= set.length ? "Done" : "Next"));
      shell.action.appendChild(icon("arrowRight", "", 17));
      shell.action.onclick = function () { idx++; if (idx >= set.length) finish(); else render(); };
    }

    function finish() {
      clear(app);
      var root = el("div", { class: "summary-screen" });
      root.appendChild(el("div", { class: "summary-ic" }, [icon("refresh", "", 34)]));
      root.appendChild(el("div", { class: "eyebrow", text: "REVIEW COMPLETE" }));
      root.appendChild(el("h1", { class: "summary-title", text: "Gaps closed." }));
      root.appendChild(el("p", { class: "summary-sub", text: correct + " of " + set.length + " correct. " + Store.mistakeList().length + " still queued." }));
      root.appendChild(el("div", { class: "summary-actions" }, [
        el("button", { class: "btn btn-primary btn-block", onclick: function () { Router.go("review"); } }, ["Back to review"]),
        el("button", { class: "btn btn-secondary btn-block", onclick: function () { Router.go("home"); } }, ["Home"])
      ]));
      app.appendChild(root);
    }

    render();
  }

  // ----------------------------------------------------------- PRACTICE
  function runPractice(app, courseId) {
    var isMix = !courseId || courseId === "__mix" || courseId === "mix";
    var sources = isMix ? (window.CURRICULUM || []) : [window.getCourse(courseId)];
    var pool = [];
    sources.forEach(function (c) {
      if (!c) return;
      window.allLessons(c).forEach(function (x) {
        (x.lesson.questions || []).forEach(function (q, i) { pool.push({ q: q, key: c.id + ":" + x.lesson.id + ":" + i }); });
      });
    });
    if (!pool.length) { toast("No questions available yet", "warn"); Router.go("practice"); return; }
    var course = isMix ? null : sources[0];
    var correct = 0, answered = 0, run = 0, best = 0;
    clear(app);
    var shell = playerShell(function () { Router.go("practice"); }, (isMix ? "MIXED PRACTICE" : course.code + " PRACTICE") + " · ∞ HEARTS");
    app.appendChild(shell.root);
    shell.setHearts(el("span", { class: "hearts-chip unlimited" }, [icon("sparkles", "", 14), el("span", { text: "Endless" })]));

    function render() {
      clear(shell.body); clear(shell.feedback);
      shell.feedback.className = "player-feedback";
      shell.action.disabled = true;
      shell.action.className = "btn btn-primary btn-block";
      shell.action.textContent = "Check";
      shell.eyebrow.textContent = "✓ " + correct + "  ·  ✗ " + (answered - correct) + "  ·  STREAK " + run + "  (BEST " + best + ")";
      var item = shuffle(pool)[0];
      var qc = rendererFor(item.q, function () { shell.action.disabled = !qc.answered(); });
      shell.body.appendChild(el("div", { class: "question-prompt", html: promptHtml(promptText(item.q)) }));
      shell.body.appendChild(qc.node);
      shell.body.appendChild(el("div", { class: "practice-note", text: "No hearts lost here. Wrong answers go to your review queue." }));
      shell.action.textContent = qc.isMulti ? "Check all" : "Check";
      shell.action.onclick = function () { submit(qc, item); };
    }

    function submit(qc, item) {
      if (!qc.answered()) return;
      var ok = qc.check();
      answered++;
      if (ok) {
        correct++; run++; if (run > best) best = run;
        Store.clearMistake(item.key);
      } else {
        run = 0;
        Store.recordMistake(item.key);
      }
      Store.addXP(1);
      shell.action.disabled = false;
      shell.feedback.className = "player-feedback is-visible " + (ok ? "ok" : "bad");
      clear(shell.feedback);
      shell.feedback.appendChild(el("span", { class: "fb-ic" }, [icon(ok ? "check" : "x", "", 16)]));
      shell.feedback.appendChild(el("div", { class: "fb-copy" }, [
        el("div", { class: "fb-title", text: ok ? "Correct · run " + run : "Run ended at " + best }),
        el("div", { class: "fb-text", text: ok ? "Keep it going." : (qc.reveal() || "") })
      ]));
      shell.action.innerHTML = "";
      shell.action.appendChild(document.createTextNode("Next question"));
      shell.action.appendChild(icon("arrowRight", "", 17));
      shell.action.onclick = render;
    }

    render();
  }

  return { runLesson: runLesson, runExam: runExam, runReview: runReview, runPractice: runPractice };
})();
