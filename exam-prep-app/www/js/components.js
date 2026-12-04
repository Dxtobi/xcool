// Shared DOM + UI primitives.
window.UI = (function () {
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v === null || v === undefined) continue;
        if (k === "class") e.className = v;
        else if (k === "html") e.innerHTML = v;
        else if (k === "text") e.textContent = v;
        else if (k === "style" && typeof v === "object") {
          for (var s in v) e.style.setProperty(s, v[s]);
        } else if (k.slice(0, 2) === "on" && typeof v === "function") {
          e.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "dataset") {
          for (var d in v) e.dataset[d] = v[d];
        } else {
          e.setAttribute(k, v === true ? "" : v);
        }
      }
    }
    if (children !== null && children !== undefined) {
      if (!Array.isArray(children)) children = [children];
      children.forEach(function (c) {
        if (c === null || c === undefined) return;
        e.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
      });
    }
    return e;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function icon(name, cls, size) {
    return Icons.el(name, cls, size);
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var t = document.getElementById("toast");
    if (!t) return;
    clear(t);
    var ic = kind === "warn" ? "info" : (kind === "ok" ? "check" : "sparkles");
    t.appendChild(icon(ic, "toast-ic", 18));
    t.appendChild(el("span", { text: msg }));
    t.className = "toast show" + (kind ? " " + kind : "");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "toast"; }, 2600);
  }

  function logo(size) {
    return el("a", { class: "brand" + (size === "sm" ? " brand-sm" : ""), href: "#/home", "aria-label": "xcool home" }, [
      el("span", { class: "brand-mark", text: "x" }),
      el("span", { class: "brand-word", html: "cool<span class='brand-dot'>.</span>" })
    ]);
  }

  function avatar(letter) {
    return el("button", {
      class: "avatar", "aria-label": "Your profile",
      onclick: function () { Router.go("stats"); }
    }, [el("span", { text: letter || "S" })]);
  }

  function topbar(opts) {
    opts = opts || {};
    var left = opts.back
      ? el("button", {
          class: "icon-btn", "aria-label": "Back",
          onclick: opts.onBack || function () { window.NavBack ? window.NavBack(false) : Router.go("home"); }
        }, [icon("arrowLeft", "", 22)])
      : (opts.logo ? logo("sm") : el("span", { class: "topbar-spacer" }));
    var right = opts.right || [];
    return el("header", { class: "topbar" + (opts.flat ? " topbar-flat" : "") }, [
      left,
      el("div", { class: "topbar-mid" }, [
        opts.title ? el("div", { class: "topbar-title", text: opts.title }) : null,
        opts.subtitle ? el("div", { class: "topbar-sub", text: opts.subtitle }) : null
      ]),
      el("div", { class: "topbar-right" }, right)
    ]);
  }

  function sectionHead(title, actionText, action) {
    return el("div", { class: "section-head" }, [
      el("h2", { class: "section-title", text: title }),
      actionText ? el("button", { class: "text-btn", onclick: action || function () {} }, [actionText, icon("arrowRight", "text-btn-ic", 15)]) : null
    ]);
  }

  function pill(text, kind) {
    return el("span", { class: "pill" + (kind ? " " + kind : ""), text: text });
  }

  function progressBar(pct, cls) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    return el("div", { class: "progress" + (cls ? " " + cls : ""), role: "progressbar", "aria-valuenow": p, "aria-valuemin": 0, "aria-valuemax": 100 }, [
      el("span", { class: "progress-fill", style: { width: p + "%" } })
    ]);
  }

  function ring(pct, opts) {
    opts = opts || {};
    var size = opts.size || 76;
    var stroke = opts.stroke || 7;
    var r = (size - stroke) / 2;
    var c = 2 * Math.PI * r;
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    var wrap = el("div", { class: "ring" + (opts.className ? " " + opts.className : ""), style: { width: size + "px", height: size + "px" } });
    wrap.innerHTML =
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + " " + size + '">' +
      '<circle class="ring-track" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke-width="' + stroke + '"/>' +
      '<circle class="ring-fill" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke-width="' + stroke + '" ' +
      'stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + (c * (1 - p / 100)).toFixed(2) + '" ' +
      'transform="rotate(-90 ' + size / 2 + " " + size / 2 + ')"/></svg>';
    var center = el("div", { class: "ring-center" });
    if (opts.value !== undefined) center.appendChild(el("span", { class: "ring-value", text: String(opts.value) }));
    if (opts.label) center.appendChild(el("span", { class: "ring-label", text: opts.label }));
    wrap.appendChild(center);
    return wrap;
  }

  function courseGlyph(course, cls) {
    return el("span", { class: "course-glyph" + (cls ? " " + cls : ""), style: { "--tint": course.color || "#C9F04B" } }, [
      icon(course.icon || "book", "", 22)
    ]);
  }

  function courseCard(course, opts) {
    opts = opts || {};
    var lessons = window.allLessons(course);
    var done = lessons.filter(function (x) { return Store.isLessonDone(x.lesson.id); }).length;
    var pct = lessons.length ? Math.round((done / lessons.length) * 100) : 0;
    if (opts.progress) pct = opts.progress;
    var card = el("button", {
      class: "course-card" + (opts.compact ? " compact" : ""),
      style: { "--c": course.color || "#C9F04B" },
      onclick: opts.onclick || function () { Router.go("course", { id: course.id }); }
    }, [
      el("span", { class: "course-row" }, [
        courseGlyph(course),
        el("span", { class: "course-copy" }, [
          el("span", { class: "course-code", text: (course.code || "COURSE") + "  ·  " + lessons.length + " lessons" }),
          el("span", { class: "course-name", text: course.title }),
          el("span", { class: "course-meta", text: done + " of " + lessons.length + " complete · " + pct + "%" })
        ]),
        el("span", { class: "course-go" }, [icon("chevronRight", "", 18)])
      ]),
      progressBar(pct, "course-progress")
    ]);
    return card;
  }

  function statTile(ic, value, label, tone) {
    return el("div", { class: "stat-tile" + (tone ? " tone-" + tone : "") }, [
      el("span", { class: "stat-ic" }, [icon(ic, "", 17)]),
      el("span", { class: "stat-value", text: String(value) }),
      el("span", { class: "stat-label", text: label })
    ]);
  }

  function emptyState(ic, title, body, action) {
    return el("div", { class: "empty" }, [
      el("span", { class: "empty-ic" }, [icon(ic || "sparkles", "", 26)]),
      el("div", { class: "empty-title", text: title }),
      el("div", { class: "empty-body", text: body || "" }),
      action || null
    ]);
  }

  function tabbar(active) {
    var items = [
      { route: "home", label: "Home", icon: "home" },
      { route: "library", label: "Learn", icon: "layers" },
      { route: "practice", label: "Practice", icon: "bolt" },
      { route: "readers", label: "Listen", icon: "headphones" },
      { route: "stats", label: "You", icon: "user" }
    ];
    var group = { "course": "library", "learn": "library", "reader": "readers", "review": "practice", "reviewrun": "practice", "import": "stats" };
    var current = group[active] || active || "home";
    return el("nav", { class: "tabbar", "aria-label": "Main" }, items.map(function (it) {
      var on = current === it.route;
      return el("button", {
        class: "tab" + (on ? " is-active" : ""),
        "aria-current": on ? "page" : null,
        onclick: function () { Router.go(it.route); }
      }, [
        el("span", { class: "tab-ic" }, [icon(it.icon, "", 21)]),
        el("span", { class: "tab-label", text: it.label })
      ]);
    }));
  }

  function fmtDate(d) {
    try {
      return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    } catch (e) { return ""; }
  }

  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return "Still up";
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }

  function nextLesson() {
    var best = null;
    (window.CURRICULUM || []).forEach(function (course) {
      var lessons = window.allLessons(course);
      for (var i = 0; i < lessons.length; i++) {
        if (!Store.isLessonDone(lessons[i].lesson.id)) {
          if (!best) best = { course: course, unit: lessons[i].unit, lesson: lessons[i].lesson, index: i };
          return;
        }
      }
    });
    return best;
  }

  function courseDoneCount() {
    var n = 0;
    (window.CURRICULUM || []).forEach(function (c) {
      window.allLessons(c).forEach(function (x) { if (Store.isLessonDone(x.lesson.id)) n++; });
    });
    return n;
  }

  return {
    el: el, clear: clear, esc: esc, icon: icon, toast: toast, logo: logo, avatar: avatar,
    topbar: topbar, sectionHead: sectionHead, pill: pill, progress: progressBar, ring: ring,
    courseGlyph: courseGlyph, courseCard: courseCard, statTile: statTile, emptyState: emptyState,
    tabbar: tabbar, fmtDate: fmtDate, greeting: greeting, nextLesson: nextLesson,
    courseDoneCount: courseDoneCount
  };
})();
