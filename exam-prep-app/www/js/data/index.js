// Aggregates the generated content pack with documents the user imported.
// The bundled pack is always available offline. A newer pack can be applied
// at runtime by window.Content without a reload.
(function () {
  var bundledCourses = [];
  var bundledReader = [];

  function packOf(pack) {
    return {
      courses: (pack && pack.courses) ? pack.courses.slice() : [],
      reader: (pack && pack.reader) ? pack.reader.slice() : []
    };
  }

  function userDocs() {
    try {
      if (window.Store && window.Store.getUserCourses) {
        return { courses: window.Store.getUserCourses() || [], reader: window.Store.getUserReader() || [] };
      }
      var raw = localStorage.getItem("examprep_userdocs_v1");
      if (!raw) return { courses: [], reader: [] };
      var parsed = JSON.parse(raw);
      return { courses: parsed.courses || [], reader: parsed.reader || [] };
    } catch (e) {
      return { courses: [], reader: [] };
    }
  }

  function rebuild() {
    var docs = userDocs();
    window.CURRICULUM = bundledCourses.concat(docs.courses);
    window.READER = bundledReader.concat(docs.reader);
    try { window.dispatchEvent(new CustomEvent("xcool:curriculum")); } catch (e) {}
  }

  var initial = packOf(window.BUNDLED_CONTENT);
  bundledCourses = initial.courses;
  bundledReader = initial.reader;
  rebuild();

  window.applyContentPack = function (pack) {
    var next = packOf(pack);
    bundledCourses = next.courses;
    bundledReader = next.reader;
    rebuild();
  };

  // Kept for the importer: merge freshly imported docs without a reload.
  window.reloadCurriculum = function () {
    rebuild();
  };

  window.getCourse = function (id) {
    return window.CURRICULUM.find(function (c) { return c.id === id; });
  };

  window.findLesson = function (courseId, lessonId) {
    var course = courseId ? window.getCourse(courseId) : null;
    if (course) {
      for (var u = 0; u < course.units.length; u++) {
        var unit = course.units[u];
        for (var l = 0; l < unit.lessons.length; l++) {
          if (unit.lessons[l].id === lessonId) {
            return { course: course, unit: unit, lesson: unit.lessons[l], unitIndex: u, lessonIndex: l };
          }
        }
      }
      return null;
    }
    for (var ci = 0; ci < window.CURRICULUM.length; ci++) {
      var c2 = window.CURRICULUM[ci];
      for (var ui = 0; ui < (c2.units || []).length; ui++) {
        var u2 = c2.units[ui];
        for (var li = 0; li < (u2.lessons || []).length; li++) {
          if (u2.lessons[li].id === lessonId) {
            return { course: c2, unit: u2, lesson: u2.lessons[li], unitIndex: ui, lessonIndex: li };
          }
        }
      }
    }
    return null;
  };

  window.allLessons = function (course) {
    var list = [];
    if (!course || !course.units) return list;
    course.units.forEach(function (unit, ui) {
      (unit.lessons || []).forEach(function (lesson, li) {
        list.push({ course: course, unit: unit, lesson: lesson, unitIndex: ui, lessonIndex: li });
      });
    });
    return list;
  };

  window.courseQuestionCount = function (course) {
    return window.allLessons(course).reduce(function (n, x) {
      return n + ((x.lesson.questions || []).length);
    }, 0);
  };
})();
