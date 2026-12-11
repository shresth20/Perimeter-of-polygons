#!/usr/bin/env python3
"""
build_welcome.py -- the welcome and board art, made light to load
---------------------------------------------------------------------------
Run from the game folder:   python3 tools/build_welcome.py
Needs Python 3 with numpy and Pillow. Takes a few seconds.

Reads (assets/images/welcome/, as supplied by the artist)
  welcome-page bg.png   the welcome: the winter market at night, 1671 x 941
  board bg.png          the lesson's background, behind the board
  board.png             the board's cream face (its orange frame is CSS:
                        .board::before / ::after in css/style.css)
  image copy.png        the title, on transparency
  image.png             the Play button, on transparency

Writes (beside them; these are what the game loads -- this script is never
needed to play)
  welcome-bg.webp       the welcome's background
  board-bg.webp         the lesson's background
  board-face.webp       the board's face
  title.webp            the title, cropped to its paint
  play.webp             Play, cropped to a square centred on its disc

and prints where the title and Play stand in the welcome stage (a box of
the background's own shape), as the percentages css/style.css uses.

The places were fitted against the welcome as designed (the mockup the
artist sent: background + title + Play): each asset was scaled and moved
until its opaque pixels best matched the mockup's. Those fits are
TITLE_FIT and PLAY_FIT below.
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DIR = os.path.join(ROOT, 'assets', 'images', 'welcome')

STAGE_W, STAGE_H = 1671, 941      # welcome-page bg.png

# (source x, source y) of the asset's paint -> (stage x, stage y), at scale
TITLE_FIT = dict(src=(123, 254), dst=(323, 195), scale=0.718)
PLAY_FIT = dict(src=(278, 285), dst=(717, 624), scale=0.338)
# The fit matches the title's words. Its flourish hangs 32 px lower under
# them than the design's does, where its snowflake would run into Play: so
# the whole title is lifted by that much, and the snowflake ends 13 px above
# Play as in the design (the design's bow over the title, not supplied, had
# that room).
TITLE_LIFT = 32

ALPHA_NOISE = 2                   # alpha at or below this is haze, not paint
CROP_MARGIN = 6                   # px kept round the title's paint
PLAY_DISC = dict(cx=614, cy=621, r=336)   # image.png's disc (alpha > 16 bbox)
PLAY_MARGIN = 16                  # px round the disc: its lip and soft edge


def load(name, mode):
    return Image.open(os.path.join(DIR, name)).convert(mode)


def save_webp(im, name, **kw):
    path = os.path.join(DIR, name)
    im.save(path, 'WEBP', method=6, **kw)
    print('  %-18s %5d x %-4d %7.1f KB' % (name, im.width, im.height, os.path.getsize(path) / 1024))


def clean_alpha(im):
    """Clear the near-invisible haze round the paint (it only costs bytes)."""
    a = np.asarray(im).copy()
    a[a[..., 3] <= ALPHA_NOISE] = 0
    return Image.fromarray(a)


def pct(v, of):
    return 100.0 * v / of


def build_backgrounds():
    save_webp(load('welcome-page bg.png', 'RGB'), 'welcome-bg.webp', quality=90)
    save_webp(load('board bg.png', 'RGB'), 'board-bg.webp', quality=90)
    save_webp(load('board.png', 'RGB'), 'board-face.webp', quality=92)


def build_title():
    im = clean_alpha(load('image copy.png', 'RGBA'))
    ys, xs = np.nonzero(np.asarray(im)[..., 3] > 0)
    m = CROP_MARGIN
    x0, y0 = max(0, xs.min() - m), max(0, ys.min() - m)
    x1, y1 = min(im.width, xs.max() + 1 + m), min(im.height, ys.max() + 1 + m)
    crop = im.crop((x0, y0, x1, y1))
    save_webp(crop, 'title.webp', quality=94, alpha_quality=100)

    s = TITLE_FIT['scale']
    left = TITLE_FIT['dst'][0] - (TITLE_FIT['src'][0] - x0) * s
    top = TITLE_FIT['dst'][1] - (TITLE_FIT['src'][1] - y0) * s - TITLE_LIFT
    print('    .welcome__title  left %.2f%%  top %.2f%%  width %.2f%%  (aspect %d / %d)' % (
        pct(left, STAGE_W), pct(top, STAGE_H), pct(crop.width * s, STAGE_W), crop.width, crop.height))


def build_play():
    im = clean_alpha(load('image.png', 'RGBA'))
    d = PLAY_DISC
    half = d['r'] + PLAY_MARGIN
    crop = im.crop((d['cx'] - half, d['cy'] - half, d['cx'] + half, d['cy'] + half))
    save_webp(crop, 'play.webp', quality=94, alpha_quality=100)

    s = PLAY_FIT['scale']
    cx = PLAY_FIT['dst'][0] + (d['cx'] - PLAY_FIT['src'][0]) * s
    cy = PLAY_FIT['dst'][1] + (d['cy'] - PLAY_FIT['src'][1]) * s
    r = d['r'] * s
    print('    .start-btn       left %.2f%%  top %.2f%%  width %.2f%%  (the disc; centre %.2f%%, %.2f%%)' % (
        pct(cx - r, STAGE_W), pct(cy - r, STAGE_H), pct(2 * r, STAGE_W), pct(cx, STAGE_W), pct(cy, STAGE_H)))
    print('    .start-btn__face inset %.3f%%  width %.3f%%' % (
        -pct(PLAY_MARGIN, 2 * d['r']), pct(2 * half, 2 * d['r'])))


def main():
    print('build_welcome.py')
    build_backgrounds()
    build_title()
    build_play()


if __name__ == '__main__':
    sys.exit(main())
