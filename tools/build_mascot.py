"""
build_mascot.py -- the winter Swiftee's sprite sheets, built from the art
--------------------------------------------------------------------------
    python3 tools/build_mascot.py            (from the game folder)

Reads the winter sheets in assets/swiftee-assets/new spritesheets/ (drawn
on white, a handful of frames each, laid out loosely) and writes the sheets
js/mascot.js plays, to assets/swiftee-assets/spritesheets/winter/:

    swiftee_<clip>.webp     one clip per sheet, a uniform grid of 512 px
                            cells, transparent, the bird on the same spot
                            in every cell of every clip

and prints the table to paste into js/mascot.js (SHEETS).

What it does to the art:
  * lifts the bird off the white (tools/mascot_matte.py);
  * sizes every sheet to ONE bird: pompom to feet 410 px, the feet on the
    cell's 87.5% line, centred across -- where the old bird stood, so the
    bubble's tail, the jump and the slots all still fit;
  * anchors every frame on its feet, so the bird never slides about;
  * builds the idle the art does not have: the neutral pose breathing (a
    small squash and stretch from the feet) with a blink now and then;
  * eases the joins between sheets drawn apart: where one clip's last pose
    is not quite the next one's first, a short dissolve takes it across.

A clip can hold a cell for several ticks: its `seq` (ticks at 20 a second,
each naming a cell) is what the player steps through.
Needs numpy, scipy and Pillow. Build-time only; the game never runs it.
"""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mascot_matte import matte, frames  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'swiftee-assets', 'new spritesheets')
OUT = os.path.join(ROOT, 'assets', 'swiftee-assets', 'spritesheets', 'winter')

CELL = 512
BIRD_H = 410               # pompom to feet, in cell px
FEET_Y = 0.875 * CELL      # where the feet stand
MID_X = 0.5 * CELL         # the feet's middle, across
QUALITY = 82               # WebP; the alpha is kept lossless

SHEETS = {                 # name: (file, frames on it)
    'wave':   ('Teal Bird Winter Wave Sprite Sheet.png', 8),
    'cheer':  ('Winter Bird Celebration Sprite Sheet.png', 8),
    'happy':  ('Winter Bird Happy Stop Sprite Sheet.png', 7),
    'puzzle': ('Turquoise Bird Confusion Sprite Sheet.png', 7),
    'unpuzzle': ('Winter Bird Confusion to Idle Sprite Sheet.png', 7),
    'lost':   ('swiftee_confused_winter_40frames.png', 40),
}
# each sheet's own neutral frame, the one its size is measured on
NEUTRAL = {'wave': 7, 'cheer': 0, 'happy': 6, 'puzzle': 0, 'unpuzzle': 6}


# ---- measuring and placing a frame ------------------------------------------

def measure(f):
    a = f[:, :, 3] > 0.5
    ys, xs = np.nonzero(a)
    top, bot = ys.min(), ys.max()
    band = a[max(top, bot - int(0.04 * (bot - top))):bot + 1]
    fy, fx = np.nonzero(band)
    return {'top': top, 'bot': bot + 1, 'feet': fx.mean(), 'h': bot + 1 - top}


def premul(f):
    out = f.copy()
    out[:, :, :3] *= out[:, :, 3:4]
    return out


def place(f, scale, m, sx=1.0, sy=1.0):
    """The frame in a cell: scaled, its feet on the mark. Premultiplied."""
    pm = premul(f)
    kx, ky = scale * sx, scale * sy
    # cell pixel (u, v) <- frame pixel ((u - MID_X)/kx + feet, (v - FEET_Y)/ky + bot)
    v, u = np.mgrid[0:CELL, 0:CELL].astype(np.float32)
    fx = (u + 0.5 - MID_X) / kx + m['feet'] - 0.5
    fy = (v + 0.5 - FEET_Y) / ky + m['bot'] - 0.5
    out = np.zeros((CELL, CELL, 4), np.float32)
    # Lanczos would ring on the flat colours; a supersampled bilinear is clean
    if kx < 1:
        pm = ndi.gaussian_filter(pm, sigma=(0.5 / kx, 0.5 / ky, 0))
    for c in range(4):
        out[:, :, c] = ndi.map_coordinates(pm[:, :, c], [fy, fx], order=1, mode='constant', cval=0.0)
    return out


