// View builders for xcool.
window.Views = (function () {
  var el = UI.el, clear = UI.clear, icon = UI.icon, toast = UI.toast;

  function view(cls) { return el("div", { class: "view " + (cls || "") }); }

  function progressForCourse(course) {
    var lessons = window.allLessons(course);
    var done = lessons.filter(function (x) { return Store.isLessonDone(x.lesson.id); }).length;
    var unlocked = 0;
    lessons.forEach(function (x, i) {
      if (Store.isUnlocked(course.id, i) || Store.isLessonDone(x.lesson.id)) unlocked = Math.max(unlocked, i + 1);
    });
    return { done: done, total: lessons.length, unlocked: unlocked, pct: lessons.length ? Math.round(done / lessons.length * 100) : 0 };
  }

  function themeToggle() {
    var dark = Store.isDark();
    return el("button", {
      class: "icon-btn", "aria-label": "Toggle theme",
      onclick: function () {
        var d = Store.toggleDark();
        this.innerHTML = "";
        this.appendChild(icon(d ? "sun" : "moon", "", 20));
        toast(d ? "Dark mode on" : "Light mode on");
      }
    }, [icon(dark ? "sun" : "moon", "", 20)]);
  }

  // ---------------------------------------------------------------- HOME
  function home(app) {
    clear(app);
    var root = view("home");
    var s = Store.get();
    var lp = Store.levelProgress();
    var done = UI.courseDoneCount();
    var totalCourses = (window.CURRICULUM || []).length;
    var next = UI.nextLesson();

    root.appendChild(UI.topbar({
      logo: true,
      right: [
        el("button", { class: "streak-chip", onclick: function () { Router.go("stats"); }, "aria-label": "Day streak" }, [
          icon("flame", "", 17), el("span", { text: s.streak })
        ]),
        themeToggle(),
        UI.avatar("S")
      ]
    }));

    var intro = el("section", { class: "hello" }, [
      el("div", { class: "eyebrow", text: UI.fmtDate(new Date()).toUpperCase() }),
      el("h1", { class: "hello-title", html: UI.greeting() + ", <span class='ink-accent'>scholar.</span>" }),
      el("p", { class: "hello-sub", text: next ? "Pick up where you left off — small steps, locked in." : "Everything is complete. Keep the edge with a practice run." })
    ]);
    root.appendChild(intro);

    // Resume card
    if (next) {
      var courseProg = progressForCourse(next.course);
      var resume = el("button", { class: "resume-card", onclick: function () { Router.go("learn", { lesson: next.lesson.id }); } }, [
        el("span", { class: "resume-glow" }),
        el("span", { class: "resume-top" }, [
          el("span", { class: "resume-label", text: "CONTINUE LEARNING" }),
          el("span", { class: "resume-code", text: next.course.code })
        ]),
        el("span", { class: "resume-main" }, [
          el("span", { class: "resume-copy" }, [
            el("span", { class: "resume-course", text: next.course.title }),
            el("span", { class: "resume-title", text: next.lesson.title })
          ]),
          UI.ring(courseProg.pct, { size: 62, stroke: 6, value: courseProg.pct + "%" })
        ]),
        el("span", { class: "resume-foot" }, [
          el("span", { class: "resume-play" }, [icon("play", "", 16)]),
          el("span", { text: "Jump back in" }),
          el("span", { class: "resume-meta", text: next.index + 1 + " of " + courseProg.total })
        ])
      ]);
      root.appendChild(resume);
    } else if (totalCourses) {
      root.appendChild(el("section", { class: "all-done" }, [
        el("span", { class: "all-done-ic" }, [icon("trophy", "", 26)]),
        el("div", {}, [
          el("div", { class: "all-done-title", text: "Course complete" }),
          el("div", { class: "all-done-sub", text: "You have finished every lesson in your library." })
        ])
      ]));
    }

    root.appendChild(el("section", { class: "stat-strip" }, [
      UI.statTile("star", s.xp, "Total XP"),
      UI.statTile("flame", s.streak, "Day streak"),
      UI.statTile("check", done, "Lessons done")
    ]));

    // Daily goal
    var goalXp = 50;
    var todayXp = Store.todayXP();
    var pct = Math.min(100, Math.round(todayXp / goalXp * 100));
    root.appendChild(el("section", { class: "goal-card" }, [
      UI.ring(pct, { size: 66, stroke: 7, value: pct + "%" }),
      el("div", { class: "goal-copy" }, [
        el("div", { class: "goal-title", text: pct >= 100 ? "Daily goal smashed" : "Today's focus" }),
        el("div", { class: "goal-sub", text: todayXp + " / " + goalXp + " XP " + (pct >= 100 ? "· keep going" : "· a lesson or two gets you there") })
      ]),
      el("button", { class: "icon-btn soft", onclick: function () { Router.go("practice"); }, "aria-label": "Practice now" }, [icon("arrowUpRight", "", 18)])
    ]));

    // Courses
    root.appendChild(UI.sectionHead("Your courses", "See all", function () { Router.go("library"); }));
    var list = el("div", { class: "course-list" });
    if (!totalCourses) {
      list.appendChild(UI.emptyState("book", "Your library is empty", "Add a PDF, DOCX or TXT and xcool turns it into lessons, flashcards and quizzes.",
        el("button", { class: "btn btn-primary btn-sm", onclick: function () { Router.go("import"); } }, ["Add a document"])));
    } else {
      window.CURRICULUM.slice(0, 4).forEach(function (c) { list.appendChild(UI.courseCard(c)); });
    }
    root.appendChild(list);

    // Quick actions
    root.appendChild(UI.sectionHead("Study tools"));
    root.appendChild(el("section", { class: "quick-grid" }, [
      quick("practice", "bolt", "Practice", "Random questions", function () { Router.go("practice"); }),
      quick("readers", "headphones", "Listen & read", "Audio chapters", function () { Router.go("readers"); }),
      quick("review", "refresh", "Review", Store.mistakeList().length + " to fix", function () { Router.go("review"); }),
      quick("import", "upload", "Add notes", "PDF · DOCX · TXT", function () { Router.go("import"); })
    ]));

    root.appendChild(el("footer", { class: "home-foot" }, [
      el("span", { class: "offline-badge" }, [icon("cloudCheck", "", 14), "Offline ready"]),
      el("span", { text: "xcool · v" + ((window.XCOOL_CONFIG || {}).version || "1.0") })
    ]));

    app.appendChild(root);
  }

  function quick(route, ic, title, sub, action) {
    return el("button", { class: "quick", onclick: action || function () { Router.go(route); } }, [
      el("span", { class: "quick-ic" }, [icon(ic, "", 21)]),
      el("span", { class: "quick-title", text: title }),
      el("span", { class: "quick-sub", text: sub })
    ]);
  }

  // ------------------------------------------------------------- LIBRARY
  function library(app) {
    clear(app);
    var root = view("library");
    root.appendChild(UI.topbar({
      logo: true,
      right: [themeToggle(), UI.avatar("S")]
    }));
    root.appendChild(el("header", { class: "page-head" }, [
      el("div", { class: "eyebrow", text: "STUDY LIBRARY" }),
      el("h1", { class: "page-title", text: "Everything you're carrying." }),
      el("p", { class: "page-sub", text: (window.CURRICULUM || []).length + " courses · " + (window.READER || []).length + " audio chapters · available offline" })
    ]));

    var input = el("input", { class: "search-input", type: "search", placeholder: "Search courses or codes", autocomplete: "off" });
    root.appendChild(el("label", { class: "search" }, [icon("search", "", 18), input]));

    var list = el("div", { class: "course-list" });
    root.appendChild(list);

    function renderList(q) {
      clear(list);
      q = String(q || "").toLowerCase().trim();
      var courses = (window.CURRICULUM || []).filter(function (c) {
        return !q || (c.title + " " + c.code + " " + (c.short || "")).toLowerCase().indexOf(q) >= 0;
      });
      if (!courses.length) {
        list.appendChild(UI.emptyState("search", "Nothing matches", "Try a course code like CSC 409, or add a new document.",
          el("button", { class: "btn btn-primary btn-sm", onclick: function () { Router.go("import"); } }, ["Add a document"])));
        return;
      }
      courses.forEach(function (c) { list.appendChild(UI.courseCard(c)); });
    }
    input.oninput = function () { renderList(input.value); };
    renderList("");

    root.appendChild(el("div", { class: "tool-row" }, [
      el("button", { class: "btn btn-secondary", onclick: function () { Router.go("practice"); } }, [icon("bolt", "", 17), "Practice"]),
      el("button", { class: "btn btn-secondary", onclick: function () { Router.go("readers"); } }, [icon("headphones", "", 17), "Listen"]),
      el("button", { class: "btn btn-secondary", onclick: function () { Router.go("import"); } }, [icon("plus", "", 17), "Add"])
    ]));

    app.appendChild(root);
  }

  // -------------------------------------------------------------- COURSE
  function coursePath(app, courseId) {
    clear(app);
    var course = window.getCourse(courseId);
    if (!course) { Router.go("library"); return; }
    var root = view("course");
    var prog = progressForCourse(course);
    var lessons = window.allLessons(course);
    var next = lessons.find(function (x) { return !Store.isLessonDone(x.lesson.id); });
    var qs = window.courseQuestionCount ? window.courseQuestionCount(course) : 0;

    root.appendChild(UI.topbar({
      back: true,
      title: course.code,
      right: [
        el("button", { class: "icon-btn", "aria-label": "Audio chapters", onclick: function () { Router.go("readers"); } }, [icon("headphones", "", 19)]),
        themeToggle()
      ]
    }));

    root.appendChild(el("section", { class: "course-hero", style: { "--c": course.color || "#C9F04B" } }, [
      el("div", { class: "course-hero-top" }, [
        el("span", { class: "hero-glyph" }, [icon(course.icon || "book", "", 30)]),
        UI.ring(prog.pct, { size: 74, stroke: 7, value: prog.pct + "%" })
      ]),
      el("div", { class: "course-hero-code", text: course.code + " · " + (course.units || []).length + " units" }),
      el("h1", { class: "course-hero-title", text: course.title }),
      el("p", { class: "course-hero-sub", text: prog.done + " of " + prog.total + " lessons complete · " + qs + " questions" })
    ]));

    root.appendChild(el("div", { class: "course-actions" }, [
      el("button", { class: "btn btn-primary", onclick: function () {
        if (next) Router.go("learn", { lesson: next.lesson.id });
        else Router.go("exam", { id: course.id });
      } }, [icon(next ? "play" : "trophy", "", 17), next ? "Continue lesson" : "Take the exam"]),
      el("button", { class: "btn btn-secondary", onclick: function () { Router.go("exam", { id: course.id }); } }, [icon("graduation", "", 17), "Exam"])
    ]));

    // Search bar for filtering units and lessons within this course
    var searchInput = el("input", { class: "search-input", type: "search", placeholder: "Search units or lessons", autocomplete: "off" });
    root.appendChild(el("label", { class: "search" }, [icon("search", "", 18), searchInput]));

    var unitsContainer = el("div", { class: "units-container" });
    root.appendChild(unitsContainer);

    if ((course.units || []).length === 0) {
      root.appendChild(UI.emptyState("book", "No lessons yet", "This course has no units. Rebuild the content pack or add a document."));
    }

    function renderUnits(query) {
      clear(unitsContainer);
      query = String(query || "").toLowerCase().trim();
      
      (course.units || []).forEach(function (unit, ui) {
        // Filter lessons within the unit
        var filteredLessons = unit.lessons.filter(function (lesson) {
          return !query || lesson.title.toLowerCase().indexOf(query) >= 0;
        });
        
        // If searching, only show units that have matching lessons
        if (query && filteredLessons.length === 0) return;
        
        // If searching, only show matching lessons; otherwise show all
        var lessonsToShow = query ? filteredLessons : unit.lessons;
        
        var block = el("section", { class: "unit" });
        var body = el("div", { class: "unit-body" });
        var head = el("button", { class: "unit-head" }, [
          el("span", { class: "unit-index", text: String(ui + 1).padStart(2, "0") }),
          el("span", { class: "unit-copy" }, [
            el("span", { class: "unit-title", text: unit.title }),
            el("span", { class: "unit-meta", text: lessonsToShow.length + " lessons" })
          ]),
          el("span", { class: "unit-chevron" }, [icon("chevronDown", "", 18)])
        ]);
        head.onclick = function () { block.classList.toggle("is-open"); };

        lessonsToShow.forEach(function (lesson, li) {
          var flat = lessons.findIndex(function (x) { return x.lesson.id === lesson.id; });
          var done = Store.isLessonDone(lesson.id);
          var unlocked = Store.isUnlocked(course.id, flat) || done;
          var best = (Store.get().lessonsDone[lesson.id] || {}).best || 0;
          var row = el("button", {
            class: "lesson-row" + (done ? " is-done" : "") + (unlocked ? "" : " is-locked"),
            onclick: function () {
              if (!unlocked) { toast("Complete the previous lesson to unlock this one", "warn"); return; }
              Router.go("learn", { lesson: lesson.id });
            }
          }, [
            el("span", { class: "lesson-num", text: done ? "✓" : String(li + 1).padStart(2, "0") }),
            el("span", { class: "lesson-copy" }, [
              el("span", { class: "lesson-title", text: lesson.title }),
              el("span", { class: "lesson-meta", text: (lesson.questions || []).length + " questions · " + (lesson.cards || []).length + " cards" + (best ? " · best " + best : "") })
            ]),
            el("span", { class: "lesson-status" }, [icon(unlocked ? (done ? "check" : "chevronRight") : "lock", "", 17)])
          ]);
          body.appendChild(row);
        });
        block.appendChild(head);
        block.appendChild(body);
        // Auto-expand if searching and has results
        if (query && filteredLessons.length > 0) block.classList.add("is-open");
        else if (ui === 0 && !query) block.classList.add("is-open");
        unitsContainer.appendChild(block);
      });
      
      // Empty state if no results
      if (query && unitsContainer.children.length === 0) {
        unitsContainer.appendChild(UI.emptyState("search", "No matching lessons", "Try a different search term."));
      }
    }
    
    searchInput.oninput = function () { renderUnits(searchInput.value); };
    renderUnits("");

    app.appendChild(root);
  }

  // ---------------------------------------------------------------- YOU
  function stats(app) {
    clear(app);
    var root = view("you");
    var s = Store.get();
    var lp = Store.levelProgress();
    var doneLessons = UI.courseDoneCount();
    var totalLessons = (window.CURRICULUM || []).reduce(function (n, c) { return n + window.allLessons(c).length; }, 0);
    var totalQ = (window.CURRICULUM || []).reduce(function (n, c) {
      return n + window.allLessons(c).reduce(function (m, x) { return m + (x.lesson.questions || []).length; }, 0);
    }, 0);

    root.appendChild(UI.topbar({ title: "Your space", subtitle: "Progress, settings and updates", right: [themeToggle()] }));

    root.appendChild(el("section", { class: "level-card" }, [
      el("div", { class: "level-top" }, [
        UI.ring(lp.pct, { size: 96, stroke: 8, value: "LV " + lp.level, label: lp.inLevel + " / " + lp.need + " XP" }),
        el("div", { class: "level-copy" }, [
          el("div", { class: "eyebrow light", text: "YOUR LEVEL" }),
          el("div", { class: "level-title", text: levelName(lp.level) }),
          el("div", { class: "level-sub", text: s.xp + " XP total · " + (lp.need - lp.inLevel) + " XP to next level" })
        ])
      ]),
      el("div", { class: "level-stats" }, [
        el("div", { class: "level-stat" }, [el("b", { text: s.streak }), el("span", { text: "day streak" })]),
        el("div", { class: "level-stat" }, [el("b", { text: doneLessons }), el("span", { text: "lessons" })]),
        el("div", { class: "level-stat" }, [el("b", { text: totalQ }), el("span", { text: "questions" })])
      ])
    ]));

    // Activity
    var activity = Store.activity(7);
    var maxXp = Math.max.apply(null, activity.map(function (d) { return d.xp; }).concat([20]));
    var weekXp = activity.reduce(function (n, d) { return n + d.xp; }, 0);
    var chart = el("div", { class: "activity-bars" }, activity.map(function (d) {
      var h = Math.max(6, Math.round(d.xp / maxXp * 100));
      return el("div", { class: "activity-col" + (d.today ? " is-today" : "") }, [
        el("div", { class: "activity-bar-wrap" }, [
          el("div", { class: "activity-bar", style: { height: h + "%" }, title: d.xp + " XP" })
        ]),
        el("span", { class: "activity-label", text: d.label })
      ]);
    }));
    root.appendChild(el("section", { class: "activity-card" }, [
      el("div", { class: "activity-head" }, [
        el("div", {}, [el("div", { class: "activity-title", text: "This week" }), el("div", { class: "activity-sub", text: weekXp + " XP earned · " + activity.reduce(function (n, d) { return n + d.lessons; }, 0) + " lessons" })]),
        el("span", { class: "pill lime", text: "LIVE" })
      ]),
      chart
    ]));

    // Achievements
    var badges = [
      { ic: "sparkles", title: "First step", sub: "Finish one lesson", on: doneLessons >= 1 },
      { ic: "flame", title: "On a roll", sub: "3-day streak", on: s.streak >= 3 },
      { ic: "star", title: "Century", sub: "100 XP", on: s.xp >= 100 },
      { ic: "book", title: "Deep work", sub: "10 lessons", on: doneLessons >= 10 },
      { ic: "bolt", title: "Sharpshooter", sub: "500 XP", on: s.xp >= 500 },
      { ic: "trophy", title: "Completionist", sub: "All lessons done", on: totalLessons > 0 && doneLessons >= totalLessons }
    ];
    root.appendChild(UI.sectionHead("Achievements", badges.filter(function (b) { return b.on; }).length + " of " + badges.length));
    root.appendChild(el("div", { class: "badge-grid" }, badges.map(function (b) {
      return el("div", { class: "badge" + (b.on ? " on" : "") }, [
        el("span", { class: "badge-ic" }, [icon(b.on ? b.ic : "lock", "", 18)]),
        el("span", { class: "badge-title", text: b.title }),
        el("span", { class: "badge-sub", text: b.sub })
      ]);
    })));

    // Settings
    root.appendChild(UI.sectionHead("Preferences"));
    var settings = el("section", { class: "settings" });

    settings.appendChild(settingToggle("moon", "Dark mode", "Easier on the eyes at night", Store.isDark(), function (v) {
      Store.setDark(v); document.body.classList.toggle("dark", v); return v;
    }));
    settings.appendChild(settingToggle("target", "Focus mode", "Complete lessons in order", Store.isStrict(), function (v) {
      Store.setStrict(v); return v;
    }));
    settings.appendChild(settingToggle("heart", "Unlimited hearts", "Practice without a fail state", Store.isUnlimited(), function (v) {
      Store.setUnlimited(v); return v;
    }));

    root.appendChild(settings);

    // Content & docs
    root.appendChild(UI.sectionHead("Content"));
    var info = window.Content ? Content.info() : { version: "bundled", source: "bundled", lessons: 0, reader: 0, base: "" };
    var status = el("div", { class: "setting-note", text: "Pack " + shortVersion(info.version) + " · " + info.lessons + " lessons · " + info.reader + " audio chapters · " + info.source });
    var baseInput = el("input", {
      class: "field-input", type: "url", placeholder: "https://you.github.io/repo/content",
      value: info.base || "", spellcheck: "false"
    });
    var contentBox = el("div", { class: "content-box" }, [
      el("div", { class: "content-head" }, [
        el("span", { class: "content-ic" }, [icon("cloudCheck", "", 19)]),
        el("div", {}, [
          el("div", { class: "content-title", text: "Content updates" }),
          el("div", { class: "content-sub", text: "New lessons download silently and stay cached offline." })
        ])
      ]),
      status,
      el("div", { class: "content-actions" }, [
        el("button", { class: "btn btn-secondary btn-sm", onclick: function () {
          if (!window.Content) { toast("Updater unavailable"); return; }
          this.disabled = true;
          var b = this;
          status.textContent = "Checking for updates…";
          Content.checkForUpdate().then(function (r) {
            b.disabled = false;
            if (r.status === "updated") { toast("New content installed ✓", "ok"); stats(app); }
            else if (r.status === "current") { status.textContent = "You're on the newest pack."; toast("Already up to date"); }
            else if (r.status === "unconfigured") { status.textContent = "Add a published content URL below first."; toast("No update source configured", "warn"); }
            else { status.textContent = "Couldn't reach the update source. Offline content still works."; }
          });
        } }, [icon("refresh", "", 16), "Check now"]),
        el("span", { class: "offline-badge" }, [icon(window.navigator.onLine ? "cloudCheck" : "wifiOff", "", 14), window.navigator.onLine ? "Online" : "Offline"])
      ]),
      el("label", { class: "field-label", text: "Published content URL (optional)" }),
      baseInput,
      el("div", { class: "field-row" }, [
        el("button", { class: "btn btn-secondary btn-sm", onclick: function () {
          Content.setBase(baseInput.value.trim());
          status.textContent = "Update source saved.";
          toast("Update source saved", "ok");
        } }, ["Save source"]),
        el("button", { class: "btn btn-ghost btn-sm", onclick: function () {
          if (!window.Content) return;
          Content.clearCache().then(function () { toast("Cached pack cleared"); stats(app); });
        } }, ["Clear cache"])
      ])
    ]);
    root.appendChild(contentBox);

    root.appendChild(el("div", { class: "link-list" }, [
      linkRow("upload", "Manage documents", (window.CURRICULUM || []).length + " in library", function () { Router.go("import"); }),
      linkRow("refresh", "Review mistakes", Store.mistakeList().length + " queued", function () { Router.go("review"); }),
      linkRow("bookOpen", "Audio chapters", (window.READER || []).length + " available", function () { Router.go("readers"); })
    ]));

    root.appendChild(el("button", { class: "btn btn-danger-ghost btn-block", style: { marginTop: "14px" }, onclick: function () {
      if (confirm("Reset XP, streak, lesson progress and mistakes? Your documents stay.")) {
        Store.reset(); toast("Progress reset"); Router.go("home");
      }
    } }, [icon("refresh", "", 16), "Reset progress"]));

    root.appendChild(el("footer", { class: "home-foot" }, [
      el("span", { text: "xcool is offline-first. Your notes never leave this device." }),
      el("span", { text: "Version " + ((window.XCOOL_CONFIG || {}).version || "1.0") })
    ]));

    app.appendChild(root);
  }

  function levelName(l) {
    if (l >= 10) return "Scholar";
    if (l >= 7) return "Specialist";
    if (l >= 5) return "Achiever";
    if (l >= 3) return "Builder";
    return "Starter";
  }
  function shortVersion(v) { return v ? String(v).slice(0, 8) : "bundled"; }

  function settingToggle(ic, title, sub, on, onChange) {
    var row = el("div", { class: "setting" });
    var sw = el("button", { class: "switch" + (on ? " on" : ""), role: "switch", "aria-checked": on ? "true" : "false", "aria-label": title }, [el("span", { class: "switch-knob" })]);
    sw.onclick = function () {
      var next = !sw.classList.contains("on");
      var result = onChange ? onChange(next) : next;
      if (result === false) next = false;
      sw.classList.toggle("on", next);
      sw.setAttribute("aria-checked", next ? "true" : "false");
    };
    row.appendChild(el("span", { class: "setting-ic" }, [icon(ic, "", 19)]));
    row.appendChild(el("span", { class: "setting-copy" }, [
      el("span", { class: "setting-title", text: title }),
      el("span", { class: "setting-sub", text: sub })
    ]));
    row.appendChild(sw);
    return row;
  }

  function linkRow(ic, title, sub, action) {
    return el("button", { class: "link-row", onclick: action }, [
      el("span", { class: "setting-ic" }, [icon(ic, "", 19)]),
      el("span", { class: "setting-copy" }, [
        el("span", { class: "setting-title", text: title }),
        el("span", { class: "setting-sub", text: sub })
      ]),
      el("span", { class: "link-go" }, [icon("chevronRight", "", 18)])
    ]);
  }

  // ------------------------------------------------------------- REVIEW
  function review(app) {
    clear(app);
    var root = view("review");
    root.appendChild(UI.topbar({ back: true, title: "Review", subtitle: "Turn misses into marks" }));
    var keys = Store.mistakeList();
    root.appendChild(el("header", { class: "page-head" }, [
      el("div", { class: "eyebrow", text: "SMART REVIEW" }),
      el("h1", { class: "page-title", text: keys.length ? "A few gaps to close." : "Nothing to fix." }),
      el("p", { class: "page-sub", text: keys.length ? keys.length + " question" + (keys.length === 1 ? "" : "s") + " from your past attempts. Clear them while they're fresh." : "Missed questions collect here automatically. Go practise and they'll show up." })
    ]));

    if (!keys.length) {
      root.appendChild(UI.emptyState("check", "All clear", "You have no queued mistakes. A practice run keeps it that way.",
        el("button", { class: "btn btn-primary btn-sm", onclick: function () { Router.go("practice"); } }, ["Start practising"])));
      app.appendChild(root);
      return;
    }

    root.appendChild(el("section", { class: "review-hero" }, [
      el("div", { class: "review-count", text: String(keys.length) }),
      el("div", { class: "review-copy" }, [
        el("div", { class: "review-title", text: "questions queued" }),
        el("div", { class: "review-sub", text: "A quick run clears the ones you get right." })
      ]),
      el("span", { class: "review-ic" }, [icon("refresh", "", 26)])
    ]));

    root.appendChild(el("button", { class: "btn btn-primary btn-block", onclick: function () { Router.go("reviewrun"); } }, [
      icon("play", "", 17), "Start review · " + Math.min(15, keys.length) + " questions"
    ]));

    var byCourse = {};
    keys.forEach(function (k) {
      var ref = window.findLesson(null, k.split(":")[1]);
      if (ref) byCourse[ref.course.title] = (byCourse[ref.course.title] || 0) + 1;
    });
    var box = el("div", { class: "link-list", style: { marginTop: "16px" } });
    Object.keys(byCourse).forEach(function (name) {
      box.appendChild(el("div", { class: "link-row static" }, [
        el("span", { class: "setting-ic" }, [icon("book", "", 18)]),
        el("span", { class: "setting-copy" }, [el("span", { class: "setting-title", text: name })]),
        el("span", { class: "pill", text: byCourse[name] })
      ]));
    });
    root.appendChild(box);
    app.appendChild(root);
  }

  // ----------------------------------------------------------- PRACTICE
  function practice(app) {
    clear(app);
    var root = view("practice");
    root.appendChild(UI.topbar({ logo: true, right: [themeToggle(), UI.avatar("S")] }));
    var totalQ = (window.CURRICULUM || []).reduce(function (n, c) { return n + window.courseQuestionCount(c); }, 0);
    root.appendChild(el("section", { class: "practice-hero" }, [
      el("span", { class: "practice-orb" }, [icon("bolt", "", 34)]),
      el("div", { class: "eyebrow light", text: "PRACTICE ARENA" }),
      el("h1", { class: "practice-title", text: "No hearts. No pressure. Just reps." }),
      el("p", { class: "practice-sub", text: totalQ + " questions across " + (window.CURRICULUM || []).length + " courses. Keep the run going as long as you like." }),
      el("button", { class: "btn btn-lime btn-block", onclick: function () { Router.go("practice", { id: "__mix" }); } }, [
        icon("sparkles", "", 17), "Mix everything"
      ])
    ]));

    root.appendChild(UI.sectionHead("Drill a course", String(totalQ) + " questions"));
    var list = el("div", { class: "drill-list" });
    if (!(window.CURRICULUM || []).length) {
      list.appendChild(UI.emptyState("bolt", "No questions yet", "Add a document or rebuild the content pack to start drilling."));
    }
    (window.CURRICULUM || []).forEach(function (c) {
      var q = window.courseQuestionCount(c);
      list.appendChild(el("button", { class: "drill", style: { "--c": c.color || "#C9F04B" }, onclick: function () { Router.go("practice", { id: c.id }); } }, [
        UI.courseGlyph(c),
        el("span", { class: "drill-copy" }, [
          el("span", { class: "course-code", text: c.code }),
          el("span", { class: "drill-title", text: c.title }),
          el("span", { class: "drill-sub", text: q + " questions · endless" })
        ]),
        el("span", { class: "drill-go" }, [icon("arrowUpRight", "", 18)])
      ]));
    });
    root.appendChild(list);
    app.appendChild(root);
  }

  // ------------------------------------------------------------- READER
  function readerList(app) {
    clear(app);
    if (window.TTS) window.TTS.stop();
    var root = view("readers");
    root.appendChild(UI.topbar({ logo: true, right: [themeToggle(), UI.avatar("S")] }));
    root.appendChild(el("header", { class: "page-head" }, [
      el("div", { class: "eyebrow", text: "LISTEN & READ" }),
      el("h1", { class: "page-title", text: "Your notes, out loud." }),
      el("p", { class: "page-sub", text: "Every chapter works with the on-device voice offline. Cloud voices are optional." })
    ]));

    if (!window.READER || !window.READER.length) {
      root.appendChild(UI.emptyState("headphones", "No audio chapters", "Chapters are generated from your course documents. Add one to begin.",
        el("button", { class: "btn btn-primary btn-sm", onclick: function () { Router.go("import"); } }, ["Add a document"])));
      app.appendChild(root);
      return;
    }

    var groups = {};
    window.READER.forEach(function (t) { (groups[t.course] = groups[t.course] || []).push(t); });
    var collapsed = {};
    try { collapsed = JSON.parse(localStorage.getItem("readerCollapsed") || "{}"); } catch (e) {}

    Object.keys(groups).forEach(function (name) {
      var chapters = groups[name];
      var block = el("section", { class: "reader-group" });
      var body = el("div", { class: "chapter-list" });
      var isCollapsed = !!collapsed[name];
      if (isCollapsed) body.classList.add("is-collapsed");
      var head = el("button", { class: "reader-group-head" }, [
        el("span", { class: "reader-group-copy" }, [
          el("span", { class: "reader-group-title", text: name }),
          el("span", { class: "reader-group-meta", text: chapters.length + " chapters" })
        ]),
        el("span", { class: "unit-chevron" + (isCollapsed ? " collapsed" : "") }, [icon("chevronDown", "", 18)])
      ]);
      head.onclick = function () {
        var now = body.classList.toggle("is-collapsed");
        head.querySelector(".unit-chevron").classList.toggle("collapsed", now);
        collapsed[name] = now;
        try { localStorage.setItem("readerCollapsed", JSON.stringify(collapsed)); } catch (e) {}
      };
      chapters.forEach(function (t, i) {
        body.appendChild(el("button", { class: "chapter", onclick: function () { Router.go("reader", { id: t.id }); } }, [
          el("span", { class: "chapter-play" }, [icon("play", "", 15)]),
          el("span", { class: "chapter-copy" }, [
            el("span", { class: "chapter-title", text: t.title }),
            el("span", { class: "chapter-meta", text: "Chapter " + (i + 1) + " · " + (t.paras || []).length + " paragraphs" })
          ]),
          el("span", { class: "chapter-go" }, [icon("chevronRight", "", 17)])
        ]));
      });
      block.appendChild(head);
      block.appendChild(body);
      root.appendChild(block);
    });

    app.appendChild(root);
  }

  function readerTopic(app, id) {
    clear(app);
    if (!window.TTS) { app.innerHTML = "Text-to-speech is unavailable on this device."; return; }
    window.TTS.stop();
    var t = (window.READER || []).find(function (x) { return x.id === id; });
    if (!t) { Router.go("readers"); return; }

    var siblings = (window.READER || []).filter(function (x) { return x.course === t.course; });
    var myIdx = siblings.findIndex(function (x) { return x.id === t.id; });
    var root = view("reader-topic");

    root.appendChild(UI.topbar({
      back: true,
      title: t.course,
      subtitle: "Chapter " + (myIdx + 1) + " of " + siblings.length,
      right: [
        el("button", { class: "icon-btn", "aria-label": "Previous chapter", onclick: function () {
          if (myIdx > 0) { stopAll(); Router.go("reader", { id: siblings[myIdx - 1].id }); }
          else toast("First chapter");
        } }, [icon("skipBack", "", 18)]),
        el("button", { class: "icon-btn", "aria-label": "Next chapter", onclick: function () {
          if (myIdx < siblings.length - 1) { stopAll(); Router.go("reader", { id: siblings[myIdx + 1].id }); }
          else toast("Last chapter");
        } }, [icon("skipForward", "", 18)])
      ]
    }));

    root.appendChild(el("header", { class: "reader-head" }, [
      el("div", { class: "eyebrow", text: t.course.toUpperCase() }),
      el("h1", { class: "reader-title", text: t.title }),
      el("div", { class: "reader-meta", text: (t.paras || []).length + " paragraphs · " + Math.max(1, Math.round((t.paras || []).join(" ").split(/\s+/).length / 220)) + " min read" })
    ]));

    var body = el("article", { class: "reader-body" });
    var pEls = (t.paras || []).map(function (txt) {
      return el("p", { class: "reader-p", text: txt });
    });
    pEls.forEach(function (p) { body.appendChild(p); });
    root.appendChild(body);

    // ---- player state ----
    var repeatMode = "off"; // off | one | all
    var audioEl = null;
    var status = el("div", { class: "reader-status", text: "" });
    var playBtn = el("button", { class: "dock-play", onclick: function () { togglePlay(); }, "aria-label": "Play" }, [icon("play", "", 20)]);
    var playLabel = el("span", { class: "dock-play-label", text: "Play" });
    var stopBtn = el("button", { class: "dock-btn", onclick: stopAll, "aria-label": "Stop" }, [icon("pause", "", 18)]);
    var repBtn = el("button", { class: "dock-btn", onclick: function () {
      repeatMode = repeatMode === "off" ? "one" : (repeatMode === "one" ? "all" : "off");
      updateDock();
      toast(repeatMode === "off" ? "Repeat off" : repeatMode === "one" ? "Repeating this chapter" : "Repeating all chapters in this course");
    }, "aria-label": "Repeat" }, [icon("repeat", "", 18)]);
    var settingsBtn = el("button", { class: "dock-btn", onclick: function () { settings.classList.toggle("is-open"); }, "aria-label": "Voice settings" }, [icon("settings", "", 18)]);
    var autoNext = Store.getAutoNext();
    var autoBtn = el("button", { class: "dock-btn" + (autoNext ? " is-on" : ""), onclick: function () {
      autoNext = !autoNext; Store.setAutoNext(autoNext); autoBtn.classList.toggle("is-on", autoNext);
      toast(autoNext ? "Auto-next on" : "Auto-next off");
    }, "aria-label": "Auto next chapter" }, [icon("skipForward", "", 18)]);

    function updateDock() {
      var playing = (window.ElevenTTS && window.ElevenTTS.isSpeaking()) || (window.TTS && window.TTS.isSpeaking()) || (audioEl && !audioEl.paused);
      playBtn.innerHTML = ""; playBtn.appendChild(icon(playing ? "pause" : "play", "", 20));
      playLabel.textContent = playing ? "Pause" : "Play";
      repBtn.classList.toggle("is-on", repeatMode !== "off");
      autoBtn.classList.toggle("is-on", autoNext);
    }
    function setPlaying() { updateDock(); }
    function setStopped() { clear(playBtn).appendChild(icon("play", "", 20)); playLabel.textContent = "Play"; highlight(-1); status.textContent = ""; }
    function highlight(idx) { pEls.forEach(function (p, i) { p.classList.toggle("active", i === idx); }); }

    function stopAll() {
      repeatMode = "off";
      if (audioEl) { try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {} audioEl = null; }
      if (window.PiperTTS) window.PiperTTS.stop();
      if (window.ElevenTTS) window.ElevenTTS.stop();
      window.TTS.stop();
      setStopped();
      updateDock();
    }

    function playNext(loop) {
      var cur = myIdx;
      var nxt;
      if (loop || repeatMode === "all") nxt = siblings[(cur + 1) % siblings.length];
      else nxt = siblings[cur + 1];
      if (!nxt) { setStopped(); toast("Finished " + t.course); return; }
      stopAll();
      Router.go("reader", { id: nxt.id });
      setTimeout(function () {
        var b = document.querySelector(".dock-play");
        if (b) b.click();
      }, 450);
    }

    function onChapterDone() {
      if (repeatMode === "one") { play(); return; }
      if (repeatMode === "all") { playNext(true); return; }
      if (autoNext) { playNext(false); return; }
      setStopped();
    }

    function playTTS() {
      var full = (t.paras || []).join("\n\n");
      status.textContent = "Playing with the device voice";
      setPlaying();
      window.TTS.onDone(onChapterDone);
      window.TTS.speak(full, {
        rate: Store.getRate(),
        pitch: Store.getPitch(),
        voiceIdx: Store.getVoice(),
        onprogress: function (i, total) {
          var per = Math.max(1, Math.ceil(total / Math.max(1, pEls.length)));
          highlight(Math.min(pEls.length - 1, Math.floor(i / per)));
          setPlaying();
        }
      });
    }

    function playViaPiper() {
      if (!window.PiperTTS) {
        toast("Piper TTS not available", "warn");
        return false;
      }
      var voice = Store.getPiperVoice();
      status.textContent = "Loading AI voice…";
      setPlaying();

      window.PiperTTS.onDone(function () {
        status.textContent = "";
        onChapterDone();
      });

      window.PiperTTS.speak((t.paras || []).join("\\n\\n"), {
        voice: voice,
        onprogress: function (i, total) {
          var per = Math.max(1, Math.ceil(total / Math.max(1, pEls.length)));
          highlight(Math.min(pEls.length - 1, Math.floor(i / per)));
          setPlaying();
        },
        onerror: function (e) {
          toast("AI voice failed — using device voice", "warn");
          console.error(e);
          playTTS();
        }
      });
      return true;
    }

    function playViaEleven() {
      var key = Store.getElKey(), vid = Store.getElVoice();
      if (!key || !vid) { toast("Add an ElevenLabs key and voice ID in settings", "warn"); settings.classList.add("is-open"); return false; }
      status.textContent = "Loading cloud voice…";
      setPlaying();
      window.ElevenTTS.onDone(function () { status.textContent = ""; onChapterDone(); });
      window.ElevenTTS.speak((t.paras || []).join("\n\n"), {
        apiKey: key, voiceId: vid,
        onprogress: function () { setPlaying(); },
        onerror: function (e) {
          toast("Cloud voice failed — using device voice", "warn");
          console.warn(e);
          playTTS();
        }
      });
      return true;
    }

    function play() {
      var engine = Store.getEngine();

      // Route to correct engine
      if (engine === "eleven") {
        if (!playViaEleven()) return;
        return;
      }
      if (engine === "piper") {
        if (!playViaPiper()) return;
        return;
      }

      // System TTS - check for audio file first
      var file = window.AUDIO_MANIFEST && window.AUDIO_MANIFEST[t.id];
      if (file) {
        window.TTS.stop();
        window.TTS.onDone(function () {});
        if (audioEl) { try { audioEl.pause(); } catch (e) {} }
        audioEl = new Audio("audio/" + file);
        audioEl.onended = onChapterDone;
        audioEl.onerror = function () { toast("Audio file missing — using device voice", "warn"); playTTS(); };
        audioEl.play();
        highlight(0);
        setPlaying();
      } else {
        playTTS();
      }
    }

    function togglePlay() {
      var engine = Store.getEngine();

      // Handle Piper TTS
      if (engine === "piper" && window.PiperTTS && window.PiperTTS.isSpeaking()) {
        if (window.PiperTTS.isPaused()) window.PiperTTS.resume();
        else window.PiperTTS.pause();
        updateDock();
        return;
      }

      // Handle ElevenLabs TTS
      if (engine === "eleven" && window.ElevenTTS.isSpeaking()) {
        if (window.ElevenTTS.isPaused()) window.ElevenTTS.resume();
        else window.ElevenTTS.pause();
        updateDock();
        return;
      }

      // Handle audio file
      if (audioEl && !audioEl.paused) {
        audioEl.pause();
        setPlaying();
        return;
      }
      if (audioEl && audioEl.paused) {
        audioEl.play();
        setPlaying();
        return;
      }

      // Handle system TTS
      if (window.TTS.isSpeaking()) {
        if (window.TTS.isPaused()) window.TTS.resume();
        else window.TTS.pause();
        updateDock();
        return;
      }

      play();
    }

    // Settings panel
    var settings = el("div", { class: "reader-settings" });
    var engineSel = selectField("Engine", [
      ["system", "Device voice · offline · free"],
      ["piper", "Piper AI · offline · 20-40 MB"],
      ["eleven", "ElevenLabs · online · $"]
    ], Store.getEngine(), function (v) {
      Store.setEngine(v); syncEngine();
    });
    var rateSel = selectField("Speed", [[0.75, "0.75×"], [1, "1×"], [1.25, "1.25×"], [1.5, "1.5×"], [2, "2×"]], Store.getRate(), function (v) { Store.setRate(parseFloat(v)); });
    var pitchSel = selectField("Tone", [[0.6, "Deep"], [0.8, "Low"], [1, "Natural"], [1.2, "Bright"], [1.5, "High"]], Store.getPitch(), function (v) { Store.setPitch(parseFloat(v)); });
    var voiceSel = selectField("Voice", [["0", "Default voice"]], Store.getVoice(), function (v) { Store.setVoice(parseInt(v, 10)); });
    var elKey = fieldInput("ElevenLabs API key", Store.getElKey(), function (v) { Store.setElKey(v); });
    var elVoice = fieldInput("ElevenLabs voice ID", Store.getElVoice(), function (v) { Store.setElVoice(v); });
    var elevenBox = el("div", { class: "settings-sub" }, [elKey, elVoice]);

    // Piper voice selector
    var piperVoices = [["en_US-amy-low", "Amy · US · 22 MB"], ["en_US-amy-medium", "Amy Med · US · 42 MB"],
                       ["en_GB-alba-low", "Alba · British · 20 MB"], ["en_US-lessac-low", "Lessac · US · 24 MB"]];
    var piperSel = selectField("Piper voice", piperVoices, Store.getPiperVoice(), function (v) {
      Store.setPiperVoice(v);
    });
    var piperBox = el("div", { class: "settings-sub" }, [piperSel]);

    function syncEngine() {
      var engine = Store.getEngine();
      var isEl = engine === "eleven";
      var isPiper = engine === "piper";

      elevenBox.style.display = isEl ? "flex" : "none";
      piperBox.style.display = isPiper ? "flex" : "none";

      // Show voice/rate/pitch only for system engine
      voiceSel.style.display = (isEl || isPiper) ? "none" : "";
      rateSel.style.display = isEl ? "none" : "";
      pitchSel.style.display = (isEl || isPiper) ? "none" : "";
    }
    settings.appendChild(engineSel);
    settings.appendChild(rateSel);
    settings.appendChild(pitchSel);
    settings.appendChild(voiceSel);
    settings.appendChild(piperBox);
    settings.appendChild(elevenBox);
    var settingsActions = el("div", { class: "settings-sub" }, [
      el("button", { class: "btn btn-secondary btn-sm", onclick: function () {
        var engine = Store.getEngine();
        stopAll();

        if (engine === "piper") {
          // Preview Piper voice
          if (!window.PiperTTS) {
            toast("Piper TTS is loading. Please wait.", "warn");
            return;
          }
          var voice = Store.getPiperVoice();
          var statusMsg = this.querySelector('span');
          if (statusMsg) statusMsg.textContent = "Loading voice...";
          window.PiperTTS.speak("Hello. This is how I will read your study material.", {
            voice: voice,
            onProgress: function (pct, msg) {
              if (statusMsg) statusMsg.textContent = msg;
            },
            onerror: function (e) {
              toast("Failed to load voice: " + e.message, "warn");
              if (statusMsg) statusMsg.textContent = "Preview";
            }
          });
        } else if (engine === "eleven") {
          // Preview ElevenLabs
          var key = Store.getElKey(), vid = Store.getElVoice();
          if (!key || !vid) { toast("Add an ElevenLabs key and voice ID first", "warn"); return; }
          window.ElevenTTS.speak("Hello. This is how I will read your study material.", {
            apiKey: key, voiceId: vid, onerror: function (e) { toast(e.message || "Playback failed", "warn"); }
          });
        } else {
          // Preview device TTS
          window.TTS.speak("Hello. This is how I will read your study material.", {
            rate: Store.getRate(), pitch: Store.getPitch(), voiceIdx: Store.getVoice()
          });
        }
      } }, [icon("volume", "", 15), "Preview"]),
        window.TTS.speak("Hello. This is how I will read your study material.", { rate: Store.getRate(), pitch: Store.getPitch(), voiceIdx: Store.getVoice() });
      } }, [icon("volume", "", 15), "Preview"]),
      el("button", { class: "btn btn-ghost btn-sm", onclick: function () {
        if (Store.getEngine() !== "eleven") { toast("Switch engine to ElevenLabs first", "warn"); return; }
        if (!Store.getElKey() || !Store.getElVoice()) { toast("Add a key and voice ID first", "warn"); return; }
        var all = (window.READER || []).slice();
        var i = 0;
        status.textContent = "Saving audio 0/" + all.length + "…";
        (function next() {
          if (i >= all.length) { status.textContent = "Audio saved on device"; toast("Audio saved", "ok"); return; }
          var tp = all[i++];
          window.ElevenTTS.precache((tp.paras || []).join("\n\n"), Store.getElKey(), Store.getElVoice(), null, null, function () {
            status.textContent = "Saving audio " + i + "/" + all.length + "…";
            next();
          });
        })();
      } }, [icon("download", "", 15), "Save audio"]),
      el("button", { class: "btn btn-ghost btn-sm", onclick: function () {
        if (window.AudioCache) window.AudioCache.clearAll().then(function () { toast("Saved audio cleared"); });
      } }, [icon("trash", "", 15), "Clear audio"])
    ]);
    settings.appendChild(settingsActions);
    root.appendChild(settings);
    syncEngine();

    // populate voices
    if (window.TTS.getVoices) {
      window.TTS.getVoices(function (list) {
        list.sort(function (a, b) { return ((a.lang || "").indexOf("en") === 0 ? 0 : 1) - ((b.lang || "").indexOf("en") === 0 ? 0 : 1); });
        clear(voiceSel);
        voiceSel.appendChild(el("option", { value: "0", text: "Default voice" }));
        list.forEach(function (v) {
          var o = el("option", { value: String(v.idx), text: v.name + (v.lang ? " · " + v.lang : "") });
          if (Store.getVoice() === v.idx) o.selected = true;
          voiceSel.appendChild(o);
        });
      });
    }

    // dock
    root.appendChild(el("div", { class: "reader-dock" }, [
      el("button", { class: "dock-main", onclick: togglePlay }, [playBtn, playLabel]),
      el("button", { class: "dock-btn", onclick: stopAll, "aria-label": "Stop" }, [icon("pause", "", 18)]),
      repBtn, autoBtn, settingsBtn
    ]));
    root.appendChild(status);

    root.appendChild(el("footer", { class: "reader-foot" }, [
      el("button", { class: "text-btn", onclick: function () { stopAll(); if (myIdx > 0) Router.go("reader", { id: siblings[myIdx - 1].id }); } }, [icon("arrowLeft", "", 14), "Previous"]),
      el("button", { class: "text-btn", onclick: function () { stopAll(); if (myIdx < siblings.length - 1) Router.go("reader", { id: siblings[myIdx + 1].id }); } }, ["Next", icon("arrowRight", "", 14)])
    ]));

    if (!window.TTS.available()) status.textContent = "No text-to-speech engine found on this device.";
    app.appendChild(root);
  }

  function selectField(label, options, value, onChange) {
    var sel = el("select", { class: "field-select" });
    options.forEach(function (o) {
      var opt = el("option", { value: String(o[0]), text: o[1] });
      if (String(value) === String(o[0])) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.onchange = function () { onChange(sel.value); };
    return el("label", { class: "field" }, [el("span", { class: "field-label", text: label }), sel]);
  }

  function fieldInput(placeholder, value, onInput) {
    var input = el("input", { class: "field-input", type: "text", placeholder: placeholder, value: value || "" });
    input.oninput = function () { onInput(input.value.trim()); };
    return input;
  }

  // ------------------------------------------------------------- IMPORT
  function importDoc(app) {
    clear(app);
    var root = view("import");
    root.appendChild(UI.topbar({ back: true, title: "Manage documents", subtitle: "Turn any file into a course" }));

    var input = el("input", { type: "file", accept: ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document", style: "display:none" });
    var status = el("div", { class: "import-status", text: "" });
    var listWrap = el("div", { class: "course-list" });

    function refreshList() {
      clear(listWrap);
      var courses = window.CURRICULUM || [];
      if (!courses.length) {
        listWrap.appendChild(UI.emptyState("upload", "No documents yet", "Pick a file below to create your first course. Everything stays on this device."));
      }
      courses.forEach(function (c) {
        var p = progressForCourse(c);
        var userDoc = c.id && c.id.indexOf("user-") === 0;
        listWrap.appendChild(el("div", { class: "doc-card" }, [
          UI.courseCard(c, { onclick: function () { Router.go("course", { id: c.id }); } }),
          el("div", { class: "doc-actions" }, [
            el("span", { class: "doc-meta", text: (c.fileName || c.code || "Document") + (userDoc ? " · imported" : " · built-in") }),
            userDoc ? el("button", { class: "btn btn-ghost btn-xs", onclick: function () {
              if (confirm("Delete '" + c.title + "' and its progress?")) { Store.deleteUserCourse(c.id); toast("Deleted"); refreshList(); }
            } }, [icon("trash", "", 14), "Delete"]) : null
          ])
        ]));
      });
    }

    input.onchange = function () {
      if (!input.files.length) return;
      var f = input.files[0];
      var btn = root.querySelector("#import-doc-btn");
      if (btn) { btn.disabled = true; btn.innerHTML = ""; btn.appendChild(icon("refresh", "spin", 16)); btn.appendChild(document.createTextNode(" Reading " + f.name)); }
      status.textContent = "Starting…";
      window.Importer.importFile(f, function (m) {
        status.textContent = m;
        if (btn) btn.textContent = m;
      }).then(function (built) {
        status.textContent = "Created " + built.course.title;
        toast("Course created ✓", "ok");
        refreshList();
        if (btn) { btn.disabled = false; btn.innerHTML = ""; btn.appendChild(icon("upload", "", 16)); btn.appendChild(document.createTextNode(" Pick a file")); }
      }).catch(function (e) {
        var msg = (e && e.message) || "Import failed";
        status.textContent = msg;
        toast(msg, "warn");
        if (btn) { btn.disabled = false; btn.innerHTML = ""; btn.appendChild(icon("upload", "", 16)); btn.appendChild(document.createTextNode(" Pick a file")); }
      });
      input.value = "";
    };

    root.appendChild(el("section", { class: "import-hero" }, [
      el("span", { class: "import-orb" }, [icon("upload", "", 30)]),
      el("div", { class: "import-title", text: "Drop in your notes." }),
      el("p", { class: "import-sub", text: "PDF, DOCX or TXT up to 15 MB. xcool builds lessons, flashcards and an audio chapter for each document — fully offline." }),
      el("button", { id: "import-doc-btn", class: "btn btn-primary btn-block", onclick: function () { input.click(); } }, [icon("upload", "", 17), "Pick a file"]),
      status
    ]));

    var drop = el("div", { class: "drop-zone", text: "or drag a file here" });
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = function () { drop.classList.remove("over"); };
    drop.ondrop = function (e) {
      e.preventDefault(); drop.classList.remove("over");
      var f = e.dataTransfer.files[0];
      if (f) window.Importer.importFile(f).then(function (b) { toast("Added " + b.course.title, "ok"); refreshList(); }).catch(function (er) { toast(er.message, "warn"); });
    };
    root.appendChild(drop);
    root.appendChild(input);

    // Optional free AI keys
    var aiToggle = el("button", { class: "accordion-head" }, [
      el("span", { class: "setting-ic" }, [icon("sparkles", "", 18)]),
      el("span", { class: "setting-copy" }, [
        el("span", { class: "setting-title", text: "AI-enhanced quizzes" }),
        el("span", { class: "setting-sub", text: "Optional · free keys · local only" })
      ]),
      el("span", { class: "unit-chevron" }, [icon("chevronDown", "", 17)])
    ]);
    var aiBody = el("div", { class: "accordion-body" }, [
      el("p", { class: "setting-sub", text: "xcool works with zero setup. A free key upgrades future imports to richer questions. Keys stay in this device's storage." }),
      fieldInput("Hugging Face token", Store.getHFKey(), function (v) { Store.setHFKey(v); }),
      fieldInput("Google AI Studio (Gemini) key", Store.getGeminiKey(), function (v) { Store.setGeminiKey(v); }),
      fieldInput("Groq key", Store.getGroqKey(), function (v) { Store.setGroqKey(v); })
    ]);
    aiToggle.onclick = function () { aiBody.classList.toggle("is-open"); aiToggle.querySelector(".unit-chevron").classList.toggle("collapsed"); };
    root.appendChild(el("section", { class: "accordion" }, [aiToggle, aiBody]));

    root.appendChild(UI.sectionHead("Your documents", String((window.CURRICULUM || []).length)));
    root.appendChild(listWrap);

    if ((window.CURRICULUM || []).length) {
      root.appendChild(el("button", { class: "btn btn-danger-ghost btn-block", style: { marginTop: "14px" }, onclick: function () {
        if (confirm("Remove every imported document? Built-in courses and their progress are kept.")) {
          Store.clearAllUserDocs(); toast("Imported documents cleared"); refreshList();
        }
      } }, [icon("trash", "", 16), "Clear imported documents"]));
    }

    refreshList();
    app.appendChild(root);
  }

  return {
    home: home, library: library, coursePath: coursePath, stats: stats, review: review,
    practice: practice, readerList: readerList, readerTopic: readerTopic, importDoc: importDoc,
    progressForCourse: progressForCourse
  };
})();
