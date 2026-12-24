"""
clean_mascot.py -- takes the see-through ghosts off the winter Swiftee's sheets
--------------------------------------------------------------------------
    python3 tools/clean_mascot.py [--out DIR]     (from the game folder)

Some cells of the wave, happy and celebrate sheets were drawn (or dissolved,
see build_mascot.py) with a pale second copy of the wings round the bird:
half-transparent, so the bird flickered as it moved. Here every such pixel
round the wings is dropped: what is mostly see-through goes, what is mostly
solid becomes solid, and the thin soft edge of the outline is kept. The hat,
the face and the feet are not touched. The grid is untouched,
so the table in js/mascot.js (SHEETS) still holds; cells where the whole
bird is doubled cannot be mended this way and are left out of its sequences.

Run once after build_mascot.py. Running it again changes next to nothing.
Needs numpy and Pillow. Build-time only; the game never runs it.
"""
import argparse
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

DIR = os.path.join('assets', 'swiftee-assets', 'spritesheets', 'winter')
CLIPS = ['wave_start', 'waving', 'wave_stop', 'happy_start', 'happy', 'happy_stop',
         'celebrate_start', 'celebrating', 'celebrate_stop']
SOLID = 0.78       # alpha at and over this is the bird itself
CELL = 512
WINGS = [(0, 170, 165, 376), (362, 170, 512, 352), (394, 352, 512, 380)]    # x0, y0, x1, y1 in a cell
EDGE = 5           # px: the outline's soft edge kept round the solid bird (odd)


def clean(im):
    a = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
    alpha = a[:, :, 3]
    solid = Image.fromarray(((alpha >= SOLID) * 255).astype(np.uint8))
    # specks go, then the true edge: only what touches the solid bird
    core = solid.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    soft = np.asarray(core.filter(ImageFilter.GaussianBlur(1.1))).astype(np.float32) / 255
    near = np.asarray(core.filter(ImageFilter.MaxFilter(EDGE))) > 0
    core = np.asarray(core) > 0
    out = np.where(core, np.maximum(alpha, soft), np.minimum(alpha, soft)) * near
    wings = np.zeros(alpha.shape, bool)
    for y in range(0, alpha.shape[0], CELL):
        for x in range(0, alpha.shape[1], CELL):
            for x0, y0, x1, y1 in WINGS:
                wings[y + y0:y + y1, x + x0:x + x1] = True
    a[:, :, 3] = np.where(wings, out, alpha)
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def one(job):
    clip, out = job
    name = 'swiftee_%s.webp' % clip
    path = os.path.join(out, name)
    clean(Image.open(os.path.join(DIR, name))).save(path, 'WEBP', quality=88, alpha_quality=100, method=4)
    return '%s %d KB' % (clip, os.path.getsize(path) // 1024)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=DIR)
    o = ap.parse_args()
    os.makedirs(o.out, exist_ok=True)
    with ProcessPoolExecutor(max_workers=4) as pool:
        for line in pool.map(one, [(c, o.out) for c in CLIPS]):
            print(line, flush=True)


if __name__ == '__main__':
    main()
