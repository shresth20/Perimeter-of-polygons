/* ==========================================================================
 * s1-warmup.js -- the warm-up: perimeter or area?
 * --------------------------------------------------------------------------
 * The two side panels come in first. Then six shapes, one at a time, each
 * drawn by the pen as a plain navy boundary round a blank inside; then
 * either its boundary is lit (a yellow line run round it, not much thicker
 * than the navy) or its inside (a solid blue, blinking), and only then is
 * the question asked ("What is highlighted: perimeter or area? Swipe the
 * shape."). The learner swipes the card left (Perimeter) or right (Area);
 * the hand shows the swipe for a few seconds at the start, then goes. The
 * panels stay for the whole sorting and keep every card sorted into them.
 * Each page turns by itself once its shape is sorted, and the next shape
 * comes in. After the last one the two panels close in towards each other;
 * then they go, the header is cleared, and a square, a triangle and a
 * rectangle come back on their own, navy and blank, their boundaries drawn
 * in yellow on the voice's clock -- from "distance around" to "perimeter" --
 * as the bird says what the perimeter is; only then does Next appear.
 * ========================================================================== */
(function (global) {
  'use strict';

  var Flow = global.Flow, Beats = global.Beats, Pages = global.Pages, S = global.Shapes, W = global.W, M = global.Motion;
  if (!Pages || !Pages.addSection) { console.error('s1-warmup.js: load js/pages.js first.'); return; }
  var K = Pages.kit;
  var BEAT = K.BEAT, SHORT = K.SHORT;
  var NUDGE_AFTER = 2400;
  /* ms the hand shows the swipe before it goes by itself: one full sway,
     left and right (W.handSway) */
  var HAND_FOR = 4400;
  /* figure units each panel slides in towards the middle once all six are sorted */
  var CLOSE_IN = 120;

  var SQUARE = S.rect(425, 112, 150, 150);
  var RECT = S.rect(400, 122, 200, 130);
  var TRI = [{ x: 500, y: 96 }, { x: 592, y: 254 }, { x: 408, y: 254 }];

  /* a right sort is answered "Correct!" alone; a wrong one is told why,
     and as its line names the lit part (`at`) the shape pops, so what is
     heard and what moves on the card go together. Every lit boundary is
     answered with the one line ("Only the boundary is highlighted."). */
  var ITEMS = [
    { pts: SQUARE, hi: 'perim', answer: 'lblPerimeter', wrong: 'w1Wrong1', at: 'boundary' },
    { pts: TRI,    hi: 'area',  answer: 'lblArea',      wrong: 'w1Wrong2', at: 'space covered' },
    { pts: RECT,   hi: 'area',  answer: 'lblArea',      wrong: 'w1Wrong3', at: 'space covered' },
    { pts: TRI,    hi: 'perim', answer: 'lblPerimeter', wrong: 'w1Wrong1', at: 'boundary' },
    { pts: SQUARE, hi: 'area',  answer: 'lblArea',      wrong: 'w1Wrong5', at: 'space covered' },
    { pts: RECT,   hi: 'perim', answer: 'lblPerimeter', wrong: 'w1Wrong1', at: 'boundary' }
  ];
  /* the recap after the sorting: a square, a triangle and a rectangle in a
     row across the board */
  var RECAP = [
    S.rect(98, 125, 165, 165),
    [{ x: 500, y: 112 }, { x: 602, y: 290 }, { x: 398, y: 290 }],
    S.rect(722, 138, 220, 140)
  ];
  /* the two sides, and how many cards each will end up holding: big, flat
     panels (no slab under them) close to the figure's edges */
  var ZONES = [{ name: 'lblPerimeter', side: 'left' }, { name: 'lblArea', side: 'right' }].map(function (z) {
    z.cap = ITEMS.filter(function (it) { return it.answer === z.name; }).length;
    z.w = 276; z.h = 342; z.y = 42; z.m = 30; z.depth = false;
    return z;
  });

  var dom = null, group = null, zones = [];

  function build(kit) {
    dom = kit.dom();
    group = document.getElementById('figWarm');
  }
  function centreOf(el) {
    var r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function middleOf(pts) {
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    return { x: (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2,
             y: (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2 };
  }

  /* The shape on its card popping twice about its middle -- its lit part
     with it -- as a line gets to the words that name that part. */
  function flash(shape) {
    var c = shape.centre();
    var tl = M.timeline({ revert: function () { M.set(shape.g, { clearProps: 'transform' }); } });
    for (var k = 0; k < 2; k++) {
      tl.to(shape.g, { scale: 1.08, svgOrigin: c.x + ' ' + c.y, duration: M.dur(0.22), ease: 'power2.out' })
        .to(shape.g, { scale: 1, svgOrigin: c.x + ' ' + c.y, duration: M.dur(0.34), ease: M.POP });
    }
    return tl;
  }

  /* One shape, on its card, lit, swiped, told. The card stays where it
     was sorted. */
  function playItem(it, i) {
    var mid = middleOf(it.pts);
    var card = K.buildCard(group, mid.x, mid.y);
    /* every card is drawn alike -- a navy boundary round a blank inside --
       so only the highlight tells the two apart: a yellow line run round
       the boundary, or the inside filled a solid blue */
    var shape = S.build(card.g, it.pts, { perim: it.hi === 'perim', area: it.hi === 'area',
                                          cls: 'shape--area' });
    var last = i === ITEMS.length - 1;
    var answered = false, stopHand = null;
    function unhand() { if (stopHand) { stopHand(); stopHand = null; } }
    /* the hint sways the card both ways (it never points at the answer),
       after `delay` ms, and goes by itself after one sway */
    function nudge(delay) {
      var left = zones.filter(function (z) { return z.side === 'left'; })[0];
      var right = zones.filter(function (z) { return z.side === 'right'; })[0];
      K.quiet(Flow.wait(delay).then(function () {
        if (answered || !left || !right) return null;
        stopHand = W.handSway(function () { return centreOf(card.face); },
                              function () { return centreOf(left.body); },
                              function () { return centreOf(right.body); }, 60);
        var mine = stopHand;
        return Flow.wait(HAND_FOR).then(function () { if (stopHand === mine) unhand(); });
      }));
    }

    /* every card after the first: the last card's "Correct!" goes as the
       new card comes in, so it is not left standing over it; the question
       is asked again once the new card is lit */
    if (i > 0 && K.birdOnHeader()) K.quiet(K.lineAway());
    return Flow.anim(Beats.swipeIn(card))
      /* the pen draws the navy boundary, the inside left blank */
      .then(function () { return Flow.anim(Beats.drawShape(shape, { time: 0.9, fill: false })); })
      .then(function () { return Flow.wait(SHORT); })
      /* then the highlight: the yellow line runs round a lit boundary, or the
         blue is poured into a lit inside and left blinking */
      .then(function () {
        return Flow.anim(it.hi === 'perim' ? Beats.perimOn(shape, 1.0) : Beats.areaOn(shape, 0.8));
      })
      .then(function () { return Flow.wait(SHORT); })
      /* then the question, on every card: the first waits for it to be said
         (the hand comes in on its heels); later ones may be swiped while it
         is still being said */
      .then(function () {
        if (i === 0) return K.say('w1Ask');
        K.quiet(K.say('w1Ask'));
        return null;
      })
      .then(function () {
        /* the hand shows the swipe at the start, then goes; on a later card
           only if the learner waits */
        nudge(i === 0 ? 0 : NUDGE_AFTER);
        return K.armSwipe(card, zones, it.answer, {
          onTouch: unhand,
          onWrong: function () {
            K.onPhrase(it.wrong, it.at, function () { if (!answered) return Flow.anim(flash(shape)); });
            /* told why; then the question is back in the header */
            K.quiet(K.wrongThenAsk(it.wrong, 'w1Ask'));
          }
        });
      })
      .then(function () {
        answered = true;
        unhand();
        /* landed in its panel: the yellow boundary or the blinking blue
           inside fades out, leaving the plain navy outline -- every sorted
           card looks alike, nothing is lit once it is sorted */
        K.quiet(Flow.anim(Beats.highlightOff(shape)));
        return Flow.wait(Beats.ringing());
      })
      .then(function () { return K.speakBySentence('fbCorrect', 'happy'); })
      .then(function () {
        if (!last) return null;
        K.celebrate();
        return Flow.wait(Beats.ringing()).then(function () { return K.say('w1Done', 'happy'); })
          /* all sorted: the two panels close in towards each other */
          .then(function () { return Flow.anim(Beats.zonesClose(zones, CLOSE_IN)); });
      })
      .then(function () { return Flow.wait(SHORT); })
      /* no Next between shapes, nor after the last: the page turns itself
         and the next card (or the recap) comes in; Next waits for the end
         of the warm-up */
      .then(function () { return K.autoTurn(BEAT); });
  }

  /* The sorting done: the panels and the sorted cards go, and so does the
     line in the header ("You sorted all 6 shapes." is not left over the
     recap). The three shapes come back on their own, drawn by the pen as
     the cards were -- a navy boundary, a blank inside; then, as the bird
     says "The distance around a closed figure is its perimeter.", their
     boundaries are drawn in yellow, all three together, the pen setting off
     as "distance around" is heard and closing each boundary as "perimeter"
     is. The board is left so for the next section's wipe. */
  function recap() {
    var shapes = [];
    return Promise.all([Flow.anim(Beats.zonesOut(zones)), K.birdOnHeader() ? K.lineAway() : null])
      .then(function () {
        zones.forEach(function (z) {
          z.kept.forEach(function (c) { if (c.g.parentNode) c.g.parentNode.removeChild(c.g); });
          if (z.g.parentNode) z.g.parentNode.removeChild(z.g);
        });
        zones = [];
        shapes = RECAP.map(function (pts) { return S.build(group, pts, { perim: true, cls: 'shape--area' }); });
        return Promise.all(shapes.map(function (s, i) {
          return Flow.wait(i * 260).then(function () { return Flow.anim(Beats.drawShape(s, { time: 0.8, fill: false })); });
        }));
      })
      .then(function () { return Flow.wait(SHORT); })
      .then(function () {
        /* the boundaries drawn as "distance around ... perimeter" is heard */
        var secs = traceSecs('w1Define', 'distance around', 'perimeter');
        var lit = K.onPhrase('w1Define', 'distance around', function () {
          return Promise.all(shapes.map(function (s) { return Flow.anim(Beats.perimOn(s, secs)); }));
        });
        return Promise.all([K.say('w1Define'), lit]);
      })
      .then(function () { return Flow.wait(BEAT); })
      .then(function () { return K.handOver(); });
  }

  /* Seconds from one phrase of a line to another, as its recording says
     them (or as the line is written, without word timings), so a drawing
     set off on the first is finished as the second is heard. */
  var TRACE_MIN = 1.0, TRACE_MAX = 2.6, TRACE_PLAIN = 1.6;
  function traceSecs(key, from, to) {
    var span = (K.voiceAt(key, to) - K.voiceAt(key, from)) / 1000;
    var I = global.I18n;
    if (!(I && I.cues && I.cues(key)) || !(span > 0)) span = TRACE_PLAIN;
    return Math.max(TRACE_MIN, Math.min(TRACE_MAX, span));
  }

  function sceneSort() {
    return K.openBoard()
      .then(function () { group.removeAttribute('hidden'); })
      .then(function () {
        zones = ZONES.map(function (z) { return K.buildZone(group, z); });
        return Flow.anim(Beats.zonesIn(zones));
      })
      .then(function () {
        return ITEMS.reduce(function (chain, it, i) {
          return chain.then(function () { return playItem(it, i); });
        }, Promise.resolve());
      })
      /* the panels go, and the three shapes' boundaries are recapped; the
         wrap-up lines ("We have identified...", "Let's recall...") open the
         next section, in the bubble with the board away -- see s2-basics.js,
         whose wipe takes the recap's shapes away */
      .then(recap);
  }

  function parts() { return [group]; }
  function reset() {
    group.setAttribute('hidden', '');
    group.textContent = '';
    zones = [];
  }
  function stage() { /* the scene opens the board itself */ }

  Pages.addSection({
    name: 'Warm-up',
    scenes: [{ name: 'Perimeter or area?', play: sceneSort }],
    build: build, parts: parts, reset: reset, stage: stage
  });
})(window);
