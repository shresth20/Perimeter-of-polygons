/* ==========================================================================
 * s4-regular.js -- the perimeter of regular polygons
 * --------------------------------------------------------------------------
 * The equilateral triangle, tapped side by side into a + a + a = 3a; the
 * square and the pentagon walked the same way; the pattern in a table; and
 * 6a, 7a, 8a dragged onto a hexagon, a heptagon and an octagon.
 *   Pages 1-3 are laid out as the circle game's formula pane (pages.js: the
 * perch): the board split 50 / 50, the shape drawn in the middle and carried
 * to the centre of the left half, the bird up on the right saying every
 * line from its bubble, and the working building under its feet.
 * ========================================================================== */
(function (global) {
  'use strict';

  var Flow = global.Flow, Beats = global.Beats, Pages = global.Pages, S = global.Shapes, W = global.W, M = global.Motion;
  if (!Pages || !Pages.addSection) { console.error('s4-regular.js: load js/pages.js first.'); return; }
  var K = Pages.kit;
  function T(k, r) { return global.T ? global.T(k, r) : k; }
  var BEAT = K.BEAT, SHORT = K.SHORT, LOOK = K.LOOK;
  var NUDGE_AFTER = 2400;
  /* Pages 1-3: each shape is drawn big in the middle of the board, then glides
     left to ASIDE_X -- the middle of the board's left half; the right half
     is the bird's, and the working is set under it. */
  var MID_X = 500, ASIDE_X = 250;
  /* The three shapes drawn at section 3's size (s2-basics.js QS): each about
     225 figure units tall, its box centred on y = 210, so a shape and its
     working stand the same on every page of the two sections. */

  var dom = null, group = null, layerNodes = [];
  function build(kit) { dom = kit.dom(); group = document.getElementById('figRegular'); }
  function h(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function aLabels(n) { var a = []; for (var i = 0; i < n; i++) a.push('a'); return a; }
  /* the shape, drawn in the middle, carried aside to make room for the working */
  function aside(g) {
    return Flow.anim(Beats.moveGroup(g, { x: ASIDE_X - MID_X }, 0.9, 'power3.inOut'));
  }
  /* The working under the bird (W.stepsCard): the sum on one line with
     what it comes to -- "a + a + a = 3a", each side's "a" carried off its
     label on the shape and dropped in, a term at a time -- and under it a
     copy of "= 3a" with its "a" rewritten "× side": "= 3 × side", the two
     "=" one above the other. Laid out up front, unseen, so the card is its
     final size from the start and nothing in it moves as it fills. */
  function workCard(n, eq, rule, ask) {
    return K.perchSteps({ terms: aLabels(n), eq: T(eq), rule: T(rule),
      ask: ask ? { options: ask.options.map(function (k) { return T(k); }), placeholder: T('ddPlaceholder'), label: T('a11yDropdown') } : null });
  }
  /* Every "a" in: "= 3a" ends the line, then is written again under it. */
  function finishWork(w) {
    return w.equals()
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return w.rewrite(); });
  }
  /* Next pressed: the bird drops away with its bubble and the working, and
     the shape goes, all at once. */
  function clearPage(g) {
    dropAll();
    return Promise.all([K.perchDown(), Flow.anim(Beats.clearFigure([g]))]).then(function () {
      if (g.parentNode) g.parentNode.removeChild(g);
    });
  }
  /* A drop-down's list hangs over the page, outside the board: taken off
     with its page, and at once on a replay or a jump. */
  var dropdowns = [];
  function dropAll() {
    dropdowns.forEach(function (w) { w.ask.dd.destroy(); });
    dropdowns = [];
  }

  /* ---- page 1: the triangle, tapped --------------------------------------- */
  function pageTriangle() {
    var g = S.el('g'); group.appendChild(g);
    var shape = S.build(g, S.regular(3, MID_X, 248, 150), { inks: true, labels: aLabels(3), hits: true, cls: 'shape--big shape--letters' });
    var w = null;
    var stopHand = null, touched = false;
    /* the header stays shut: the bird speaks from beside the shape */
    return Flow.anim(K.collapseHeader(true))
      .then(function () { return Flow.anim(Beats.drawShape(shape, { time: 1.4 })); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return aside(g); })
      .then(function () {
        K.onPhrase('r1Start', 'Let each side', function () { return Flow.anim(Beats.labelsIn(shape.labels)); });
        return K.perchSay('r1Start');
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () {
        w = workCard(3, 'lblEq3a', 'lblEq3side');
        return Flow.anim(Beats.cardIn(w.el));
      })
      .then(function () { return K.perchSay('r1Walk'); })
      .then(function () {
        /* no side tapped yet: the hand shows where, as the bird says it */
        K.quiet(Flow.wait(NUDGE_AFTER).then(function () {
          if (touched || Flow.isFast()) return;
          stopHand = W.handNudge(shape.hits[0], { x: 0.5, y: 0.5 });
          K.quiet(K.perchSay('r1TapAsk'));
        }));
        return K.armTapSides(shape, {
          onTap: function (i) {
            touched = true;
            if (stopHand) { stopHand(); stopHand = null; }
            /* a tapped side changes colour: it turns the perimeter's yellow */
            shape.sides[i].classList.add('is-tapped');
            Beats.lightSide(shape, i, { label: true });
            w.term('a', shape.ink(i), shape.labels[i]);
          }
        });
      })
      .then(function () { if (stopHand) stopHand(); return finishWork(w); })
      .then(function () {
        var c = shape.centre(); K.burstAt(c.x + ASIDE_X - MID_X, c.y);
        return K.perchSay('r1Done', 'happy');
      })
      .then(function () { return K.handOver(); })
      .then(function () { return clearPage(g); });
  }

  /* ---- pages 2 and 3: the square and the pentagon, walked ------------------ */
  function pageWalked(o) {
    var g = S.el('g'); group.appendChild(g);
    var shape = S.build(g, o.pts, { inks: true, labels: aLabels(o.pts.length), cls: 'shape--big shape--letters' });
    var w = null;
    return Flow.anim(K.collapseHeader(true))
      .then(function () { return Flow.anim(Beats.drawShape(shape, { time: 1.2 })); })
      .then(function () { return Flow.anim(Beats.labelsIn(shape.labels)); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return aside(g); })
      /* the bird up on the right, the working under it */
      .then(function () { return K.perchUp(); })
      .then(function () {
        w = workCard(o.pts.length, o.eq, o.rule, o.ask);
        if (w.ask) dropdowns.push(w);
        return Flow.anim(Beats.cardIn(w.el));
      })
      .then(function () {
        return Flow.anim(Beats.walk(shape, 0.75 * shape.n, {
          onSide: function (k) { Beats.lightSide(shape, k, { label: true }); w.term('a', shape.ink(k), shape.labels[k]); }
        }));
      })
      /* the square's result is written; the pentagon's is asked for */
      .then(function () { return o.ask ? askResult(w, o.ask) : finishWork(w); })
      .then(function () { return K.perchSay(o.say); })
      .then(function () { return K.handOver(); })
      .then(function () { return clearPage(g); });
  }

  /* ---- the pentagon's result, asked in a drop-down --------------------------
     Every "a" in, "= [ ? ]" stands where "= 5a" would, and the bird asks
     what the sum is equal to. The drop-down holds the answers (5a, a + 5,
     a⁵). A wrong one shows in the pill, shakes red and is told why (the
     line for the answer chosen, the bubble red); once that line is over the
     question is back in the bubble and the pill empty again, the wrong
     answer spent in the list. The right one goes green, gives way to "= 5a"
     written plainly, "Correct!" is said, and "= 5 × side" is written under
     it. */
  function askResult(w, ask) {
    var dd = w.ask.dd;
    var stopHand = null, touched = false;
    function unhand() { touched = true; if (stopHand) { stopHand(); stopHand = null; } }
    return w.asking()
      .then(function () { return K.perchSay(ask.key); })
      .then(function () {
        K.quiet(Flow.wait(NUDGE_AFTER).then(function () {
          if (touched || Flow.isFast()) return;
          stopHand = W.handNudge(dd.btn, { x: 0.5, y: 0.62 });
        }));
        dd.btn.addEventListener('pointerdown', unhand);
        dd.btn.addEventListener('keydown', unhand);
        return askDrop(dd, ask.right, {
          onWrong: function (i) { return K.wrongThenAsk(ask.wrong[i] || 'bNotQuite', ask.key, 'confused', 'no'); }
        }).then(function (v) { unhand(); return v; }, function (err) { unhand(); throw err; });
      })
      .then(function () { return w.answered(); })
      .then(function () { return K.perchSay('fbCorrect', 'happy', 'yes'); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return w.rewrite(); })
      .then(function () { return Flow.wait(BEAT); });
  }
  /* Waits for the right answer to be chosen in the drop-down: resolves once
     it is (at once, answered, under Skip). A wrong one: o.onWrong(i), a
     promise, and the drop-down is shut until it is over. */
  function askDrop(dd, right, o) {
    var live = true, busy = false;
    dd.live(true);
    dd.onPick(function (i) {
      if (!live || busy) return;
      dd.show(i);
      if (i === right) {
        live = false;
        dd.live(false);
        Beats.choiceRight(dd.btn);
        dom.gate.dispatchEvent(new MouseEvent('click'));
        return;
      }
      busy = true;
      dd.live(false);
      dd.strike(i);
      var shook = Flow.anim(Beats.choiceWrong(dd.btn));
      K.quiet(Promise.all([shook, o.onWrong ? o.onWrong(i) : null]).then(function () {
        busy = false;
        if (!live) return;
        dd.btn.classList.remove('is-wrong');
        dd.show(null);
        dd.live(true);
      }));
    });
    return Flow.once(dom.gate, { auto: true }).then(
      function () {
        live = false;
        dd.live(false);
        dd.onPick(null);
        dd.show(right);
        dd.btn.classList.remove('is-wrong');
        dd.btn.classList.add('is-right');
      },
      function (err) { live = false; dd.onPick(null); throw err; });
  }

  /* ---- page 4: the pattern ------------------------------------------------- */
  /* Each shape filling its little picture (120 x 110), so it reads at the
     size of the words beside it, in an ink of its own -- the line in the
     ink, the inside a light shade of it -- and its "3 sides" in the same ink. */
  function miniShape(pts, k) {
    var svg = S.el('svg', { viewBox: '0 0 120 110' });
    S.build(svg, pts, { inks: [k], tint: k });
    return svg;
  }
  /* The rows are laid out up front (so nothing moves as they come) but
     hidden, and each comes in as the line gets to it: "3 sides give 3a, 4
     sides give 4a and 5 sides give 5a." -- the triangle's row as "3 sides" is
     heard, the square's at "4 sides", the pentagon's at "5 sides". */
  var ROW_AT = ['3 sides', '4 sides', '5 sides'];
  function pagePattern() {
    var table = h('div', 'ptable', dom.layer);
    layerNodes.push(table);
    var rows = [
      { pts: S.regular(3, 60, 66, 58), name: 'r4Row1Name', sides: 'r4Row1Sides', eq: 'r4Row1Eq' },
      { pts: S.rect(14, 9, 92, 92), name: 'r4Row2Name', sides: 'r4Row2Sides', eq: 'r4Row2Eq' },
      { pts: S.regular(5, 60, 59, 54), name: 'r4Row3Name', sides: 'r4Row3Sides', eq: 'r4Row3Eq' }
    ].map(function (r, k) {
      var card = h('div', 'card', table);
      card.appendChild(miniShape(r.pts, k));
      var n = h('span', 'ptable__name', card); n.textContent = T(r.name);
      var s = h('span', 'ptable__sides', card); s.textContent = T(r.sides);
      s.style.setProperty('--c', 'var(--side-' + k + ')');
      var e = h('span', 'ptable__eq', card); global.MathText.write(e, T(r.eq));
      return card;
    });
    M.set(rows, { opacity: 0 });
    var shown = rows.map(function () { return false; });
    function rowIn(k) {
      if (shown[k]) return null;
      shown[k] = true;
      return Flow.anim(Beats.cardIn(rows[k]));
    }
    return K.birdAway()
      .then(function () { return Flow.anim(K.collapseHeader(true)); })
      .then(function () {
        ROW_AT.forEach(function (at, k) { K.onPhrase('r4Say', at, function () { return rowIn(k); }); });
        return K.speakBySentence('r4Say');
      })
      /* should a row's words never be reached (the line cut short), it is in by now */
      .then(function () { return Promise.all(rows.map(function (r, k) { return rowIn(k); })); })
      .then(function () { return K.handOver(); });
  }

  /* ---- page 5: 6a, 7a, 8a --------------------------------------------------- */
  var POLYS = [
    { name: 'lblHexagon',  n: 6, opt: 'opt6a', wrong: 'r5WrongHex' },
    { name: 'lblHeptagon', n: 7, opt: 'opt7a', wrong: 'r5WrongHept' },
    { name: 'lblOctagon',  n: 8, opt: 'opt8a', wrong: 'r5WrongOct' }
  ];
  var SLOTS = [200, 500, 800];  /* the three places, left to right */
  /* The three polygons in a new order every time, never by their number of
     sides (neither 6, 7, 8 nor 8, 7, 6), so counting along the row gives no
     answer away: any order whose middle one is not the heptagon. */
  var ORDERS = [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1]];
  function mixedPolys() {
    return ORDERS[Math.floor(Math.random() * ORDERS.length)].map(function (p, slot) {
      var f = POLYS[p];
      return { name: f.name, n: f.n, cx: SLOTS[slot], opt: f.opt, wrong: f.wrong };
    });
  }
  function pageDrag() {
    var DRAG = mixedPolys();
    var shapes = [], boxes = [];
    return K.wipeBoard()
      .then(function () {
        group.removeAttribute('hidden');
        return DRAG.reduce(function (chain, f) {
          return chain.then(function () {
            /* each name written over its polygon */
            var s = S.build(group, S.regular(f.n, f.cx, 184, 82), { inks: true, inkFrom: shapes.length, labels: aLabels(f.n),
              name: f.name, nameAbove: true, nameGap: 50, cls: 'shape--trio' });
            shapes.push(s);
            return Flow.anim(Beats.drawShape(s, { time: 0.7 })).then(function () {
              return Flow.anim(Beats.labelsIn(s.labels.concat([s.name]), 0.06));
            });
          });
        }, Promise.resolve());
      })
      .then(function () {
        boxes = DRAG.map(function (f) { return K.buildBox(group, { name: f.opt, x: f.cx - 80, y: 320, w: 160 }); });
        return boxes.reduce(function (chain, b) { return chain.then(function () { return Flow.anim(Beats.boxIn(b)); }); }, Promise.resolve());
      })
      .then(function () {
        var chips = K.buildChips(dom.tray, K.shuffle(DRAG.map(function (f) { return f.opt; })));
        K.chips(chips);
        return Flow.anim(Beats.trayIn(dom.tray, chips));
      })
      /* what they are ("All these polygons are regular. Each side is a."),
         then what to do -- which is left standing in the header */
      .then(function () { return K.speakBySentence('r5Say'); })
      .then(function () { return K.say('r5Ask'); })
      .then(function () {
        var guide = null, touched = false;
        K.quiet(Flow.wait(NUDGE_AFTER).then(function () { if (!touched) guide = K.dragGuide(boxes[0].rect); }));
        return K.armQuiz(boxes, K.chips(), {
          group: group,
          onTouch: function () { touched = true; if (guide) guide(); },
          onWrong: function (box, chip) {
            var f = DRAG.filter(function (d) { return d.opt === box.name; })[0];
            var m = DRAG.filter(function (d) { return d.opt === chip.dataset.name; })[0];
            /* told why; then the question is back in the header */
            K.quiet(K.wrongThenAsk(f.wrong + 'Not' + m.n, 'r5Ask'));
          },
          onRight: function (box, chip, placed) {
            K.burstAt(box.centre.x, box.centre.y);
            var s = shapes[DRAG.map(function (d) { return d.opt; }).indexOf(box.name)];
            if (s) K.quiet(Flow.anim(Beats.partPulse(s.sides, 1)));
            if (placed < boxes.length) K.quiet(K.speak(K.keyed('fbCorrect'), 'happy'));
          }
        }).then(function () { if (guide) guide(); });
      })
      .then(function () { return Flow.anim(Beats.trayOut(dom.tray, K.chips())); })
      /* "Well done!", then the rule written in the header ("Perimeter =
         number of sides × length of one side"): as "number of sides" is
         heard every polygon's sides breathe, and as "length of one side" is
         heard every "a" pops */
      .then(function () {
        K.celebrate();
        return Flow.wait(Beats.ringing()).then(function () { return K.say('r5Done2', 'happy'); });
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () {
        var sides = shapes.reduce(function (a, s) { return a.concat(s.sides); }, []);
        var letters = shapes.reduce(function (a, s) { return a.concat(s.labels); }, []);
        K.onPhrase('r5Rule', RULE_SIDES, function () { return Flow.anim(Beats.partPulse(sides, 1)); });
        K.onPhrase('r5Rule', RULE_LENGTH, function () { return Flow.anim(popLetters(letters)); });
        return K.say('r5Rule');
      })
      .then(function () { return K.handOver(); });
  }

  /* the words of the rule (r5Rule) its two parts are shown at */
  var RULE_SIDES = 'number of sides', RULE_LENGTH = 'length of one side';
  /* Letters on the polygons popped together: up and back about their own
     middles. Transform only. */
  function popLetters(els) {
    var list = [].concat(els).filter(Boolean);
    var tl = M.timeline({ willChange: list, willChangeValue: 'transform',
                          revert: function () { M.set(list, { clearProps: 'transform' }); } });
    tl.to(list, { scale: 1.35, transformOrigin: 'center center', duration: M.dur(0.22), ease: 'power2.out', stagger: M.gap(0.02) })
      .to(list, { scale: 1, transformOrigin: 'center center', duration: M.dur(0.36), ease: M.POP, stagger: M.gap(0.02) });
    return tl;
  }

  function sceneRegular() {
    return K.wipeBoard()
      .then(function () { group.removeAttribute('hidden'); })
      .then(pageTriangle)
      .then(function () { return pageWalked({ pts: S.rect(MID_X - 114, 96, 228, 228), eq: 'r2Eq', rule: 'r2Rule', say: 'r2Say' }); })
      .then(function () {
        return pageWalked({ pts: S.regular(5, MID_X, 222, 126), eq: 'r3Eq', rule: 'r3Rule', say: 'r3Say',
          /* the result asked for, in a drop-down: 5a, a + 5, a⁵ */
          ask: { key: 'r3Ask', options: ['optP5a', 'optPPlus5', 'optPPow5'], right: 0,
                 wrong: { 1: 'r3WrongPlus', 2: 'r3WrongPow' } } });
      })
      .then(pagePattern)
      .then(pageDrag);
  }

  function parts() { return [group]; }
  function wipe() {
    var nodes = layerNodes.slice();
    return nodes.length ? [Flow.anim(Beats.cardOut(nodes))] : [];
  }
  function reset() {
    dropAll();
    group.setAttribute('hidden', '');
    group.textContent = '';
    layerNodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    layerNodes = [];
  }
  function stage() {}

  Pages.addSection({
    name: 'Regular polygons',
    scenes: [{ name: 'Regular perimeters', play: sceneRegular }],
    build: build, parts: parts, wipe: wipe, reset: reset, stage: stage
  });
})(window);
