/* ==========================================================================
 * scenery.js -- the snow falling over the winter market
 * --------------------------------------------------------------------------
 * Two canvases, one behind the lesson and one on the welcome, each with its
 * own snowfall: flakes of many depths, the near ones big, quick and bright,
 * the far ones small, slow and faint, each swaying as it falls.
 *
 *   Scenery.snowfall(host)             the lesson's snow, behind the board,
 *                                      over the page background
 *                                      (board-bg.webp, cover)
 *   Scenery.welcomeSnow(host, welcome) the welcome's snow, heavier, over the
 *                                      whole window
 *
 * One gsap.ticker callback each, time-based (delta time), drawing only while
 * its picture is on show: the lesson's snow rests while the welcome covers
 * it, the welcome's once it has gone. These loops belong to the page, not to
 * a scene, so a Replay does not stop them. Canvas only, so nothing here
 * costs layout. prefers-reduced-motion: one still frame of snow, no loop.
 *
 * Load order: after js/libs/gsap.min.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  var gsap = global.gsap;
  var TAU = Math.PI * 2;

  /* The backgrounds' own size: flake sizes and speeds are in its pixels,
     times its scale on screen, so the snow keeps its look at every size. */
  var PIC_W = 1671, PIC_H = 941;

  var LESSON_FPS = 30;          /* the lesson has its own motion; snow needs no more */
  var LESSON_DPR = 1.5;
  var WELCOME_DPR = 1.5;        /* soft dots: finer than this cannot be seen, only paid for */
  var LESSON_SNOW = 60;
  var WELCOME_SNOW = 140;

  function reduced() {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* a small seeded generator: the same first snowfall on every visit */
  function seeded(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var dot = null;
  /* the soft white dot every flake is stamped from */
  function softDot() {
    if (dot) return dot;
    dot = document.createElement('canvas');
    dot.width = dot.height = 64;
    var g = dot.getContext('2d');
    var grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.38, 'rgba(255,255,255,.82)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return dot;
  }

  /* ---- a canvas of its own ------------------------------------------------------
     Sized to its host in CSS pixels, drawn at the device's pixel ratio (up to
     a cap). */
  function surface(host, cap) {
    var canvas = document.createElement('canvas');
    canvas.className = 'sky__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    var view = { canvas: canvas, ctx: canvas.getContext('2d'), w: 1, h: 1, dpr: 1 };
    view.size = function () {
      view.w = Math.max(1, Math.round(host.clientWidth || global.innerWidth));
      view.h = Math.max(1, Math.round(host.clientHeight || global.innerHeight));
      view.dpr = Math.min(global.devicePixelRatio || 1, cap);
      canvas.width = Math.round(view.w * view.dpr);
      canvas.height = Math.round(view.h * view.dpr);
    };
    view.clear = function () {
      view.ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      view.ctx.clearRect(0, 0, view.w, view.h);
    };
    /* the background picture's scale on screen (it is laid at `cover`) */
    view.k = function () { return Math.max(view.w / PIC_W, view.h / PIC_H); };
    return view;
  }

  /* ---- snow ------------------------------------------------------------------------
     Kept as fractions of the canvas, so a resize needs no re-seeding. */
  function makeSnow(count, rnd) {
    var flakes = [];
    for (var i = 0; i < count; i++) {
      var depth = Math.pow(rnd(), 1.7);                  /* most are far */
      flakes.push({
        x: rnd(), y: rnd(), d: depth,
        r: 1.4 + 4.2 * depth,
        v: 24 + 62 * depth,
        a: 0.45 + 0.5 * depth,
        sway: 6 + 20 * depth,
        freq: 0.4 + rnd() * 0.7,
        ph: rnd() * TAU
      });
    }
    return flakes;
  }
  function drawSnow(view, flakes, k, clock, dt) {
    var ctx = view.ctx, sprite = softDot();
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      if (dt) {
        f.y += (f.v * k * dt) / view.h;
        if (f.y > 1.03) { f.y = -0.03; f.x = Math.random(); }
      }
      var x = f.x * view.w + Math.sin(clock * f.freq + f.ph) * f.sway * k;
      var y = f.y * view.h;
      var s = f.r * k * 2;
      ctx.globalAlpha = f.a;
      ctx.drawImage(sprite, x - s, y - s, s * 2, s * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* One snowfall on its own canvas. `covered()` says when there is nothing
     to see (the loop then rests); `fps` caps the redraws (0: every frame). */
  function fall(host, opts) {
    var view = surface(host, opts.dpr);
    var flakes = makeSnow(opts.count, seeded(opts.seed));
    var still = !gsap || reduced();
    var clock = 0, acc = 0, wasCovered = opts.covered();

    function paint(dt) {
      view.clear();
      drawSnow(view, flakes, view.k(), clock, dt);
    }
    function fit() { view.size(); paint(0); }
    fit();
    if (global.ResizeObserver) new ResizeObserver(fit).observe(host);
    else global.addEventListener('resize', fit);
    if (still) return;

    gsap.ticker.add(function (time, deltaMs) {
      if (opts.covered()) { wasCovered = true; return; }
      if (wasCovered) { wasCovered = false; fit(); }  /* back on show: sized afresh */
      var dt = Math.min(deltaMs, 100) / 1000;          /* a hidden tab does not leap */
      clock += dt;
      acc += dt;
      if (opts.fps && acc < 1 / opts.fps) return;
      paint(acc);
      acc = 0;
    });
  }

  /* ---- the lesson's snow, behind the board -------------------------------------- */
  function snowfall(host) {
    if (!host) return;
    var welcome = document.getElementById('welcome');
    fall(host, {
      count: LESSON_SNOW, seed: 20261210, dpr: LESSON_DPR, fps: LESSON_FPS,
      covered: function () { return !!welcome && !welcome.hidden; }
    });
  }

  /* ---- the welcome's snow, over the whole window ---------------------------------- */
  function welcomeSnow(host, welcome) {
    if (!host) return;
    welcome = welcome || host.parentNode;
    fall(host, {
      count: WELCOME_SNOW, seed: 941, dpr: WELCOME_DPR, fps: 0,
      covered: function () { return welcome.hidden; }
    });
  }

  global.Scenery = { snowfall: snowfall, welcomeSnow: welcomeSnow, softDot: softDot };
})(window);