def mix(a, b, t):
    return a * (1 - t) + b * t


# ---- the blink ------------------------------------------------------------------

def eyes_of(cell):
    """The two eyes of a placed neutral bird: (cy, cx, ry, rx) of each cream eye."""
    a = cell[:, :, 3]
    c = np.where(a[:, :, None] > 0.01, cell[:, :, :3] / np.maximum(a[:, :, None], 1e-3), 0)
    r, g, b = c[:, :, 0], c[:, :, 1], c[:, :, 2]
    cream = (a > 0.9) & (r > 0.88) & (g > 0.85) & (b > 0.68) & (b < 0.95) & (r - b > 0.05)
    dark = (a > 0.9) & (c.max(axis=2) < 0.25)
    eye = ndi.binary_fill_holes(ndi.binary_closing(cream | dark, iterations=2))
    lab, k = ndi.label(eye)
    sizes = ndi.sum(eye, lab, np.arange(1, k + 1))
    best = np.argsort(sizes)[::-1][:2] + 1
    out = []
    for i in best:
        ys, xs = np.nonzero(lab == i)
        out.append((lab == i, ys.min(), ys.max(), xs.min(), xs.max()))
    return out, c


def blink(cell, shut):
    """The neutral bird with its lids down by `shut` (0 open .. 1 closed)."""
    eyes, c = eyes_of(cell)
    out = cell.copy()
    v, u = np.mgrid[0:CELL, 0:CELL].astype(np.float32)
    for mask, y0, y1, x0, x1 in eyes:
        cy, cx = (y0 + y1) / 2, (x0 + x1) / 2
        ry, rx = (y1 - y0) / 2 + 1.5, (x1 - x0) / 2 + 1.5
        # the lid: the face's colour just above the eye
        above = c[max(0, int(y0) - 6):int(y0) - 2, int(cx - rx / 2):int(cx + rx / 2)].reshape(-1, 3)
        lid = np.median(above, axis=0)
        # the lid's edge: an upper lid's curve, lowest in the middle
        edge_y = cy - ry + shut * 2 * ry + (1 - ((u - cx) / rx) ** 2).clip(0) * ry * 0.3 * (1 - shut)
        inside = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1.0
        cover = inside & (v <= edge_y)
        # soft edge, one px
        soft = np.clip((edge_y - v) + 0.5, 0, 1) * inside
        soft = np.maximum(soft, cover)
        out[:, :, :3] = out[:, :, :3] * (1 - soft[:, :, None]) + (lid * out[:, :, 3:4]) * soft[:, :, None]
        # the lash line along the lid's edge
        width = 0.9 + 1.9 * shut ** 2              # a fine line half way, the lash when shut
        line = inside & (np.abs(v - edge_y) < width)
        ink = np.array([0.13, 0.11, 0.14], np.float32)
        lw = np.clip(1.0 - np.abs(v - edge_y) / width, 0, 1) * line * (0.55 + 0.45 * shut)
        if shut > 0.15:
            out[:, :, :3] = out[:, :, :3] * (1 - lw[:, :, None]) + (ink * out[:, :, 3:4]) * lw[:, :, None]
    return out


# ---- the beak, for talking -------------------------------------------------------

def straight(cell):
    a = cell[:, :, 3:4]
    return np.where(a > 1e-3, cell[:, :, :3] / np.maximum(a, 1e-3), 0)


