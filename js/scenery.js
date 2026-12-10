/* ==========================================================================
 * scenery.js -- the sky: twinkling stars and falling snow
 * --------------------------------------------------------------------------
 * Two canvases, one behind the lesson and one on the welcome. Every star is
 * a sprite lifted out of the art as it was designed (js/sky-data.js and
 * assets/images/stars.webp, written by tools/build_art.py), drawn back at
 * its own place over the background picture, and left to fade and swell on
 * its own slow beat.
 *
 *   Scenery.snowfall(host)            the lesson's sky, behind the board:
 *                                     the night sky's white stars where the
 *                                     page background (bg.webp, cover) shows
 *                                     them, and a light snowfall
 *   Scenery.welcomeSnow(host, welcome) the welcome: the golden sparkles round
 *                                     the title (placed in #welcomeStage,
 *                                     where the title is) and a little snow
 *
 * One gsap.ticker callback each, time-based (delta time), drawing only while
 * its picture is on show: the lesson's sky rests while the welcome covers
 * it, the welcome's once it has gone. These loops belong to the page, not to
 * a scene, so a Replay does not stop them. Canvas only, so nothing here
 * costs layout. prefers-reduced-motion: one still frame, stars at their
 * brightest, no loop.
 *
 * Load order: after js/libs/gsap.min.js and js/sky-data.js.
 * ========================================================================== */
