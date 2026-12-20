"""Animazioni dei metatile EM del primario General: acqua, rive, cascate e fiori.

In Emerald alcune tile 8x8 del primario vengono riscritte a ogni passo dell'animazione
(src/tileset_anims.c): acqua dalla tile 432 (30 tile, 8 fotogrammi), riva sabbiosa da 464
(10 tile, 8 passi), cascata da 496 (6 tile, 4 fotogrammi), riva erbosa da 480 (10 tile,
4 fotogrammi), fiori da 508 (4 tile, sequenza 0-1-0-2). Ogni passo dura 16 fotogrammi
del GBA, cioè circa 267 ms.
"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
from PIL import Image

from metatile import BANKS, Banks

STEP_MS = 267
# nome cartella, prima tile, sequenza di fotogrammi
GENERAL = [
    ("water", 432, [0, 1, 2, 3, 4, 5, 6, 7]),
    ("sand_water_edge", 464, [0, 1, 2, 3, 4, 5, 6, 0]),
    ("land_water_edge", 480, [0, 1, 2, 3]),
    ("waterfall", 496, [0, 1, 2, 3]),
    ("flower", 508, [0, 1, 0, 2]),
]


@lru_cache(maxsize=None)
def _frames(name: str):
    folder = BANKS / "primary/general/anim" / name
    out = []
    for path in sorted(folder.glob("*.png"), key=lambda p: int(p.stem)):
        idx = np.asarray(Image.open(path))
        h, w = idx.shape
        out.append(idx.reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 8, 8))
    return out


def _slots():
    table = {}
    for name, first, seq in GENERAL:
        count = len(_frames(name)[0])
        for k in range(count):
            table[first + k] = (name, k)
    return table


SLOTS = _slots()


def animated(banks: Banks, mid: int) -> bool:
    if banks.primary != "general":
        return False
    entries = banks._entry(mid)[0]
    return any(int(e) & 0x3FF in SLOTS for e in entries)


def _render(banks: Banks, mid: int, step: int):
    """(sotto, sopra) del metatile al passo `step` dell'animazione."""
    entries = banks._entry(mid)[0]
    layers = []
    for which in (0, 1):
        img = np.zeros((16, 16, 4), dtype=np.uint8)
        for k, e in enumerate(entries[which * 4:which * 4 + 4]):
            e = int(e)
            index = e & 0x3FF
            if index in SLOTS:
                name, offset = SLOTS[index]
                seq = next(s for n, _, s in GENERAL if n == name)
                t = _frames(name)[seq[step % len(seq)]][offset]
                if e >> 10 & 1:
                    t = t[:, ::-1]
                if e >> 11 & 1:
                    t = t[::-1, :]
                rgb = banks.palettes[e >> 12][t]
                tile = np.dstack([rgb, np.where(t == 0, 0, 255).astype(np.uint8)])
            else:
                tile = banks.subtile(e)
            y, x = (k // 2) * 8, (k % 2) * 8
            img[y:y + 8, x:x + 8] = tile
        layers.append(img)
    lt = banks.layer_type(mid)
    base = Image.new("RGBA", (16, 16), tuple(int(v) for v in banks.palettes[0][0]) + (255,))
    base.alpha_composite(Image.fromarray(layers[0]))
    high = Image.fromarray(layers[1])
    if lt == 1 or not layers[1][..., 3].any():
        base.alpha_composite(high)
        return base, None
    return base, high


def frames(banks: Banks, mid: int):
    """Lista di passi (sotto, sopra) se il metatile è animato, altrimenti None."""
    if not animated(banks, mid):
        return None
    entries = banks._entry(mid)[0]
    lengths = {len(next(s for n, _, s in GENERAL if n == SLOTS[int(e) & 0x3FF][0]))
               for e in entries if int(e) & 0x3FF in SLOTS}
    total = math.lcm(*lengths)
    return [_render(banks, mid, step) for step in range(total)]
