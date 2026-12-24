/* ==========================================================================
 * script.js -- entry point
 * --------------------------------------------------------------------------
 * Builds the scene, fetches everything the lesson will show or play behind
 * the welcome screen's loading line (js/loader.js), and starts the lesson
 * once ALL of it is here -- never before (js/pages.js, runFrom).
 * Nothing here decides what happens: that is pages.js and the sections.
 * ========================================================================== */
(function (global) {
  'use strict';

  var kept = [];
  function imageReady(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      function done() { kept.push(img); resolve(true); }
      img.onload = function () { if (img.decode) img.decode().then(done, done); else done(); };
      img.onerror = function () { resolve(false); };
      img.src = src;
    });
  }

  function boot() {
    if (!global.Motion || !global.Flow || !global.Typer || !global.Mascot ||
        !global.Beats || !global.Pages || !global.Shapes) {
      console.error('script.js: a module did not load. Check the <script> order in index.html.');
      return;
    }
    if (global.Scenery) {
      global.Scenery.snowfall(document.getElementById('snow'));
      global.Scenery.welcomeSnow(document.getElementById('welcomeFlakes'), document.getElementById('welcome'));
    }
    global.Pages.init();

    var tasks = [];
    /* `lane`: see js/loader.js -- what the loading screen itself shows first,
       then the bird's sheets, the pictures and the clips beside each other */
    function add(name, weight, run, lane) { tasks.push({ name: name, weight: weight, run: run, lane: lane }); }
    ['welcome-bg.webp', 'title.webp', 'board-bg.webp', 'board-face.webp', 'play.webp'].forEach(function (name, i) {
      var src = 'assets/images/welcome/' + name;
      add(src, 3, function () { return imageReady(src); }, i < 2 ? 'first' : 'art');
    });
    Object.keys(global.Mascot.SHEETS).forEach(function (clip) {
      add('sheet ' + clip, 8, function () { return global.Mascot.load(clip); }, 'bird');
    });
    if (document.fonts && document.fonts.forEach) {
      document.fonts.forEach(function (face) {
        add('font ' + face.family + ' ' + face.weight, 2, function () {
          return face.load().then(function () { return true; }, function () { return false; });
        }, 'first');
      });
    }
    var A = global.GameAudio;
    var sounds = (global.Beats.sounds ? global.Beats.sounds() : [])
      .concat(global.I18n && global.I18n.clips ? global.I18n.clips() : []);
    if (A) sounds.forEach(function (url) { add(url, 1, function () { return A.load(url); }, 'sound'); });

    if (global.Loader) global.Loader.run(tasks);

    if (!global.Pages.started()) global.Pages.run();
    global.replay = function () { return global.Pages.run(); };
    global.skip = function () { return global.Flow.skip(); };
  }

  function start() {
    if (!global.I18n) { boot(); return; }
    global.I18n.load(function () {
      global.I18n.applyStatic();
      boot();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