(function (global) {
  'use strict';

  var gsap = global.gsap;
  var TAU = Math.PI * 2;

  var LESSON_FPS = 30;          /* a slow twinkle needs no more, and the lesson has its own motion */
  var LESSON_DPR = 1.5;
  var WELCOME_DPR = 2;
  var LESSON_SNOW = 46;
  var WELCOME_SNOW = 84;

  function reduced() {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* a small seeded generator: the same twinkle on every visit */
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

  /* a breath that lingers bright and dips: 0 .. 1 */
  function breath(clock, s) {
    var b = 0.5 + 0.5 * Math.sin((clock / s.period) * TAU + s.ph);
    return b * b * (3 - 2 * b);
  }

  /* ---- the sprites ----------------------------------------------------------- */

  var atlas = null, atlasReady = false, atlasWaiting = [];
  function loadAtlas(then) {
    if (atlasReady) { then(); return; }
    atlasWaiting.push(then);
    if (atlas) return;
    atlas = new Image();
    atlas.onload = function () {
      atlasReady = true;
      atlasWaiting.splice(0).forEach(function (f) { f(); });
    };
    atlas.src = global.SkyData ? global.SkyData.atlas : '';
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

  var glintDot = null;
  /* a warm gold dot, for the glints by the holly */
  function goldDot() {
    if (glintDot) return glintDot;
    glintDot = document.createElement('canvas');
    glintDot.width = glintDot.height = 32;
    var g = glintDot.getContext('2d');
    var grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,250,225,1)');
    grad.addColorStop(0.3, 'rgba(255,214,110,.9)');
    grad.addColorStop(1, 'rgba(255,190,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return glintDot;
  }

  /* ---- a canvas of its own ------------------------------------------------------
     Sized to its host in CSS pixels, drawn at the device's pixel ratio (up to
     a cap). Returns the context and the current size. */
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
    return view;
  }

  /* ---- snow ------------------------------------------------------------------------
     Flakes of many depths: near ones big, quick and bright, far ones small,
     slow and faint; each sways as it falls. Kept as fractions of the canvas,
     so a resize needs no re-seeding. Sizes and speeds are in the picture's
     own pixels, times k (the picture's scale on screen). */
  function makeSnow(count, rnd) {
    var flakes = [];
    for (var i = 0; i < count; i++) {
      var depth = Math.pow(rnd(), 1.7);                  /* most are far */
      flakes.push({
        x: rnd(), y: rnd(), d: depth,
        r: 1.4 + 4.2 * depth,
        v: 24 + 62 * depth,
        a: 0.35 + 0.55 * depth,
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

  /* ---- the lesson's sky ---------------------------------------------------------
     The page background is bg.webp at `cover`; the stars are placed through
     the same fit, so each sits on the very spot of the sky it was painted on. */
  function snowfall(host) {
    if (!host || !global.SkyData) return;
    var data = global.SkyData;
    var rnd = seeded(20261210);
    var still = !gsap || reduced();
    var view = surface(host, LESSON_DPR);
    var welcome = document.getElementById('welcome');
    var stars = data.sky.map(function (s) {
      return { x: s[0], y: s[1], sx: s[2], sy: s[3], n: s[4],
               big: s[4] >= 40, period: 2.2 + rnd() * 3.2, ph: rnd() * TAU };
    });
    var flakes = makeSnow(LESSON_SNOW, rnd);
    var clock = 0, acc = 0;

    function paint(dt) {
      if (!atlasReady) return;
      var k = Math.max(view.w / data.w, view.h / data.h);
      var ox = (view.w - data.w * k) / 2, oy = (view.h - data.h * k) / 2;
      var ctx = view.ctx;
      view.clear();
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var b = still ? 1 : breath(clock, s);
        var scale = s.big ? 0.8 + 0.2 * b : 0.88 + 0.12 * b;
        var d = s.n * k * scale;
        ctx.globalAlpha = 0.42 + 0.58 * b;
        ctx.drawImage(atlas, s.sx, s.sy, s.n, s.n, ox + s.x * k - d / 2, oy + s.y * k - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      drawSnow(view, flakes, k, clock, dt);
    }

    function fit() { view.size(); paint(0); }
    fit();
    global.addEventListener('resize', fit);
    loadAtlas(function () { paint(0); });
    if (still) return;

    gsap.ticker.add(function (time, deltaMs) {
      if (welcome && !welcome.hidden) return;   /* covered: nothing to see */
      var dt = Math.min(deltaMs, 100) / 1000;    /* a hidden tab does not leap */
      clock += dt;
      acc += dt;
      if (acc < 1 / LESSON_FPS) return;
      paint(acc);
      acc = 0;
    });
  }

  /* ---- the welcome ----------------------------------------------------------------
     The golden sparkles stand round the title, so they are placed in the
     title's box (#welcomeStage, the picture's shape, set by css/style.css);
     the snow falls over the whole window. */
  function welcomeSnow(host, welcome) {
    if (!host || !global.SkyData) return;
    welcome = welcome || host.parentNode;
    var data = global.SkyData;
    var stage = document.getElementById('welcomeStage');
    var rnd = seeded(941);
    var still = !gsap || reduced();
    var view = surface(host, WELCOME_DPR);
    var box = { x: 0, y: 0, k: 1 };          /* the stage, in the canvas */
    var sparks = data.sparks.map(function (s) {
      var big = s[2] >= 0.9;
      return { x: s[0], y: s[1], scale: s[2], m: data.masters[s[3]], big: big,
               period: (big ? 2.6 : 1.6) + rnd() * 1.6, ph: rnd() * TAU,
               turn: (rnd() < 0.5 ? -1 : 1) * (big ? 0.07 : 0.12) };
    });
    var glints = data.glints.map(function (g) {
      return { x: g[0], y: g[1], r: g[2], period: 1.3 + rnd(), ph: rnd() * TAU };
    });
    var flakes = makeSnow(WELCOME_SNOW, rnd);
    var clock = 0;

    function paint(dt) {
      view.clear();
      var ctx = view.ctx, k = box.k;
      if (atlasReady) {
        for (var i = 0; i < sparks.length; i++) {
          var s = sparks[i];
          var b = still ? 1 : breath(clock, s);
          var size = s.m[2] * s.scale * k * (0.86 + 0.16 * b);
          ctx.save();
          ctx.translate(box.x + s.x * k, box.y + s.y * k);
          if (!still) ctx.rotate(s.turn * (b - 0.5));
          ctx.globalAlpha = 0.62 + 0.38 * b;
          ctx.drawImage(atlas, s.m[0], s.m[1], s.m[2], s.m[2], -size / 2, -size / 2, size, size);
          ctx.restore();
        }
        var gold = goldDot();
        for (var j = 0; j < glints.length; j++) {
          var g = glints[j];
          var gb = still ? 1 : breath(clock, g);
          var r = g.r * k * (1.6 + 1.2 * gb);
          ctx.globalAlpha = 0.35 + 0.65 * gb;
          ctx.drawImage(gold, box.x + g.x * k - r, box.y + g.y * k - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
      }
      var cover = Math.max(view.w / data.w, view.h / data.h);
      drawSnow(view, flakes, cover, clock, dt);
    }

    function fit() {
      view.size();
      var host0 = host.getBoundingClientRect();
      var r = stage ? stage.getBoundingClientRect() : host0;
      box.k = r.width / data.w;
      box.x = r.left - host0.left;
      box.y = r.top - host0.top;
      paint(0);
    }
    fit();
    if (global.ResizeObserver) new ResizeObserver(fit).observe(welcome);
    else global.addEventListener('resize', fit);
    loadAtlas(function () { paint(0); });
    if (still) return;

    var wasHidden = welcome.hidden;
    gsap.ticker.add(function (time, deltaMs) {
      if (welcome.hidden) { wasHidden = true; return; }
      if (wasHidden) { wasHidden = false; fit(); }   /* back for a Replay */
      var dt = Math.min(deltaMs, 100) / 1000;
      clock += dt;
      paint(dt);
    });
  }

  global.Scenery = { snowfall: snowfall, welcomeSnow: welcomeSnow, softDot: softDot };
})(window);