def beak_mask(cell, box, seed):
    """The beak (and an open mouth): the warm patch nearest the point between
    the eyes -- not the scarf, which is warm too but lower down."""
    y0, y1, x0, x1 = box
    c = straight(cell)
    m = np.zeros(cell.shape[:2], bool)
    sub = c[y0:y1, x0:x1]
    m[y0:y1, x0:x1] = (sub[:, :, 0] - sub[:, :, 1] > 0.12) & (cell[y0:y1, x0:x1, 3] > 0.5)
    lab, k = ndi.label(m)
    if not k:
        return m
    ids = np.arange(1, k + 1)
    cy, cx = np.array(ndi.center_of_mass(m, lab, ids)).T
    near = np.argmin((cy - seed[0]) ** 2 + (cx - seed[1]) ** 2)
    return lab == ids[near]


def mouth(rest, opn):
    """The resting bird with the open beak of `opn` swapped in. Both are the
    same drawing with the head on the same spot, so the patch is just the two
    beaks' outline, feathered."""
    eyes, _ = eyes_of(rest)
    (_, ay0, ay1, ax0, ax1), (_, by0, by1, bx0, bx1) = eyes
    ecy = (ay0 + ay1 + by0 + by1) / 4
    xl, xr = int(min((ax0 + ax1) / 2, (bx0 + bx1) / 2)), int(max((ax0 + ax1) / 2, (bx0 + bx1) / 2))
    box = (int(ecy - 0.2 * (ay1 - ay0)), int(max(ay1, by1) + 0.3 * (ay1 - ay0)), xl, xr)
    seed = (ecy + 0.15 * (ay1 - ay0), (xl + xr) / 2)
    m = ndi.binary_dilation(beak_mask(rest, box, seed) | beak_mask(opn, box, seed), iterations=3)
    m = ndi.gaussian_filter(m.astype(np.float32), 1.0)[:, :, None]
    return rest * (1 - m) + opn * m


# ---- the sheets -------------------------------------------------------------------

def load_all():
    got = {}
    for name, (fn, n) in SHEETS.items():
        rgb = np.asarray(Image.open(os.path.join(SRC, fn)).convert('RGB'))
        fs = frames(matte(rgb), n)
        ms = [measure(f) for f in fs]
        got[name] = (fs, ms)
        print('  %-9s %2d frames' % (name, len(fs)), file=sys.stderr)
    return got


