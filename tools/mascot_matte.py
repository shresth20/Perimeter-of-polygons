"""
mascot_matte.py -- cut the winter Swiftee out of its white sprite sheets
--------------------------------------------------------------------------
The winter sheets (assets/swiftee-assets/new spritesheets/*.png) are drawn
on plain white, with no transparency. This module lifts the bird off that
white and finds each frame on the sheet. tools/build_mascot.py uses it.

  matte(rgb)            -> straight RGBA (float 0..1): the bird, unmixed
                           from the white it was drawn on
  frames(rgba, n)       -> the n frames on the sheet, in reading order, each
                           cropped to the bird with a margin

How the white is taken away:
  1. The paper: pixels within a few levels of pure white that join up with
     the sheet's edge. The pompom and the scarf's snowflakes are white too,
     but they sit 6+ levels off pure white, or inside a coloured outline,
     so the fill stops at them.
  2. The rim: the few pixels round the bird where it was antialiased onto
     the paper. Each is unmixed against white, using the colour of the bird
     just inside it: alpha = (1 - P) / (1 - F) on F's strongest channel.
  3. The blur: the see-through wings of a fast flap, drawn as pale tinted
     smears on the paper. Pale, tinted pixels joined to the paper are
     unmixed the same way, against the nearest solid colour of the bird.
Needs numpy, scipy and Pillow. Build-time only; the game never runs it.
"""
import numpy as np
from scipy import ndimage as ndi

PAPER = 6 / 255          # a pixel this close to white, joined to the edge, is paper
RIM = 3                  # px of antialiased rim unmixed round the bird
SOLID = 110 / 255        # this far from white is solid colour for sure


def matte(rgb):
    p = rgb.astype(np.float32) / 255.0
    d = 1.0 - p.min(axis=2)                       # how far from white
    tint = p.max(axis=2) - p.min(axis=2)

    # 1. the paper, flooded in from the sheet's edge
    near = d <= PAPER
    lab, _ = ndi.label(near)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    paper = np.isin(lab, edge[edge > 0])

    # ...and the paper caught between a wing and the body: a white island
    # ringed by the bird's teal. (The other white islands are ringed by red,
    # black or the pompom: the snowflakes, the eye shines -- they stay.)
    isl = near & ~paper
    if isl.any():
        lab_i, k = ndi.label(isl)
        grown = ndi.grey_dilation(lab_i, size=(5, 5))
        ring = (grown > 0) & ~isl
        ids = np.arange(1, k + 1)
        mr = ndi.mean(p[:, :, 0], grown * ring, ids)
        mg = ndi.mean(p[:, :, 1], grown * ring, ids)
        mb = ndi.mean(p[:, :, 2], grown * ring, ids)
        teal = (mg - mr > 0.18) & (mb - mr > 0.1)
        # a small white fleck on the outline itself, touching the paper: the
        # eye shines and snowflakes sit inside the bird, and the pompom's
        # whites are ringed by the pompom's own pale grey (kept)
        size = ndi.sum(isl, lab_i, ids)
        touch = ndi.mean(paper.astype(np.float32), grown * ring, ids) > 0.3
        mn = np.minimum(np.minimum(mr, mg), mb)
        pale = (mn > 0.8) & (np.maximum(np.maximum(mr, mg), mb) - mn < 0.06)
        fleck = (size <= 25) & touch & ~pale
        paper |= np.isin(lab_i, ids[teal | fleck])

    fg = ~paper
    alpha = fg.astype(np.float32)

    # 3. the blur: pale, tinted, and joined to the paper through pale tinted pixels
    pale = fg & (d < 0.42) & (tint > 0.07)
    seed = pale & ndi.binary_dilation(paper, iterations=1)
    lab2, _ = ndi.label(pale)
    ghost = np.isin(lab2, np.unique(lab2[seed])[1:]) if seed.any() else np.zeros_like(pale)

    # the colour each unmixed pixel is taken to be, at full strength
    solid = fg & ~ghost & (d >= SOLID)
    interior = ndi.binary_erosion(fg, iterations=RIM) & ~ghost
    rim = fg & ~interior & ~ghost

    def unmix(mask, source):
        if not mask.any() or not source.any():
            return
        _, idx = ndi.distance_transform_edt(~source, return_indices=True)
        F = p[idx[0], idx[1]]                     # nearest source colour
        Fm = F[mask]
        Pm = p[mask]
        k = np.argmax(1.0 - Fm, axis=1)           # F's strongest channel
        rows = np.arange(len(k))
        den = np.maximum(1e-3, 1.0 - Fm[rows, k])
        a = np.clip((1.0 - Pm[rows, k]) / den, 0.0, 1.0)
        alpha[mask] = a
        # straight colour: P = aF + (1 - a) -> F' = (P - (1 - a)) / a
        safe = np.maximum(a, 1e-3)[:, None]
        col = np.clip((Pm - (1.0 - a)[:, None]) / safe, 0.0, 1.0)
        col[a < 0.02] = Fm[a < 0.02]
        p[mask] = col

    unmix(rim, interior if interior.any() else solid)
    unmix(ghost, solid if solid.any() else interior)
    alpha[paper] = 0.0

    # stray specks left on the paper, apart from any bird
    lab3, k3 = ndi.label(alpha > 0.25)
    if k3:
        sz = ndi.sum(np.ones_like(lab3), lab3, np.arange(1, k3 + 1))
        alpha[np.isin(lab3, np.arange(1, k3 + 1)[sz < 40])] = 0.0
    return np.dstack([p, alpha])


def frames(rgba, n, margin=6):
    """The frames on a sheet, in reading order (row by row, left to right)."""
    a = rgba[:, :, 3] > 0.05
    a = ndi.binary_dilation(a, iterations=8)       # a frame's parts (blur, feet) as one
    lab, k = ndi.label(a)
    sl = ndi.find_objects(lab)
    sizes = ndi.sum(np.ones_like(lab), lab, index=np.arange(1, k + 1))
    order = np.argsort(sizes)[::-1][:n]            # the n biggest blobs are the frames
    boxes = []
    for i in order:
        ys, xs = sl[i]
        boxes.append((ys.start, ys.stop, xs.start, xs.stop))
    if len(boxes) < n:
        raise SystemExit('found %d frames, expected %d' % (len(boxes), n))
    # reading order: rows first (by the box's middle), then across
    hs = np.median([b[1] - b[0] for b in boxes])
    boxes.sort(key=lambda b: (round(((b[0] + b[1]) / 2) / hs), b[2]))
    H, W = rgba.shape[:2]
    out = []
    for y0, y1, x0, x1 in boxes:
        y0, x0 = max(0, y0 - margin), max(0, x0 - margin)
        y1, x1 = min(H, y1 + margin), min(W, x1 + margin)
        f = rgba[y0:y1, x0:x1].copy()
        # keep only this frame's own pixels (a neighbour's wing tip can poke in)
        own = lab[y0:y1, x0:x1]
        lbl = np.bincount(own[own > 0]).argmax() if (own > 0).any() else 0
        f[own != lbl, 3] = 0.0
        out.append(f)
    return out
