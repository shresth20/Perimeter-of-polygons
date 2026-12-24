/* ==========================================================================
 * loader.js -- the loading line on the welcome screen, where Start will be
 * --------------------------------------------------------------------------
 * Everything the lesson will show or play is loaded -- fetched AND decoded --
 * before Start is offered: the artwork, every pose of the bird, the fonts,
 * the chimes and every voice clip. Nothing is left to be fetched mid-lesson.
 *
 * The lesson does not start until ALL of it is here. A file that fails is
 * tried again (TRIES times, a little longer apart each time); one that still
 * will not come leaves a message and a Try again button on the screen in
 * place of Start, and is named in the console.
 *
 * What the loading screen itself is made of comes first, and is shown all
 * together once it is ready (.welcome.is-ready). The rest then loads behind
 * it a few files at a time: everything at once keeps the browser so busy
 * decoding that the screen freezes.
 *
 *   Loader.run(tasks)  tasks: [{ name, weight, lane, run() -> Promise<bool> }]
 *                      lane: 'first' before all else, then the other lanes
 *                      side by side, LANES[lane] files at a time each
 *   Loader.ready()     resolves once everything has loaded and the line has
 *                      left; never, if something could not be loaded
 *   Loader.done()      true from then on
 *
 * Load order: after js/i18n.js and js/audio.js, before js/script.js
 * ========================================================================== */
var Loader = (function (global) {
  'use strict';

  var LANES = { first: 8, bird: 2, art: 1, sound: 6 };   /* files at once, by lane */
  var TRIES = 4;
  var TRY_AFTER = 500;          /* ms before the second try; twice that before the next */
  var TRY_DEADLINE = 30000;     /* ms one try may take                         */
  var SHOW_BY = 4000;           /* ms: the screen is shown by now, ready or not */
  var HOLD_FULL = 280;          /* ms the full line is seen before it leaves   */
  var LEAVE_MS = 260;           /* = .loader.is-done's transition in style.css */

  var box = null, fill = null, pct = null;
  var total = 0, got = 0, shown = -1;
  var missing = [];
  var over = false;
  var finish = null;
  var finished = new Promise(function (resolve) { finish = resolve; });
  var running = false;

  function reducedMotion() {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }
  function wait(ms, value) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(value); }, ms); });
  }

  /* The fill is slid, not resized (transform only); the CSS transition
     eases each step so a burst of small files reads as one smooth run. */
  function paint() {
    var p = total ? Math.min(1, got / total) : 1;
    var n = Math.floor(p * 100);
    if (n === shown) return;
    shown = n;
    if (fill) fill.style.transform = 'translateX(' + (n - 100) + '%)';
    if (pct) pct.textContent = global.T ? global.T('loadPercent', { n: n }) : n + '%';
    if (box) box.setAttribute('aria-valuenow', String(n));
  }

  /* One go at a file: true only when it is really here. */
  function attempt(task) {
    var p;
    try { p = Promise.resolve(task.run()); } catch (e) { p = Promise.resolve(false); }
    return Promise.race([
      p.then(function (ok) { return ok === true; }, function () { return false; }),
      wait(TRY_DEADLINE, false)
    ]);
  }
  function fetchTask(task) {
    var tries = 0;
    function go() {
      return attempt(task).then(function (ok) {
        if (ok) { got += task.weight || 1; paint(); return; }
        if (++tries >= TRIES) { missing.push(task.name || '?'); return; }
        return wait(TRY_AFTER * Math.pow(2, tries - 1)).then(go);
      });
    }
    return go();
  }
  function lane(tasks, width) {
    var next = 0;
    function worker() {
      if (next >= tasks.length) return Promise.resolve();
      return fetchTask(tasks[next++]).then(worker);
    }
    var workers = [];
    for (var i = 0; i < Math.min(width, tasks.length); i++) workers.push(worker());
    return Promise.all(workers);
  }

  function show() {
    var w = document.getElementById('welcome');
    if (w) w.classList.add('is-ready');
  }

  /* The line full, held a moment, and away; Start takes its place. */
  function leave() {
    var calm = reducedMotion();
    return wait(calm ? 0 : HOLD_FULL).then(function () {
      if (box) box.classList.add('is-done');
      return wait(calm ? 0 : LEAVE_MS);
    }).then(function () {
      if (box) box.setAttribute('hidden', '');
    });
  }
  function fail() {
    if (global.console) console.error('[loader] could not load ' + missing.length + ' file(s); the lesson waits for them:', missing);
    var note = document.getElementById('loaderFail'), again = document.getElementById('loaderRetry');
    if (box) box.classList.add('is-failed');
    if (note) note.removeAttribute('hidden');
    if (again) {
      again.addEventListener('click', function () { global.location.reload(); });
      again.focus();
    }
  }

  function run(tasks) {
    if (running) return finished;
    running = true;
    box = document.getElementById('loader');
    fill = document.getElementById('loaderFill');
    pct = document.getElementById('loaderPct');

    tasks = tasks || [];
    total = tasks.reduce(function (s, t) { return s + (t.weight || 1); }, 0);
    paint();

    var lanes = {};
    tasks.forEach(function (t) {
      var l = LANES[t.lane] ? t.lane : 'art';
      (lanes[l] = lanes[l] || []).push(t);
    });
    var first = lane(lanes.first || [], LANES.first);
    delete lanes.first;
    var late = setTimeout(show, SHOW_BY);

    first.then(function () {
      clearTimeout(late);
      show();
      return Promise.all(Object.keys(lanes).map(function (l) { return lane(lanes[l], LANES[l]); }));
    }).then(function () {
      if (missing.length) { fail(); return; }
      return leave().then(function () { over = true; finish(); });
    });
    return finished;
  }

  return {
    run: run,
    ready: function () { return finished; },
    done: function () { return over; }
  };
})(window);
