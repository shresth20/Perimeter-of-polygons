/* ==========================================================================
 * s3-polygons.js -- other polygons: their names, and regular or irregular
 * --------------------------------------------------------------------------
 * Two scenes. "Name the polygons": four regular polygons in a row, a box
 * under each, four names to drag; as the bird says what a regular polygon
 * is, every side is marked equal and every corner gets a small angle mark.
 * "Regular or irregular": six polygons, one
 * at a time, each on an ice card swiped left (Regular) or right
 * (Irregular), the panels keeping every card sorted into them, and the next
 * card in by itself; then the two kinds side by side. A card's equal sides
 * are marked only as a hint, after a wrong sort, and the marks go once it is
 * sorted. The four polygons to name each wear one colour of the figure
 * palette -- the line in it at full strength, the inside a light shade of
 * it. The polygons to sort are drawn alike, in dark blue, so no colour gives
 * the answer away; the summary after them shows a regular polygon in one
 * colour and an irregular one in many.
 * ========================================================================== */
(function (global) {
  'use strict';

  var Flow = global.Flow, Beats = global.Beats, Pages = global.Pages, S = global.Shapes, W = global.W, M = global.Motion;
  if (!Pages || !Pages.addSection) { console.error('s3-polygons.js: load js/pages.js first.'); return; }
  var K = Pages.kit;
  function T(k, r) { return global.T ? global.T(k, r) : k; }
  var BEAT = K.BEAT, SHORT = K.SHORT, LOOK = K.LOOK;
  var NUDGE_AFTER = 2400;

  var SIDES = { lblPentagon: 5, lblHexagon: 6, lblHeptagon: 7, lblOctagon: 8 };
  /* the four figures, left to right: not in the order of their sides */
  var FIGS = [
    { name: 'lblHexagon', n: 6, cx: 140 }, { name: 'lblOctagon', n: 8, cx: 380 },
    { name: 'lblPentagon', n: 5, cx: 620 }, { name: 'lblHeptagon', n: 7, cx: 860 }
  ];
  var FIG_Y = 158, FIG_R = 76, BOX_Y = 282, BOX_W = 196;

  function at(cx, cy, pts) { return pts.map(function (p) { return { x: cx + p[0], y: cy + p[1] }; }); }
  /* plainly uneven: one long side over the top, two short ones, the rest
     in between -- the difference is seen at a glance */
  var IRR_HEX  = [[-80, -78], [72, -86], [96, -36], [58, 84], [-22, 66], [-96, 8]];
  var IRR_HEPT = [[0, -88], [55, -62], [88, 0], [60, 55], [10, 85], [-60, 65], [-80, -20]];
  var IRR_PENT = [[-10, -90], [80, -30], [55, 70], [-40, 85], [-85, 0]];
  var SC = { x: 500, y: 196 };
  /* a right sort is answered "Correct!" alone; a wrong one is told why */
  var ITEMS = [
    { pts: S.regular(5, SC.x, SC.y, 86), answer: 'zoneRegular',   wrong: 'o3Wrong1' },
    { pts: at(SC.x, SC.y, IRR_HEX),      answer: 'zoneIrregular', wrong: 'o3Wrong2' },
    { pts: S.regular(8, SC.x, SC.y, 86), answer: 'zoneRegular',   wrong: 'o3Wrong3' },
    { pts: at(SC.x, SC.y, IRR_HEPT),     answer: 'zoneIrregular', wrong: 'o3Wrong4' },
    { pts: at(SC.x, SC.y, IRR_PENT),     answer: 'zoneIrregular', wrong: 'o3Wrong5' },
    { pts: S.regular(7, SC.x, SC.y, 86), answer: 'zoneRegular',   wrong: 'o3Wrong6' }
  ];
  /* the polygons to sort: one dark blue line; their equal-side marks are
     built, hidden, for the hint after a wrong sort */
  function lookAlike() { return { cls: 'shape--black', ticks: true }; }
  /* a polygon in one ink: its line in the ink, its inside a light shade of
     it, its equal sides marked */
  function oneInk(k) { return { inks: [k], tint: k, ticks: true }; }
  /* ...and its corners marked equal too: the four polygons to name */
  function oneInkAngles(k) { var o = oneInk(k); o.angles = true; return o; }
  /* the two sides, and how many cards each will end up holding: the same
     big, flat panels as the warm-up's (no slab under them), close to the
     figure's edges -- see s1-warmup.js */
  var ZONES = [{ name: 'zoneRegular', side: 'left' }, { name: 'zoneIrregular', side: 'right' }].map(function (z) {
    z.cap = ITEMS.filter(function (it) { return it.answer === z.name; }).length;
    z.w = 276; z.h = 342; z.y = 42; z.m = 30; z.depth = false;
    return z;
  });

  var dom = null, gNames = null, gSort = null, layerNodes = [], zones = [];

  function build(kit) {
    dom = kit.dom();
    gNames = document.getElementById('figNames');
    gSort = document.getElementById('figSort');
  }
  function h(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function centreOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /* ---- a figure's sides counted, on a wrong name ---------------------------
     "Look again! This figure has 5 sides, not 6.": as "has" is heard, the
     figure's sides are counted on it -- each side swells in turn and a
     numbered disc pops beside it, 1, 2, 3 ... -- so the learner sees the 5
     the line says. The discs are held a moment, then go and the sides
     settle. A second wrong name on the same figure starts the count afresh. */
  var COUNT_OFF = 30, COUNT_R = 15, COUNT_EACH = 0.3, COUNT_HOLD = 1.3;
  function countSides(shape) {
    if (shape.uncount) shape.uncount();
    var host = S.el('g', { 'class': 'side-count', 'aria-hidden': 'true' });
    shape.g.appendChild(host);
    var badges = shape.pts.map(function (p, i) {
      var m = shape.mid(i), n = S.outward(shape.pts, i);
      var x = S.round2(m.x + n.x * COUNT_OFF), y = S.round2(m.y + n.y * COUNT_OFF);
      var b = S.el('g', { 'class': 'side-count__badge' });
      b.appendChild(S.el('circle', { cx: x, cy: y, r: COUNT_R }));
      var t = S.el('text', { 'class': 'figure-label side-count__num', x: x, y: y + 1,
                             'text-anchor': 'middle', 'dominant-baseline': 'middle' });
      t.textContent = String(i + 1);
      b.appendChild(t);
      host.appendChild(b);
      M.set(b, { opacity: 0, scale: 0.4, svgOrigin: x + ' ' + y });
      return b;
    });
    function clear() {
      if (shape.uncount === clear) shape.uncount = null;
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    shape.uncount = clear;
    var tl = M.timeline({ willChange: badges, willChangeValue: 'transform, opacity', revert: clear });
    badges.forEach(function (b, i) {
      var at = M.gap(i * COUNT_EACH);
      tl.to(b, { opacity: 1, scale: 1, duration: M.dur(0.3), ease: 'back.out(2)' }, at);
      tl.add(Beats.lightSide(shape, i), at);
      tl.call(Beats.pop, null, at);
    });
    var end = M.gap((badges.length - 1) * COUNT_EACH + 0.3 + COUNT_HOLD);
    tl.to(badges, { opacity: 0, duration: M.dur(0.3), ease: 'power2.in' }, end);
    tl.add(Beats.unlightAll(shape), end);
    return tl;
  }

  /* ---- Scene 1: name the polygons ---------------------------------------- */
  function sceneNames() {
    var shapes = [], boxes = [];
    return K.interlude(['o0Intro'])
      /* the four figures, drawn one after another */
      .then(function () {
        gNames.removeAttribute('hidden');
        return FIGS.reduce(function (chain, f, i) {
          return chain.then(function () {
            var s = S.build(gNames, S.regular(f.n, f.cx, FIG_Y, FIG_R), oneInkAngles(i));
            shapes.push(s);
            return Flow.anim(Beats.drawShape(s, { time: 0.7 }));
          });
        }, Promise.resolve());
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () {
        boxes = FIGS.map(function (f) { return K.buildBox(gNames, { name: f.name, x: f.cx - BOX_W / 2, y: BOX_Y, w: BOX_W }); });
        return boxes.reduce(function (chain, b) {
          return chain.then(function () { return Flow.anim(Beats.boxIn(b)); });
        }, Promise.resolve());
      })
      .then(function () {
        var chips = K.buildChips(dom.tray, K.shuffle(FIGS.map(function (f) { return f.name; })));
        K.chips(chips);
        return Flow.anim(Beats.trayIn(dom.tray, chips));
      })
      .then(function () { return K.say('o1Ask'); })
      .then(function () {
        var guide = null, touched = false;
        K.quiet(Flow.wait(NUDGE_AFTER).then(function () { if (!touched) guide = K.dragGuide(boxes[0].rect); }));
        return K.armQuiz(boxes, K.chips(), {
          group: gNames,
          onTouch: function () { touched = true; if (guide) guide(); },
          onWrong: function (box, chip) {
            var key = 'o1Wrong' + SIDES[box.name] + 'Not' + SIDES[chip.dataset.name];
            /* as the line says how many sides the figure has, they are
               counted on the figure itself */
            var fig = shapes[boxes.indexOf(box)];
            if (fig) K.onPhrase(key, 'has', function () { return Flow.anim(countSides(fig)); });
            /* told why; then the question is back in the header */
            K.quiet(K.wrongThenAsk(key, 'o1Ask'));
          },
          onRight: function (box, chip, placed) {
            K.burstAt(box.centre.x, box.centre.y);
            if (placed < boxes.length) K.quiet(K.speak(K.keyed('fbCorrect'), 'happy'));
          }
        }).then(function () { if (guide) guide(); });
      })
      .then(function () { return Flow.anim(Beats.trayOut(dom.tray, K.chips())); })
      .then(function () {
        K.celebrate();
        return Flow.wait(Beats.ringing()).then(function () { return K.speakBySentence('o1Done', 'happy'); });
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return K.handOver(); })
      /* the sides of these polygons */
      .then(function () { return K.say('o2Look'); })
      .then(function () { return Flow.wait(BEAT); })
      /* as "all sides" is said, every side of every polygon is marked equal;
         as "all angles" is said, every corner gets its small angle mark */
      .then(function () {
        var all = shapes.reduce(function (a, s) { return a.concat(s.sides); }, []);
        var ticks = shapes.reduce(function (a, s) { return a.concat(s.ticks); }, []);
        var angles = shapes.reduce(function (a, s) { return a.concat(s.angles); }, []);
        K.onPhrase('o2Regular', 'all sides', function () { return Flow.anim(Beats.ticksIn(ticks, 0.03)); });
        K.onPhrase('o2Regular', 'all angles', function () { return Flow.anim(Beats.ticksIn(angles, 0.03)); });
        return K.speakBySentence('o2Regular', null).then(function () { return all; });
      })
      .then(function (all) {
        return Flow.anim(Beats.partPulse(all, 2));
      })
      .then(function () { return K.handOver(); });
  }

  /* ---- Scene 2: regular or irregular -------------------------------------- */
  function playItem(it, i) {
    var card = K.buildCard(gSort, SC.x, SC.y);
    var shape = S.build(card.g, it.pts, lookAlike());
    var last = i === ITEMS.length - 1, answered = false, stopHand = null, hinted = false;
    /* every polygon after the first: the question is back in the header as
       the card comes in -- written and said again, its recording under it --
       so the last card's "Correct!" is not left standing over the new one */
    if (i > 0) K.quiet(K.speak(K.keyed('o3Ask')));
    /* a wrong sort: the equal sides are marked, once, as the hint (an
       irregular polygon has none to mark -- its line says why instead) */
    function hint() {
      if (hinted || answered) return;
      hinted = true;
      K.quiet(Flow.anim(Beats.ticksIn(shape.ticks, 0.05)));
    }
    function unmark() { if (hinted) K.quiet(Flow.anim(Beats.ticksOut(shape.ticks))); }
    return Flow.anim(Beats.swipeIn(card))
      .then(function () { return Flow.anim(Beats.drawShape(shape, { time: 0.9 })); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return i === 0 ? K.say('o3Ask') : null; })
      .then(function () {
        /* the hint sways the card both ways: it never points at the answer */
        var left = zones.filter(function (z) { return z.side === 'left'; })[0];
        var right = zones.filter(function (z) { return z.side === 'right'; })[0];
        K.quiet(Flow.wait(NUDGE_AFTER).then(function () {
          if (answered) return;
          stopHand = W.handSway(function () { return centreOf(card.face); },
                                function () { return centreOf(left.body); },
                                function () { return centreOf(right.body); }, 60);
        }));
        return K.armSwipe(card, zones, it.answer, {
          onTouch: function () { if (stopHand) { stopHand(); stopHand = null; } },
          onWrong: function () { hint(); K.quiet(K.wrongThenAsk(it.wrong, 'o3Ask')); },
          /* sorted: any marks go as it flies into its panel */
          onRight: unmark
        });
      })
      .then(function () {
        answered = true;
        if (stopHand) { stopHand(); stopHand = null; }
        unmark();
        return Flow.wait(Beats.ringing());
      })
      .then(function () { return K.speakBySentence('fbCorrect', 'happy'); })
      .then(function () {
        if (!last) return null;
        K.celebrate();
        return Flow.wait(Beats.ringing()).then(function () { return K.say('o3Done', 'happy'); });
      })
      .then(function () { return Flow.wait(SHORT); })
      /* no Next between polygons: the page turns itself and the next card
         comes in; Next waits for the last one */
      .then(function () { return last ? K.handOver() : K.autoTurn(BEAT); });
  }

  function miniShape(pts, w, hh, opts) {
    var svg = S.el('svg', { viewBox: '0 0 ' + w + ' ' + hh });
    S.build(svg, pts, opts);
    return svg;
  }
  /* The two kinds side by side, each named over its polygon: the regular
     one in one colour (every side the same length), the irregular one a
     colour to each side (no two the same). */
  var IRR_INKS = [0, 1, 2, 3, 4, 5];
  function summary() {
    var grid = h('div', 'grid grid--2 grid--kinds grid--named', dom.layer);
    layerNodes.push(grid);
    var cards = [
      { svg: miniShape(S.regular(6, 125, 85, 70), 250, 170, oneInk(0)), title: 'o4RegTitle', lines: ['o4RegA', 'o4RegB'] },
      { svg: miniShape(at(125, 88, IRR_HEX.map(function (p) { return [p[0] * 0.85, p[1] * 0.85]; })), 250, 170,
          { inks: IRR_INKS, tint: 3 }), title: 'o4IrrTitle', lines: ['o4IrrA'] }
    ].map(function (c) {
      var card = h('div', 'card', grid);
      var t = h('p', 'card__title', card); t.textContent = T(c.title);
      card.appendChild(c.svg);
      var text = h('div', 'card__text', card);
      c.lines.forEach(function (k) { var r = h('div', 'card__row is-note', text); r.textContent = T(k); });
      return card;
    });
    return K.birdAway()
      .then(function () { return Flow.anim(K.collapseHeader(true)); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return Flow.anim(Beats.cardsIn(cards, 0.22)); })
      .then(function () { return Flow.wait(LOOK); })
      /* as "two kinds" is said, both polygons' sides breathe */
      .then(function () {
        var sides = Array.prototype.slice.call(grid.querySelectorAll('.shape__side'));
        K.onPhrase('o4Great', 'two kinds', function () { return Flow.anim(Beats.partPulse(sides, 2)); });
        return K.speakBySentence('o4Great', 'happy');
      })
      .then(function () { return Flow.wait(BEAT); })
      .then(function () { return K.say('o4Next'); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return K.handOver(); });
  }
  function sceneSort() {
    return K.wipeBoard()
      .then(function () { gSort.removeAttribute('hidden'); })
      .then(function () {
        zones = ZONES.map(function (z) { return K.buildZone(gSort, z); });
        return Flow.anim(Beats.zonesIn(zones));
      })
      .then(function () {
        return ITEMS.reduce(function (chain, it, i) { return chain.then(function () { return playItem(it, i); }); }, Promise.resolve());
      })
      .then(function () { return Flow.anim(Beats.zonesOut(zones)); })
      .then(summary);
  }

  function parts() { return [gNames, gSort]; }
  function wipe() {
    var nodes = layerNodes.slice();
    return nodes.length ? [Flow.anim(Beats.cardOut(nodes))] : [];
  }
  function reset() {
    [gNames, gSort].forEach(function (g) { g.setAttribute('hidden', ''); g.textContent = ''; });
    layerNodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    layerNodes = [];
    zones = [];
  }
  function stage() { /* both scenes wipe the board first */ }

  Pages.addSection({
    name: 'Polygons',
    scenes: [
      { name: 'Name the polygons', play: sceneNames },
      { name: 'Regular or irregular', play: sceneSort }
    ],
    build: build, parts: parts, wipe: wipe, reset: reset, stage: stage
  });
})(window);
