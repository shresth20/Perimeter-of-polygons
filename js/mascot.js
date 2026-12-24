/* ==========================================================================
 * mascot.js -- Swiftee, played from the sprite sheets
 * --------------------------------------------------------------------------
 * The character ships as uniform-grid sprite sheets, not as GIFs: one sheet
 * per animation, every cell the same size, and the pivot at each cell's exact
 * centre for every frame of every animation. That last property is the whole
 * point of the pipeline -- it means we can cut from the end of `wave_stop` to
 * the first frame of `talking` and the bird does not shift a pixel. A GIF
 * could not do that, and could not be paused on a chosen frame either.
 *
 * The bird is drawn on a small canvas, not shown as a CSS background. Before
 * Start is offered every cell the game uses is cut out of its sheet and kept
 * as a ready bitmap (load, below), so a change of pose is one drawImage of
 * pixels already in memory. A CSS background pointed at another sheet has to
 * wait for the browser to decode it -- up to 44MB -- and paints NOTHING until
 * then: the bird blinked out for a frame as it changed pose. The canvas is
 * kept at the size it is shown at, so the bird is as sharp centre stage as it
 * is small on the board's header.
 *
 * Two poses that were drawn apart (the confused one and the rest, say) are
 * not dissolved into one another -- half-way through, that is two see-through
 * birds, and reads as a flicker. The bird dips, and comes up out of the dip in
 * the new pose (DIP_*, below).
 *
 * TIMING is read off a wall clock, exactly as the text reveal is: the frame
 * shown is the frame that SHOULD be showing at performance.now(), not the
 * next one in a chain. A janky frame drops a sprite frame rather than
 * stretching the animation, so the bird never falls behind the line it is
 * speaking.
 *
 * The winter Swiftee (beanie, scarf) is drawn as a handful of frames per
 * move, so a clip can HOLD a cell for several ticks: its sequence (the 4th
 * entry below, one cell per tick at FPS) is what is stepped through. A clip
 * with no sequence plays its cells once each, in order. Cells a sequence
 * leaves out (the art's own half-dissolved ones) are never even cut.
 *
 * The grid table below is printed by tools/build_mascot.py, which builds the
 * sheets from the art in assets/swiftee-assets/new spritesheets/. It is
 * transcribed rather than fetched: the game has to run from file://, where
 * fetch() of a sibling file is blocked. Rebuild the sheets and paste the
 * table again if the art changes.
 * ========================================================================== */
