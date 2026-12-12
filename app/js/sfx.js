// All sound effects disabled by request - no-op stubs keep call sites safe.
(function () {
  var noop = function () {};
  window.Sound = { correct: noop, wrong: noop, click: noop, complete: noop, levelup: noop };
})();
