/* ==========================================================================
 * s6-check.js -- check your understanding: four questions after the end
 * --------------------------------------------------------------------------
 * Played after "The end" (pages.js: afterEnd), whose last line leads in to
 * it ("Now, let's check what you have learnt."): four perimeter questions,
 * two on polygons whose sides are all equal and two on polygons whose sides
 * are not -- for each kind, one convex and one concave:
 *   1. a regular hexagon, 5 cm a side            (equal sides, convex)
 *   2. a star, all 10 sides 4 cm                  (equal sides, concave)
 *   3. an irregular pentagon, 6, 4, 5, 3 and 7 cm (unequal sides, convex)
 *   4. an L-shape, 3, 3, 4, 3, 7 and 6 cm          (unequal sides, concave)
 * A star's sides are all equal but its angles are not, so it is NOT called
 * regular (the lesson's own definition, o2Regular): its question says its
 * sides are equal, and that is all the multiplying needs.
 *   Each is asked as every question with answers to tap is (s2-basics.js):
 * the shape drawn in the middle and carried to the left, its lengths on;
 * the bird up on the right asks in its bubble, three answers under it
 * ("Tap the correct answer." heard only); a wrong answer shakes, is told
 * why (the line for the answer tapped, the bubble red), the answers are
 * shuffled out of sight and, once that line is over, the question is back
 * in the bubble; after three wrong tries the answer is shown. A right (or
 * shown) answer: its line in the bubble while the answers make way for the
 * working -- for equal sides "6 × 5 cm" over "= 30 cm" while a light runs
 * round the boundary, for unequal ones each side's length carried off the
 * shape into the sum, as in section 3. After the fourth, the lesson ends:
 * confetti and Play again (pages.js finale).
 * ========================================================================== */