(function (global) {
  'use strict';

  var BASE = 'assets/swiftee-assets/spritesheets/winter/swiftee_';
  var SUFFIX = '.webp';
  var FPS = 20;                     /* ticks a second: every clip's clock */

  /* clip: [ticks, cols, rows, sequence?] -- 512px cells, the bird's feet on
     the same spot in every cell of every clip (tools/build_mascot.py) */
  var SHEETS = {
    /* the idle -- what the bird does between lines: two slow breaths and a blink */
    blinking:        [96, 4, 4, [0,0,0,0,1,1,2,2,3,3,4,5,5,6,7,8,8,9,9,10,10,11,11,11,11,11,11,11,10,10,9,9,8,8,7,6,6,5,4,3,3,2,2,1,1,0,12,13,13,12,0,0,1,1,2,2,3,3,4,5,5,6,7,8,8,9,9,10,10,11,11,11,11,11,11,11,10,10,9,9,8,8,7,6,6,5,4,3,3,2,2,1,1,0,0,0]],
    talk_start:      [ 1, 1, 1],
    talking:         [20, 2, 2, [2,2,2,1,0,0,1,2,2,1,1,0,1,2,2,2,1,0,0,0]],
    talk_stop:       [ 1, 1, 1],
    wave_start:      [ 7, 3, 3, [2,3,4,5,6,7,8]],
    waving:          [ 9, 2, 2, [0,0,0,1,1,2,2,1,1]],
    wave_stop:       [ 8, 4, 3, [0,1,2,3,4,5,6,7]],
    happy_start:     [ 7, 3, 3],
    happy:           [ 9, 2, 2, [0,0,0,1,1,2,2,1,1]],
    happy_stop:      [ 7, 3, 3],
    /* the activity's three moods: a right answer, a wrong one, and the end */
    celebrate_start: [ 5, 3, 3, [2,3,4,5,6]],
    celebrating:     [ 8, 2, 2, [0,0,1,1,2,2,1,1]],
    celebrate_stop:  [ 7, 3, 3, [2,3,4,5,6,7,8]],
    /* no start or stop clip: theirs were dissolves; it is dipped into and out of */
    confused:        [40, 7, 6]
  };

  /* The rig ships transitions, not just loops: play the start once, hold the
     loop for as long as you like, then play the stop once. Cutting straight
     into a loop is what makes a sprite character look like a sprite. */
  var STATES = {
    waving:  { start: 'wave_start',  loop: 'waving',  stop: 'wave_stop'  },
    talking: { start: 'talk_start',  loop: 'talking', stop: 'talk_stop'  },
    happy:   { start: 'happy_start', loop: 'happy',   stop: 'happy_stop' },
    celebrating: { start: 'celebrate_start', loop: 'celebrating', stop: 'celebrate_stop' },
    confused:    { start: null,              loop: 'confused',    stop: null             },
    idle:    { start: null,          loop: 'blinking', stop: null        }
  };

  /* The tick the idle is ENTERED on. Tick 0 is the resting pose, eyes open --
     the same cell every *_stop clip ends on -- so entering there is seamless,
     and the first blink falls a natural two seconds later. */
  var IDLE_ENTRY = 0;
  /* clip -> the frame a loop of it is entered on, when not frame 0 */
  var ENTRY = { blinking: IDLE_ENTRY };

  /* The pose a clip begins and ends in. A clip that begins in the pose on
     show is cut to directly; any other join is dipped. */
  var ENDS = {
    blinking: ['rest', 'rest'], talk_start: ['rest', 'rest'], talking: ['rest', 'rest'], talk_stop: ['rest', 'rest'],
    wave_start: ['rest', 'waving'], waving: ['waving', 'waving'], wave_stop: ['waving', 'rest'],
    happy_start: ['rest', 'happy'], happy: ['happy', 'happy'], happy_stop: ['happy', 'rest'],
    celebrate_start: ['rest', 'cheer'], celebrating: ['cheer', 'cheer'], celebrate_stop: ['happy', 'rest'],
    confused: ['confused', 'confused']
  };
  var DIP_DOWN = 80, DIP_UP = 190;      /* ms: into the dip, and up out of it */
  var DIP_Y = 0.10, DIP_X = 0.05;       /* how much shorter and wider at its foot */

  /* The part of a cell the bird is ever in, in cell px (every used cell of
     every sheet fits it), and the line its feet are on. */
  var CELL = 512, BOX = { x: 60, y: 24, w: 396, h: 432 }, FEET = { x: 256, y: 448 };

  function url(clip) { return BASE + clip + SUFFIX; }

  /* ---- loading -----------------------------------------------------------
     A sheet is fetched, then the cells the clip uses are cut out of it, a few
     milliseconds at a time so the loading screen keeps moving, and the sheet
     itself is let go. The cells are kept for good: a decoded picture the
     browser is free to drop is a picture it may have to decode again in the
     middle of a jump. They are kept no bigger than this screen can show.
       load(clip) resolves true when every cell is ready and false when the
     sheet could not be had; a failure is forgotten, so asking again tries
     again (js/loader.js does). */
  var SLICE = 7;                       /* ms of cutting before a frame is let by */
  var MAX_SHARE = 0.48;                /* the bird's tallest, of the 16:9 frame  */
  var local = false;
  try { local = global.location.protocol === 'file:'; } catch (e) {}

  var keepScale = 0;
  function scaleKept() {
    if (keepScale) return keepScale;
    var sc = global.screen || {};
    var w = Math.max(sc.width || 0, sc.height || 0, global.innerWidth || 0) || 1920;
    var h = Math.min(sc.width || 1e5, sc.height || 1e5);
    var tall = Math.max(global.innerHeight || 0, h < 1e5 ? h : 0) || 1080;
    var need = Math.min(tall, w * 9 / 16) * MAX_SHARE * (global.devicePixelRatio || 1);
    return (keepScale = Math.max(0.5, Math.min(1, Math.ceil(need / CELL * 16) / 16)));
  }

  function fetchSheet(src) {
    /* over http the bytes are decoded off the main thread */
    if (!local && global.fetch && global.createImageBitmap) {
      return global.fetch(src).then(function (r) {
        if (!r.ok) throw new Error(r.status + ' ' + src);
        return r.blob();
      }).then(function (b) { return global.createImageBitmap(b); });
    }
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        /* decoded once, whole: cut from the image itself, every cell could
           mean decoding it over again */
        function got() {
          if (!global.createImageBitmap) { resolve(img); return; }
          global.createImageBitmap(img).then(resolve, function () { resolve(img); });
        }
        if (img.decode) img.decode().then(got, got); else got();
      };
      img.onerror = function () { reject(new Error(src)); };
      img.src = src;
    });
  }
  /* One cell, as pixels of its own. */
  function cutCell(sheet, cols, cell) {
    var k = scaleKept();
    var sx = (cell % cols) * CELL + BOX.x, sy = ((cell / cols) | 0) * CELL + BOX.y;
    /* kept full size: copied straight out, the cheapest way there is */
    if (k === 1 && sheet.close) {
      return global.createImageBitmap(sheet, sx, sy, BOX.w, BOX.h).catch(function () { return drawCell(sheet, sx, sy, k); });
    }
    return Promise.resolve(drawCell(sheet, sx, sy, k));
  }
  function drawCell(sheet, sx, sy, k) {
    var c = document.createElement('canvas');
    c.width = Math.round(BOX.w * k);
    c.height = Math.round(BOX.h * k);
    var x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(sheet, sx, sy, BOX.w, BOX.h, 0, 0, c.width, c.height);
    if (!global.createImageBitmap) return Promise.resolve(c);
    return global.createImageBitmap(c).then(function (b) { c.width = c.height = 0; return b; }, function () { return c; });
  }
  function usedCells(clip) {
    var s = SHEETS[clip], seen = {}, list = [];
    for (var i = 0; i < s[0]; i++) {
      var c = s[3] ? s[3][i] : i;
      if (!seen[c]) { seen[c] = true; list.push(c); }
    }
    return list;
  }
  function breathe() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  var sheets = Object.create(null);    /* clip -> { cells, ready, promise } */
  function load(clip) {
    if (sheets[clip]) return sheets[clip].promise;
    var s = sheets[clip] = { cells: Object.create(null), ready: false, promise: null };
    s.promise = fetchSheet(url(clip)).then(function (sheet) {
      var todo = usedCells(clip), cols = SHEETS[clip][1];
      var since = performance.now();
      function next() {
        if (!todo.length) return null;
        var cell = todo.shift();
        return cutCell(sheet, cols, cell).then(function (b) {
          s.cells[cell] = b;
          if (performance.now() - since < SLICE) return next();
          return breathe().then(function () { since = performance.now(); return next(); });
        });
      }
      return Promise.resolve(next()).then(function () {
        if (sheet.close) sheet.close();
        s.ready = true;
        return true;
      });
    }).catch(function () {
      delete sheets[clip];
      return false;
    });
    return s.promise;
  }

  /* ---- the player ------------------------------------------------------- */

  function create(opts) {
    var o = opts || {};

    var el = document.createElement('div');
    el.className = 'mascot';
    el.setAttribute('aria-hidden', 'true');   /* the bird is decoration; the */
                                              /* line it says is the content */

    /* the bird's own picture, filling the element */
    function picture(host) {
      var c = document.createElement('canvas');
      c.className = 'mascot__pic';
      host.appendChild(c);
      return { canvas: c, ctx: c.getContext('2d') };
    }
    var pic = picture(el);

    var raf = 0;
    var cur = null;        /* { clip, cols, rows, frames, seq, loop, from, live, t0, onEnd } */
    var face = null;       /* { bmp, pose }: the cell on show, and its pose  */
    var drawn = '';        /* what the canvas holds: cell, size and squash   */
    var dip = null;        /* { t0, from, turned }: a pose change under way  */
    var state = null;      /* the STATES key we are holding, if any         */
    var entering = null;   /* enter()'s promise for `state`, while it holds */
    var mirrors = [];      /* { host, pic } painted with the same frame (below) */

    /* ---- mirroring ------------------------------------------------------
       A jump on and off the board is played by two elements at once -- the
       bird itself and the hopper standing in for it behind the board (see
       .hopper in style.css) -- and the two swap at the top of the arc. The
       swap is only invisible if both are showing the SAME frame on the frame
       they swap on, so rather than run a second player, the hopper is drawn
       from this one: every frame drawn on the bird is drawn on the mirror in
       the same statement. */
    function mirror(t) {
      if (!t) return;
      if (mirrors.some(function (m) { return m.host === t; })) return;
      if (!t.__pic) t.__pic = picture(t);
      mirrors.push({ host: t, pic: t.__pic });
      draw(true);
    }
    function unmirror(t) {
      mirrors = mirrors.filter(function (m) { return m.host !== t; });
    }

    /* The canvas at the size it is shown at, in the screen's own pixels. */
    var size = 0;
    function measure() {
      var w = el.clientWidth;
      if (w) size = Math.max(1, Math.round(w * Math.min(global.devicePixelRatio || 1, 3)));
      return size;
    }

    /* Draw the cell on show, squashed by `k` (0: not at all) about its feet.
       Nothing is touched when the picture would come out the same. */
    var ids = 0, squash = 0;
    function draw(force) {
      if (!face || !size) return;
      if (!face.id) face.id = ++ids;
      var key = face.id + '|' + size + '|' + squash.toFixed(3);
      if (!force && key === drawn) return;
      drawn = key;
      onto(pic);
      for (var i = 0; i < mirrors.length; i++) onto(mirrors[i].pic);
    }
    function onto(p) {
      var x = p.ctx, u = size / CELL;
      if (p.canvas.width !== size) { p.canvas.width = p.canvas.height = size; }
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, size, size);
      x.imageSmoothingQuality = 'high';
      x.setTransform(u * (1 + DIP_X * squash), 0, 0, u * (1 - DIP_Y * squash), FEET.x * u, FEET.y * u);
      x.drawImage(face.bmp, BOX.x - FEET.x, BOX.y - FEET.y, BOX.w, BOX.h);
    }
    if (global.ResizeObserver) new ResizeObserver(function () { measure(); draw(); }).observe(el);
    else global.addEventListener('resize', function () { measure(); draw(); });

    /* Put tick `index` of the clip on show. */
    function paint(index) {
      if (!cur || !cur.live) return;
      var cell = cur.seq ? cur.seq[index] : index;
      var bmp = sheets[cur.clip].cells[cell];
      if (!face || face.bmp !== bmp) face = { bmp: bmp, pose: null };
      var ends = ENDS[cur.clip];
      face.pose = cur.loop ? ends[0] : index === cur.frames - 1 ? ends[1] : index === 0 ? ends[0] : null;
      if (!size) measure();
      draw();
    }

    function now() { return performance.now(); }
    function calm() { return !!(global.Motion && global.Motion.reducedMotion && global.Motion.reducedMotion()); }

    function tick() {
      raf = 0;
      if (!cur && !dip) return;
      var t = now();
      if (dip) {
        var d = t - dip.t0;
        if (d < DIP_DOWN && !dip.turned) {
          var a = d / DIP_DOWN;
          squash = dip.from + (1 - dip.from) * a * a;
          draw();
          raf = requestAnimationFrame(tick);
          return;                                /* the old pose, going down */
        }
        if (!dip.turned) {                       /* the foot of it: the new pose */
          dip.turned = t;
          if (cur && cur.live) cur.t0 = t;
        }
        var b = Math.min(1, (t - dip.turned) / DIP_UP);
        squash = Math.pow(1 - b, 3);
        if (b >= 1) { dip = null; squash = 0; }
      }
      if (!cur) return;
      /* Still waiting on its sheet: the last frame painted stays up, and
         the clock has not started -- see play. */
      if (!cur.live) { draw(); raf = requestAnimationFrame(tick); return; }
      var n = Math.floor((t - cur.t0) / (1000 / FPS));

      if (n >= cur.frames && !cur.loop) {
        paint(cur.frames - 1);                 /* rest on the last frame */
        var done = cur.onEnd;
        cur.onEnd = null;
        if (dip) raf = requestAnimationFrame(tick);
        if (done) done();
        return;
      }
      paint(cur.loop ? (cur.from + n) % cur.frames : Math.min(n, cur.frames - 1));
      if (!raf) raf = requestAnimationFrame(tick);
    }

    /* Start the clip, all its cells being ready: at once where it begins in
       the pose on show, out of a dip where it does not. */
    function goLive(c) {
      c.live = true;
      c.t0 = now();
      var joins = !face || face.pose === ENDS[c.clip][0] || calm();
      if (dip && !dip.turned) return;           /* already going down: it comes up in this one */
      if (joins) { paint(c.loop ? c.from : 0); return; }
      dip = { t0: c.t0, from: squash, turned: 0 };
    }

    /* Play one clip. Resolves when a one-shot reaches its last frame; a loop
       resolves as soon as it is running, because it has no end to wait for.
       vars: loop, hold (see below), from (the frame a loop is entered on). */
    function play(clip, vars) {
      var v = vars || {};
      var sheet = SHEETS[clip];
      if (!sheet) return Promise.resolve();

      /* Asked for the loop that is already playing: carry on with it. A
         restart would snap it back to its first frame -- a visible jump in
         the middle of a pose that was meant to be held. */
      if (v.loop && cur && cur.loop && cur.clip === clip) return Promise.resolve();

      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      /* A one-shot cut short by this call still has somebody awaiting it.
         Settle it now -- a promise abandoned mid-clip would hang whatever
         beat was waiting on the bird to finish speaking. */
      if (cur && cur.onEnd) { var abandoned = cur.onEnd; cur.onEnd = null; abandoned(); }

      var c = cur = {
        clip: clip,
        frames: sheet[0], cols: sheet[1], rows: sheet[2], seq: sheet[3] || null,
        loop: !!v.loop,
        from: v.loop ? ((v.from != null ? v.from : ENTRY[clip]) | 0) % sheet[0] : 0,
        live: false,
        t0: 0,
        onEnd: null
      };
      /* Decoded: up at once, in this same statement. Not yet: the frame
         already on screen is held -- not blanked -- until it is, and the
         clip then starts from its own first frame. */
      var s = sheets[clip];
      if (s && s.ready) goLive(c);
      else load(clip).then(function (ok) { if (ok && cur === c && !c.live) goLive(c); });

      if (v.loop) {
        raf = requestAnimationFrame(tick);
        return Promise.resolve();
      }
      return new Promise(function (resolve) {
        cur.onEnd = resolve;
        raf = requestAnimationFrame(tick);
      }).then(function () {
        /* A one-shot that nothing follows would freeze on its last frame,
           and a frozen character reads as a crash. Fall back to the idle. */
        if (v.hold !== true && cur === c) idle();
      });
    }

    /* Enter a state: its start clip once, then its loop held open.
       Asked for the state it is already in -- on its way in, or holding its
       loop -- it carries on: played again, the start clip would snap the
       bird back to the top of it in the middle of a line. */
    function enter(name) {
      var s = STATES[name];
      if (!s) return Promise.resolve();
      if (state === name && entering) return entering;
      state = name;
      var run = s.start ? play(s.start, { hold: true }) : Promise.resolve();
      var mine = entering = run.then(function () {
        if (entering !== mine) return;         /* something else took over */
        return play(s.loop, { loop: true });
      });
      return mine;
    }

    /* Leave the state we are in -- its stop clip once -- and settle back into
       the idle. Called with nothing held, this is just the idle.
       The idle follows only a stop clip that played OUT: one cut short by
       the next line has handed the bird on already, and an idle forced in
       behind it would cut that line's own entrance off. */
    function settle() {
      var s = STATES[state];
      state = null;
      entering = null;
      if (!s || !s.stop) return idle();
      var run = play(s.stop, { hold: true });
      var c = cur;
      return run.then(function () { if (cur === c) return idle(); });
    }

    /* Idempotent: the idle already playing is left to play on. */
    function idle() {
      state = 'idle';
      entering = null;
      return play('blinking', { loop: true });
    }

    function stop() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      dip = null; squash = 0;
      if (cur && cur.onEnd) { var abandoned = cur.onEnd; cur.onEnd = null; abandoned(); }
      cur = null;
      state = null;
      entering = null;
    }

    /* ---- placing the bird ----------------------------------------------
       One bird for the whole lesson, re-parented between slots. Flip measures
       where it was and where it now is and plays the difference, so welcome
       screen -> its mark on the field -> board header reads as one
       continuous character rather than three that appear and disappear. */
    function moveTo(slot, vars) {
      if (!slot || el.parentNode === slot) {
        if (slot && el.parentNode !== slot) slot.appendChild(el);
        return null;
      }
      if (!el.parentNode || !global.Motion) {
        slot.appendChild(el);
        return null;
      }
      return global.Motion.relayout(el, function () {
        slot.appendChild(el);
      }, vars || { vars: { duration: 0.55, ease: 'power2.inOut' } });
    }

    /* Put the bird somewhere with no move at all -- used when the board has
       just covered it and the jump must not be seen. */
    function placeIn(slot) {
      if (slot) slot.appendChild(el);
    }

    if (o.slot) placeIn(o.slot);
    if (o.idle !== false) idle();

    return {
      el: el,
      play: play,
      state: enter,
      settle: settle,
      idle: idle,
      stop: stop,
      moveTo: moveTo,
      placeIn: placeIn,
      mirror: mirror,
      unmirror: unmirror,
      current: function () { return state; }
    };
  }

  global.Mascot = {
    FPS: FPS,
    SHEETS: SHEETS,
    STATES: STATES,
    url: url,
    load: load,
    create: create
  };
})(window);