def build():
    print('reading the winter sheets...', file=sys.stderr)
    art = load_all()
    scale = {}
    for name in NEUTRAL:
        fs, ms = art[name]
        scale[name] = BIRD_H / ms[NEUTRAL[name]]['h']
    # the confused loop is drawn smaller: size it to the confused pose it follows
    pm = art['puzzle'][1][-1]
    lm = art['lost'][1]
    scale['lost'] = scale['puzzle'] * pm['h'] / np.median([m['h'] for m in lm])

    def cell(name, i, sx=1.0, sy=1.0):
        fs, ms = art[name]
        return place(fs[i], scale[name], ms[i], sx, sy)

    wave = [cell('wave', i) for i in range(8)]
    cheer = [cell('cheer', i) for i in range(8)]
    happy = [cell('happy', i) for i in range(7)]
    puzzle = [cell('puzzle', i) for i in range(7)]
    unpuzzle = [cell('unpuzzle', i) for i in range(7)]
    print('  placing the confused loop...', file=sys.stderr)
    lost = [cell('lost', i) for i in range(40)]

    # ---- the idle: the neutral pose (the happy sheet's last), breathing --------
    LEVELS = 12
    BREATH = 0.016
    rest_f, rest_m = art['happy'][0][6], art['happy'][1][6]
    breath = []
    for k in range(LEVELS):
        t = k / (LEVELS - 1)
        breath.append(place(rest_f, scale['happy'], rest_m, sx=1 - BREATH * 0.45 * t, sy=1 + BREATH * t))
    rest = breath[0]
    lids = [blink(rest, s) for s in (0.45, 1.0)]
    idle_cells = breath + lids
    # 4.8 s: two slow breaths, a blink between them (at rest, where its lids were drawn)
    TICKS = 96
    seq = []
    for t in range(TICKS):
        lvl = (1 - math.cos(2 * math.pi * t / 48)) / 2
        seq.append(int(round(lvl * (LEVELS - 1))))
    for t, s in zip(range(46, 50), (LEVELS, LEVELS + 1, LEVELS + 1, LEVELS)):
        seq[t] = s
    clips = {}
    clips['blinking'] = (idle_cells, seq)

    def dissolve(a, b, n):
        return [mix(a, b, (k + 1) / (n + 1)) for k in range(n)]

    def oneshot(cells, hold=1):
        return cells, [i for i in range(len(cells)) for _ in range(hold)]

    # ---- talking: the resting bird, its beak opening and closing -----------------
    # The open beak is the happy sheet's first frame's: the same drawing as the
    # rest pose, its head on the same spot, so only the beak is swapped in.
    clips['talk_start'] = oneshot([rest])
    said = mouth(rest, happy[0])
    clips['talking'] = ([rest, mix(rest, said, 0.5), said],
                        [2, 2, 2, 1, 0, 0, 1, 2, 2, 1, 1, 0, 1, 2, 2, 2, 1, 0, 0, 0])
    clips['talk_stop'] = oneshot([rest])

    # ---- waving: wings up, flapping -----------------------------------------------------
    clips['wave_start'] = oneshot(dissolve(rest, wave[7], 2) + wave[6::-1])
    clips['waving'] = (wave[0:3], [0, 0, 0, 1, 1, 2, 2, 1, 1])
    clips['wave_stop'] = oneshot(wave[0:8] + dissolve(wave[7], rest, 2))

    # ---- happy: the happy sheet run backwards to its cheer, flapping, and back -----
    clips['happy_start'] = oneshot(happy[6::-1])
    clips['happy'] = (happy[0:3], [0, 0, 0, 1, 1, 2, 2, 1, 1])
    clips['happy_stop'] = oneshot(happy[0:7])

    # ---- celebrating: wings up, then the happy sheet down to rest -------------------
    clips['celebrate_start'] = oneshot(dissolve(rest, cheer[0], 2) + cheer[1:6])
    clips['celebrating'] = (cheer[5:8], [0, 0, 1, 1, 2, 2, 1, 1])
    clips['celebrate_stop'] = oneshot(dissolve(cheer[6], happy[0], 2) + happy[0:7])

    # ---- confused: into the pose, puzzling (its own blinking loop), and out ---------
    clips['confused_start'] = oneshot(dissolve(rest, puzzle[0], 2) + puzzle[1:7] + dissolve(puzzle[6], lost[0], 3))
    clips['confused'] = (lost, list(range(40)))
    clips['confused_stop'] = oneshot(dissolve(lost[0], unpuzzle[0], 2) + unpuzzle[0:7] + dissolve(unpuzzle[6], rest, 2))

    os.makedirs(OUT, exist_ok=True)
    table = []
    total = 0
    for clip, (cells, seq) in clips.items():
        n = len(cells)
        cols = int(math.ceil(math.sqrt(n)))
        rows = int(math.ceil(n / cols))
        sheet = np.zeros((rows * CELL, cols * CELL, 4), np.float32)
        for i, c in enumerate(cells):
            y, x = (i // cols) * CELL, (i % cols) * CELL
            sheet[y:y + CELL, x:x + CELL] = c
        a = sheet[:, :, 3:4]
        rgb = np.where(a > 1e-3, sheet[:, :, :3] / np.maximum(a, 1e-3), 0)
        img = np.dstack([rgb, a[:, :, 0]])
        im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
        path = os.path.join(OUT, 'swiftee_%s.webp' % clip)
        im.save(path, 'WEBP', quality=QUALITY, alpha_quality=100, method=6)
        size = os.path.getsize(path)
        total += size
        plain = seq == list(range(n))
        table.append('    %-16s [%2d, %d, %d%s],' % (
            clip + ':', len(seq), cols, rows, '' if plain else ', [' + ','.join(map(str, seq)) + ']'))
        print('  %-16s %2d cells %3d ticks  %4d KB' % (clip, n, len(seq), size // 1024), file=sys.stderr)
    print('  total %d KB' % (total // 1024), file=sys.stderr)
    print('\n'.join(table))


if __name__ == '__main__':
    build()