(function (global) {
  'use strict';

  var Flow = global.Flow, Beats = global.Beats, Pages = global.Pages, S = global.Shapes, M = global.Motion;
  if (!Pages || !Pages.addSection) { console.error('s6-check.js: load js/pages.js first.'); return; }
  var K = Pages.kit;
  function T(k, r) { return global.T ? global.T(k, r) : k; }
  var BEAT = K.BEAT, SHORT = K.SHORT, LOOK = K.LOOK;

  function cm(n) { return T('lblCm', { n: n }); }
  function times(n, v) { var a = []; for (var i = 0; i < n; i++) a.push(v); return a; }

  /* Every shape is laid out with its box centred on MID, then carried left
     to ASIDE_X (the right half is the bird's) -- as in s2-basics.js. */
  var MID_X = 500, MID_Y = 212, ASIDE_X = 270;
  var WALK_PER_SIDE = 0.8;   /* s: the light's pace round the boundary */

  /* Points (any units) fitted into a w x h box centred on (cx, cy), their
     shape kept. */
  function fit(pts, cx, cy, w, h) {
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var k = Math.min(w / (x1 - x0 || 1), h / (y1 - y0 || 1));
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return pts.map(function (p) { return { x: S.round2(cx + (p.x - mx) * k), y: S.round2(cy + (p.y - my) * k) }; });
  }
  /* A convex polygon with exactly these side lengths, in order, drawn true
     to scale: its corners on one circle (every side a chord of it), the
     circle's radius found by halving until the chords go once round. The
     last side is laid along the bottom. Clockwise on the screen. */
  function cyclic(sides) {
    var lo = Math.max.apply(null, sides) / 2, hi = lo * 50;
    function turn(R) { return sides.reduce(function (s, L) { return s + 2 * Math.asin(Math.min(1, L / (2 * R))); }, 0); }
    for (var k = 0; k < 60; k++) { var mid = (lo + hi) / 2; if (turn(mid) > 2 * Math.PI) lo = mid; else hi = mid; }
    var R = (lo + hi) / 2;
    var th = sides.map(function (L) { return 2 * Math.asin(Math.min(1, L / (2 * R))); });
    var before = th.slice(0, -1).reduce(function (s, t) { return s + t; }, 0);
    var a = Math.PI / 2 - th[th.length - 1] / 2 - before;
    var pts = [];
    th.forEach(function (t) { pts.push({ x: R * Math.cos(a), y: R * Math.sin(a) }); a += t; });
    return pts;
  }
  /* A five-pointed star: its ten sides all one length, its angles not. */
  function star(R, r) {
    var pts = [];
    for (var k = 0; k < 10; k++) {
      var a = (-90 + k * 36) * Math.PI / 180, d = k % 2 ? r : R;
      pts.push({ x: d * Math.cos(a), y: d * Math.sin(a) });
    }
    return pts;
  }

  /* The four questions. `opts` the answers (cm), `right` the right one's
     place; `wrong` each slip worth answering, with its own line and the
     words at which the shape's sides breathe. `told` is said on a right
     answer, `reveal` when the answer is shown; the light walks the sides as
     either gets to `toldAt` / `revealAt`. Equal sides: `mult` is the
     working ("6 × 5 cm") and `each` the length of every side, read when
     drawn (the words load after this file); unequal: `sum`, each side's
     length in order. */
  var IRR_PENT = [6, 4, 5, 3, 7];
  var L_SHAPE = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 6 }, { x: 0, y: 6 }];
  /* what each side says: its length; with `only`, ten equal sides would
     crowd, so just that one side says it and the ticks tell the rest */
  function sideLabels(q) {
    if (!q.each) return q.sum.map(cm);
    return times(q.pts.length, cm(q.each)).map(function (t, i) {
      return q.only == null || q.only === i ? t : '';
    });
  }
  var QS = [
    { pts: S.regular(6, MID_X, MID_Y, 112), each: 5, total: 30,
      ask: 'c1Ask', opts: [30, 11, 25], right: 0, mult: 'c1Work',
      wrong: { 11: { key: 'c1Wrong11', at: 'Each of' }, 25: { key: 'c1Wrong25', at: 'Count the sides' } },
      told: 'c1Right', toldAt: '6 sides', reveal: 'c1Reveal', revealAt: '6 sides' },
    { pts: fit(star(10, 5), MID_X, MID_Y, 300, 270), each: 4, only: 1, total: 40, ticks: true,
      ask: 'c2Ask', opts: [20, 40, 14], right: 1, mult: 'c2Work',
      wrong: { 20: { key: 'c2Wrong20', at: 'Count every side' }, 14: { key: 'c2Wrong14', at: 'There are 10' } },
      told: 'c2Right', toldAt: '10 sides', reveal: 'c2Reveal', revealAt: '10 sides' },
    { pts: fit(cyclic(IRR_PENT), MID_X, MID_Y, 290, 236), sum: IRR_PENT, total: 25,
      ask: 'c3Ask', opts: [25, 30, 18], right: 0,
      wrong: { 30: { key: 'c3Wrong30', at: 'Add all' }, 18: { key: 'c3Wrong18', at: 'Add all' } },
      told: 'c3Right', toldAt: '6 + 4', reveal: 'c3Reveal', revealAt: 'Add all' },
    { pts: fit(L_SHAPE, MID_X, MID_Y, 266, 228), sum: [3, 3, 4, 3, 7, 6], total: 26,
      ask: 'c4Ask', opts: [42, 23, 26], right: 2,
      wrong: { 42: { key: 'c4Wrong42', at: 'Add all' }, 23: { key: 'c4Wrong23', at: 'This shape has' } },
      told: 'c4Right', toldAt: '3 + 3', reveal: 'c4Reveal', revealAt: 'Add all' }
  ];
  /* a wrong answer with no line of its own: the general one */
  var NOT_QUITE = { key: 'bNotQuite', at: 'all the sides' };

  var dom = null, group = null;
  function build(kit) { dom = kit.dom(); group = document.getElementById('figCheck'); }

  /* The light's time round the shape for a right answer: over the adding
     its recording says, so each length joins the sum as it is heard (as in
     s2-basics.js); its own pace when the line has no word timings. */
  function walkSecs(key, said, pace) {
    var I = global.I18n;
    if (!said || !I || !I.cues || !I.cues(key)) return pace;
    var left = (K.voiceAt(key, '=') - (performance.now() - said)) / 1000;
    return Math.max(pace * 0.5, Math.min(pace, left));
  }
  /* The line for the wrong answer tapped (a pill's label, "11 cm"). */
  function wrongFor(q, label) {
    for (var k = 0; k < q.opts.length; k++) {
      if (cm(q.opts[k]) === label && q.wrong[q.opts[k]]) return q.wrong[q.opts[k]];
    }
    return NOT_QUITE;
  }

  /* The working, for a right (or shown) answer. Equal sides: "Perimeter:"
     over "6 × 5 cm" over "= 30 cm", the first row in as the light sets
     off, the result once it is round. Unequal: "Perimeter:" over the sum,
     each side's length carried off its label as the light passes it. */
  function work(q, shape, key, said) {
    var walked;
    if (q.mult) {
      var card = K.perchSum(T('lblPerimeterIs'));
      if (card.terms.parentNode) card.terms.parentNode.removeChild(card.terms);
      var rule = card.row(T(q.mult));
      var result = card.row('= ' + cm(q.total), 'is-result');
      return {
        card: card,
        walk: function () {
          var pace = WALK_PER_SIDE * 0.5 * shape.n, secs = walkSecs(key, said, pace);
          return Promise.all([
            rule.show(),
            Flow.anim(Beats.walk(shape, secs, {
              ease: secs !== pace ? 'none' : undefined,
              onSide: function (k) { Beats.lightSide(shape, k); shape.sides[k].classList.add('is-tapped'); }
            }))
          ]).then(function () { return result.show(); });
        }
      };
    }
    var many = q.sum.length > 5;
    var sum = K.perchSum(T('lblPerimeterIs'), { terms: q.sum, total: many ? null : '= ' + cm(q.total) });
    return {
      card: sum,
      walk: function () {
        var pace = WALK_PER_SIDE * q.sum.length, secs = walkSecs(key, said, pace);
        walked = Flow.anim(Beats.walk(shape, secs, {
          ease: secs !== pace ? 'none' : undefined,
          onEnter: function (k) {
            Beats.lightSide(shape, k, { label: true });
            sum.term(String(q.sum[k]), shape.ink(k), shape.labels[k]);
          },
          onSide: function (k) { shape.sides[k].classList.add('is-tapped'); }
        }));
        return walked.then(function () {
          return many ? sum.result('= ' + cm(q.total)) : sum.total('= ' + cm(q.total));
        });
      }
    };
  }

  /* One question: the shape in the middle, carried aside; the bird's ask;
     the answer; the working. */
  function question(q, i) {
    var g = S.el('g');
    group.appendChild(g);
    var shape = S.build(g, q.pts, { inks: true, labels: sideLabels(q), ticks: !!q.ticks, cls: 'shape--big' });
    var dx = ASIDE_X - MID_X;
    var c = shape.centre();
    var answered = false;
    return Flow.anim(K.collapseHeader(true))
      .then(function () { return Flow.anim(Beats.drawShape(shape, { time: i === 0 ? 1.6 : 1.4 })); })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return Flow.anim(Beats.labelsIn(shape.labels, 0.08)); })
      .then(function () { return q.ticks ? Flow.anim(Beats.ticksIn(shape.ticks, 0.04)) : null; })
      .then(function () { return Flow.wait(BEAT); })
      .then(function () { return Flow.anim(Beats.moveGroup(g, { x: dx }, 0.9, 'power3.inOut')); })
      .then(function () { return K.perchSay(q.ask); })
      .then(function () { return K.perchChoices(q.opts.map(cm)); })
      .then(function (btns) {
        K.perchVoice('bTap');
        return K.perchAsk(btns, q.right, {
          onWrong: function (n, picked) {
            var w = wrongFor(q, picked);
            K.onPhrase(w.key, w.at, function () {
              if (!answered) return Flow.anim(Beats.partPulse(shape.sides, 1));
            });
            /* told why (the bubble red); then the question is back in it */
            return K.wrongThenAsk(w.key, q.ask, 'confused', 'no');
          }
        });
      })
      .then(function (res) {
        answered = true;
        var key = res.revealed ? q.reveal : q.told;
        var adding = K.onPhrase(key, res.revealed ? q.revealAt : q.toldAt, function () {});
        var said = res.revealed ? 0 : performance.now();
        var told = res.revealed ? K.perchSay(q.reveal) : K.perchSay(q.told, 'happy', 'yes');
        var w = null;
        var done = Flow.wait(res.revealed ? LOOK : BEAT)
          .then(function () { return K.perchClear(); })
          .then(function () {
            w = work(q, shape, key, said);
            return Flow.anim(Beats.cardIn(w.card.el));
          })
          .then(function () { return Promise.race([adding, told]); })
          .then(function () { return w.walk(); })
          .then(function () { K.burstAt(c.x + dx, c.y); });
        return Promise.all([told, done]);
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () { return K.handOver(); })
      .then(function () { return Promise.all([K.perchDown(), Flow.anim(Beats.clearFigure([g]))]); })
      .then(function () { if (g.parentNode) g.parentNode.removeChild(g); });
  }

  function sceneCheck() {
    return K.openBoard()
      .then(function () {
        group.removeAttribute('hidden');
        return QS.reduce(function (chain, q, i) {
          return chain.then(function () { return question(q, i); });
        }, Promise.resolve());
      })
      .then(function () { return K.finale(['cfuDone']); });
  }

  function parts() { return [group]; }
  function reset() {
    group.setAttribute('hidden', '');
    group.textContent = '';
  }
  function stage() { /* opens on the board as the end scene left it, or as a jump writes it */ }

  Pages.addSection({
    name: 'Check your understanding',
    afterEnd: true,
    /* said at the end of "The end", leading in to the questions */
    lead: 'cfuIntro',
    scenes: [{ name: 'Check your understanding', play: sceneCheck }],
    build: build, parts: parts, reset: reset, stage: stage
  });
})(window);
