#!/usr/bin/env python3
"""
fade_board_decor.py -- the board face's corner decorations, made fainter
---------------------------------------------------------------------------
Run from the game folder:
    python3 tools/fade_board_decor.py SRC.webp OUT.webp [strength]
Needs Python 3 with numpy and scipy, and ffmpeg (with libwebp) on the PATH.

The board's cream face (assets/images/welcome/board-face.webp) has its
decorations painted in: a snowflake and two dots in each top corner, the
little trees and hills along the bottom. They are kept, only fainter, so
the lesson on the board stands out over them (LXD feedback: "the
highlighted marks should have a lower opacity").

How: the face with no decorations on it is worked out first -- every pixel
that stands out from the smooth wash round it is marked as decoration, and
the marked pixels are filled in from the unmarked ones near them (a
normalised blur, wider where a mark is big). Each decoration pixel is then
moved `strength` of the way back towards that clean face: 0 leaves the
picture as it was, 1 takes the decorations off altogether. The face's own
soft gradient is untouched, and so is every pixel that is not decoration.

Run it on the ORIGINAL face, not on its own output (that would fade the
decorations twice): the original is in git, e.g.
    git show 5ec3377:assets/images/welcome/board-face.webp > /tmp/face.webp
This script is never needed to play; its output is committed.
"""
import os
import subprocess
import sys

import numpy as np
from scipy import ndimage as ndi

STRENGTH = 0.55       # how far each decoration pixel goes towards the clean face


def decode(path):
    probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0',
                            '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path],
                           check=True, capture_output=True, text=True).stdout.strip().split(',')
    w, h = int(probe[0]), int(probe[1])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float64)


def encode(img, path):
    h, w, _ = img.shape
    data = np.clip(np.round(img), 0, 255).astype(np.uint8).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                    '-s', '%dx%d' % (w, h), '-i', '-', '-c:v', 'libwebp', '-quality', '90',
                    '-compression_level', '6', path], input=data, check=True)


def luma(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def blur(a, s):
    return ndi.gaussian_filter(a, sigma=(s, s, 0) if a.ndim == 3 else s, mode='nearest')


def fill(img, keep, sigmas=(18, 45, 120)):
    """The picture where keep == 0 filled in from the kept pixels round it:
    a normalised blur, the narrowest that reaches each pixel."""
    out = img.copy()
    done = keep > 0.5
    for s in sigmas:
        w = blur(keep, s)
        est = blur(img * keep[..., None], s) / np.maximum(w, 1e-6)[..., None]
        take = (~done) & (w > 0.02)
        out[take] = est[take]
        done |= take
    return out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    src, dst = sys.argv[1], sys.argv[2]
    strength = float(sys.argv[3]) if len(sys.argv) > 3 else STRENGTH
    img = decode(src)
    lum = luma(img)
    sat = img.max(axis=2) - img.min(axis=2)

    # 1. a first guess at the clean face: a wide blur
    ref = blur(img, 30)
    # 2. decoration: darker, or warmer, than the wash round it
    def marks(ref):
        rl = luma(ref)
        rs = ref.max(axis=2) - ref.min(axis=2)
        m = ((rl - lum) > 2.2) | ((sat - rs) > 3.0)
        m = ndi.binary_opening(m, iterations=1)
        return ndi.binary_dilation(m, iterations=4)
    m = marks(ref)
    # 3. the clean face from the rest, then the marks again against it
    clean = fill(img, (~m).astype(np.float64))
    m = marks(blur(clean, 6))
    clean = blur(fill(img, (~m).astype(np.float64)), 3)

    # 4. each decoration pixel moved towards the clean face; a feathered
    #    edge, so no outline is left where the fade stops
    k = np.clip(ndi.gaussian_filter(m.astype(np.float64), 2.0) * 1.4, 0, 1)[..., None]
    out = img - k * strength * (img - clean)
    encode(out, dst)
    print('  %s: %d x %d, %.1f%% of it decoration, faded %.0f%%, %.1f KB' % (
        os.path.basename(dst), img.shape[1], img.shape[0], m.mean() * 100, strength * 100,
        os.path.getsize(dst) / 1024))


if __name__ == '__main__':
    main()
