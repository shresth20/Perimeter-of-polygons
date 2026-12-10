#!/usr/bin/env python3
"""
build_art.py -- the pictures the welcome and the lesson are drawn from
---------------------------------------------------------------------------
Run from the game folder:   python3 tools/build_art.py
Needs Python 3 with numpy, scipy and Pillow. Takes a few seconds.

Reads
  assets/images/bg.png                    the winter market, 1671 x 941
  assets/images/board.png                 the orange-framed board, with alpha
  assets/images/welcome text and btn.png  the play button (left), the title (right)
  tools/ref/welcome-ref.png               the welcome as designed: bg + title +
                                          button + golden sparkles
  tools/ref/sky-ref.png                   the sky as designed: bg + white stars

Writes (all loaded by the game at run time; this script is never needed to play)
  assets/images/bg.webp                   the background, lighter to load
  assets/images/board.webp                the board stretched to 16:9, with its
                                          shadow baked in (see BOARD_PAD)
  assets/images/welcome-title.webp        the title, cropped
  assets/images/welcome-play.webp         the play button's face, cropped
  assets/images/stars.webp                every star, one sprite each (an atlas)
  js/sky-data.js                          where each star stands, and its sprite

The stars are lifted out of the two reference pictures, not redrawn: each one
is un-mixed from the background it was painted over (the least alpha that
explains the reference pixel over the bg.png pixel), so drawn back over
bg.png it gives the reference exactly, and it can then fade and swell.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
IMG = os.path.join(ROOT, 'assets', 'images')
REF = os.path.join(ROOT, 'tools', 'ref')

PIC_W, PIC_H = 1671, 941          # bg.png; the references are 1 px wider


def load(path, mode='RGBA'):
    return Image.open(path).convert(mode)


def save_webp(im, name, **kw):
    path = os.path.join(IMG, name)
    im.save(path, 'WEBP', method=6, **kw)
    print('  %-22s %5d x %-4d %6.1f KB' % (name, im.width, im.height, os.path.getsize(path) / 1024))


# ---------------------------------------------------------------------------
# the background
# ---------------------------------------------------------------------------
def build_bg():
    save_webp(load(os.path.join(IMG, 'bg.png'), 'RGB'), 'bg.webp', quality=90)


# ---------------------------------------------------------------------------
# the board: cropped to its frame, made 16:9 by stretching the plain middle
# rows (the corners' snowflakes and trees keep their shape), a soft shadow
# baked in round it
# ---------------------------------------------------------------------------
BOARD_STRETCH = (300, 640)        # the plain rows of board.png, frame to frame
BOARD_PAD = (36, 30, 64)          # px round the frame: sides, top, bottom
BOARD_SHADOW = (14, 22, (16, 22, 74), 0.42)   # drop, blur, colour, strength


def build_board():
    src = load(os.path.join(IMG, 'board.png'))
    a = np.asarray(src)[..., 3]
    cols = np.nonzero(a[470] > 128)[0]
    rows = np.nonzero(a[:, src.width // 2] > 128)[0]
    x0, x1, y0, y1 = cols[0], cols[-1] + 1, rows[0], rows[-1] + 1
    frame = src.crop((x0, y0, x1, y1))
    w, h = frame.size
    want_h = round(w * 9 / 16)
    s0, s1 = BOARD_STRETCH[0] - y0, BOARD_STRETCH[1] - y0
    grow = want_h - h
    top = frame.crop((0, 0, w, s0))
    mid = frame.crop((0, s0, w, s1)).resize((w, s1 - s0 + grow), Image.LANCZOS)
    low = frame.crop((0, s1, w, h))
    board = Image.new('RGBA', (w, want_h))
    board.paste(top, (0, 0))
    board.paste(mid, (0, s0))
    board.paste(low, (0, s0 + mid.height))

    side, ptop, pbot = BOARD_PAD
    W, H = w + 2 * side, want_h + ptop + pbot
    drop, blur, rgb, strength = BOARD_SHADOW
    alpha = np.zeros((H, W), np.float32)
    alpha[ptop + drop:ptop + drop + want_h, side:side + w] = np.asarray(board)[..., 3] / 255.0
    alpha = ndi.gaussian_filter(alpha, blur) * strength
    shadow = np.zeros((H, W, 4), np.uint8)
    shadow[..., :3] = rgb
    shadow[..., 3] = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    out = Image.fromarray(shadow)
    out.alpha_composite(board, (side, ptop))
    save_webp(out, 'board.webp', quality=90, alpha_quality=100)
    print('    frame %d x %d inside, padding %s' % (w, want_h, BOARD_PAD))


# ---------------------------------------------------------------------------
# the welcome's title and play button, cropped out of one picture
# ---------------------------------------------------------------------------
TITLE_BOX = (725, 126, 2020, 625)     # the title and its holly, alpha > 20
PLAY_BOX = (156, 159, 593, 614)       # the button, alpha > 20
CROP_MARGIN = 6
# The title is shown ~1.5x its source pixels on a high-DPI screen, and lossy
# WebP softened its letter edges: so both are written at 2x (Lanczos, then a
# light unsharp mask to firm the edges) at near-lossless quality. The CSS
# sizes them in %, so the bigger file drops straight in.
HI_SCALE = 2
HI_SHARPEN = dict(radius=2, percent=60, threshold=2)


def build_welcome():
    from PIL import ImageFilter
    src = load(os.path.join(IMG, 'welcome text and btn.png'))
    m = CROP_MARGIN
    for box, name in ((TITLE_BOX, 'welcome-title.webp'), (PLAY_BOX, 'welcome-play.webp')):
        im = src.crop((box[0] - m, box[1] - m, box[2] + m, box[3] + m))
        im = im.resize((im.width * HI_SCALE, im.height * HI_SCALE), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(**HI_SHARPEN))
        save_webp(im, name, quality=96, alpha_quality=100)


# ---------------------------------------------------------------------------
# the stars
# ---------------------------------------------------------------------------
NOISE = 0.045     # the references are a repaint: this much drift is not paint


def unmix(ref, bg):
    """The least alpha (and its colour) that makes ref out of bg."""
    up = np.maximum(ref - bg - NOISE, 0) / np.maximum(1 - bg, 0.05)
    dn = np.maximum(bg - ref - NOISE, 0) / np.maximum(bg, 0.05)
    a = np.clip(np.maximum(up, dn).max(2), 0, 1)
    c = np.clip((ref - bg * (1 - a[..., None])) / np.maximum(a[..., None], 1e-3), 0, 1)
    return c, a


def sprite(ref, bg, cx, cy, r):
    """One star: a (2r+1) square centred on it, the alpha eased to nothing
    at its edge so no corner of the window shows."""
    P = ref[cy - r:cy + r + 1, cx - r:cx + r + 1]
    B = bg[cy - r:cy + r + 1, cx - r:cx + r + 1]
    c, a = unmix(P, B)
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    a = a * np.clip((r - 1.5 - np.hypot(xx, yy)) / max(3.0, r * 0.25), 0, 1)
    return np.dstack([c, a])


def centre_of(ref, bg, x, y, reach):
    """The brightest point of the paint near (x, y)."""
    x, y = int(round(x)), int(round(y))
    P = ref[y - reach:y + reach + 1, x - reach:x + reach + 1]
    B = bg[y - reach:y + reach + 1, x - reach:x + reach + 1]
    c, a = unmix(P, B)
    lit = ndi.gaussian_filter(a * c.min(2), 1.2)
    dy, dx = np.unravel_index(np.argmax(lit), lit.shape)
    return x - reach + dx, y - reach + dy


# The golden sparkles round the title (welcome-ref.png). Three big ones are
# lifted whole and every other sparkle is drawn from one of them, scaled:
# the small ones stand over the holly and the title's glow, where lifting
# them clean is not possible.
#   x, y, size (against its master), master
SPARK_MASTERS = [(504, 100), (1168, 106), (292, 262)]
SPARK_R = 40
# The four big ones over the corners of the title, the one by the left
# holly and the two small ones beside them were taken out on request
# (2026-12-10); their masters stay in the atlas for the ones that remain.
SPARKS = [
    (1277, 480, 0.72, 1),
    (305, 374, 0.22, 0), (1280, 331, 0.24, 1), (1369, 386, 0.23, 2)
]
# tiny gold glints by the holly: x, y, radius
GLINTS = [(395, 328, 2.2), (1266, 339, 2.0)]

# The white stars of the night sky (sky-ref.png), found by build-time
# detection and checked by eye: x, y, the box the detector found round it.
SKY_STARS = [
    (1033.5, 174.2, 32), (1371.6, 244.5, 31), (674.2, 81.7, 33), (421.1, 181.7, 32),
    (282.7, 249.7, 28), (1129.5, 51.8, 28), (873.5, 27.5, 15), (1278.8, 163.5, 14),
    (572.9, 182.8, 14), (662.8, 240.1, 15), (511.0, 51.3, 13), (1069.7, 40.6, 13),
    (163.5, 227.7, 12), (1200.4, 157.4, 12), (1176.0, 312.0, 11), (1503.2, 214.7, 11),
    (347.0, 305.7, 11), (500.3, 152.6, 11), (759.5, 177.9, 11), (736.9, 82.6, 11),
    (1279.8, 285.2, 11), (1354.4, 180.9, 11), (922.0, 108.4, 11), (809.9, 135.3, 11),
    (890.1, 196.0, 11), (716.8, 287.2, 11), (608.1, 40.6, 11), (476.2, 279.8, 11),
    (1059.8, 290.7, 11), (1021.7, 88.6, 10), (972.7, 386.2, 10), (879.6, 268.8, 10),
    (751.0, 34.1, 9), (1097.8, 107.9, 10), (1210.2, 87.2, 9), (970.5, 102.0, 10),
    (364.7, 141.9, 10), (955.2, 223.6, 9), (633.4, 359.0, 9), (830.5, 42.5, 8),
    (451.0, 90.6, 8), (636.8, 157.8, 7), (1251.8, 103.5, 7), (176.4, 295.0, 7),
    (1338.8, 22.4, 7), (867.9, 349.5, 7), (421.4, 102.4, 6), (80.6, 173.6, 6),
    (1532.4, 240.3, 6)
]


def pack(sprites, width=512, gap=2):
    """Shelf-pack square sprites into one atlas; returns it and each spot."""
    x = y = shelf = 0
    spots = []
    for s in sprites:
        n = s.shape[0]
        if x + n > width:
            x, y, shelf = 0, y + shelf + gap, 0
        spots.append((x, y))
        x += n + gap
        shelf = max(shelf, n)
    atlas = np.zeros((y + shelf, width, 4), np.float32)
    for s, (sx, sy) in zip(sprites, spots):
        n = s.shape[0]
        atlas[sy:sy + n, sx:sx + n] = s
    return atlas, spots


def build_stars():
    bg = np.asarray(load(os.path.join(IMG, 'bg.png'), 'RGB'), np.float32) / 255
    wref = np.asarray(load(os.path.join(REF, 'welcome-ref.png'), 'RGB'), np.float32)[:, :PIC_W] / 255
    sref = np.asarray(load(os.path.join(REF, 'sky-ref.png'), 'RGB'), np.float32)[:, :PIC_W] / 255

    sprites, rows_m, rows_s = [], [], []
    for (x, y) in SPARK_MASTERS:
        sprites.append(sprite(wref, bg, x, y, SPARK_R))
    for (x, y, box) in SKY_STARS:
        cx, cy = centre_of(sref, bg, x, y, 3)
        r = int(box * 0.5 + 5 + (6 if box >= 26 else 0))
        sprites.append(sprite(sref, bg, cx, cy, r))
        rows_s.append((cx, cy, r))

    atlas, spots = pack(sprites)
    rgba = np.dstack([atlas[..., :3], atlas[..., 3:]])
    im = Image.fromarray(np.clip(rgba * 255 + 0.5, 0, 255).astype(np.uint8))
    save_webp(im, 'stars.webp', lossless=True)

    nm = len(SPARK_MASTERS)
    masters = ['[%d, %d, %d]' % (spots[i][0], spots[i][1], 2 * SPARK_R + 1) for i in range(nm)]
    sparks = ['[%d, %d, %.2f, %d]' % s for s in SPARKS]
    glints = ['[%d, %d, %.1f]' % g for g in GLINTS]
    sky = ['[%d, %d, %d, %d, %d]' % (cx, cy, spots[nm + i][0], spots[nm + i][1], 2 * r + 1)
           for i, (cx, cy, r) in enumerate(rows_s)]

    def block(items, per):
        lines = []
        for i in range(0, len(items), per):
            lines.append('      ' + ', '.join(items[i:i + per]))
        return ',\n'.join(lines)

    js = """/* ==========================================================================
 * sky-data.js -- where every star stands (written by tools/build_art.py)
 * --------------------------------------------------------------------------
 * Do not edit by hand: run python3 tools/build_art.py again.
 *
 * Every place is in the background picture's own pixels (%d x %d). Each
 * sprite is a square in assets/images/stars.webp, centred on its star.
 *
 *   masters  [sx, sy, size]            the three golden sparkles, lifted whole
 *   sparks   [x, y, scale, master]     the welcome's golden sparkles
 *   glints   [x, y, radius]            tiny gold glints by the holly
 *   sky      [x, y, sx, sy, size]      the lesson sky's white stars
 * ========================================================================== */
(function (global) {
  'use strict';
  global.SkyData = {
    atlas: 'assets/images/stars.webp',
    w: %d,
    h: %d,
    masters: [
%s
    ],
    sparks: [
%s
    ],
    glints: [
%s
    ],
    sky: [
%s
    ]
  };
})(window);
""" % (PIC_W, PIC_H, PIC_W, PIC_H, block(masters, 3), block(sparks, 4), block(glints, 2), block(sky, 4))
    path = os.path.join(ROOT, 'js', 'sky-data.js')
    with open(path, 'w') as f:
        f.write(js)
    print('  js/sky-data.js         %d sparks, %d glints, %d sky stars' % (len(SPARKS), len(GLINTS), len(SKY_STARS)))


def main():
    print('build_art.py')
    build_bg()
    build_board()
    build_welcome()
    build_stars()


if __name__ == '__main__':
    sys.exit(main())
