"""Lettura dei banchi pokeemerald del pacchetto Test: metatile, livelli e comportamenti.

Ogni metatile ha 8 tile 8x8: i primi 4 formano il livello basso, gli altri 4 il livello alto.
Il tipo di livello (attributi, bit 12-15) dice cosa passa sopra il giocatore:
0 = normale (il livello alto copre il giocatore), 1 = coperto (tutto sotto), 2 = diviso (alto sopra).
"""
from __future__ import annotations

import struct
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BANKS = ROOT / "assets/test/pacchetti/emerald/tileset/pokeemerald"
PRIMARY_TILES = 512
PRIMARY_PALS = 6


def read_pal(path: Path):
    lines = path.read_text().split()
    n = int(lines[2])
    return [tuple(int(v) for v in lines[3 + i * 3:6 + i * 3]) for i in range(n)]


@lru_cache(maxsize=None)
def _bank_raw(kind: str, key: str):
    folder = BANKS / kind / key
    tiles_img = Image.open(folder / "tiles.png")
    idx = np.asarray(tiles_img.convert("P") if tiles_img.mode == "P" else tiles_img)
    h, w = idx.shape
    tiles = idx.reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 8, 8)
    meta = np.frombuffer((folder / "metatiles.bin").read_bytes(), dtype="<u2").reshape(-1, 8)
    attrs = struct.unpack(f"<{len(meta)}H", (folder / "metatile_attributes.bin").read_bytes()[:len(meta) * 2])
    pals = {int(p.stem): read_pal(p) for p in sorted((folder / "palettes").glob("*.pal"))}
    return tiles, meta, attrs, pals


class Banks:
    """Coppia primario+secondario con ID nello spazio di Emerald (secondario da 512)."""

    def __init__(self, primary: str, secondary: str):
        self.primary, self.secondary = primary, secondary
        self.p = _bank_raw("primary", primary)
        self.s = _bank_raw("secondary", secondary)
        pals = [self.p[3][i] for i in range(PRIMARY_PALS)] + [self.s[3][i] for i in range(PRIMARY_PALS, 13)]
        while len(pals) < 16:
            pals.append(pals[0])
        self.palettes = np.array(pals, dtype=np.uint8)  # 16 x 16 x 3
        self._cache: dict = {}

    @property
    def ids(self):
        return list(range(len(self.p[1]))) + [512 + i for i in range(len(self.s[1]))]

    def _entry(self, mid: int):
        bank = self.p if mid < 512 else self.s
        return bank[1][mid % 512], bank[2][mid % 512]

    def behavior(self, mid: int) -> int:
        return self._entry(mid)[1] & 0xFF

    def layer_type(self, mid: int) -> int:
        return self._entry(mid)[1] >> 12

    def subtile(self, entry: int):
        index, hflip, vflip, pal = entry & 0x3FF, entry >> 10 & 1, entry >> 11 & 1, entry >> 12
        tiles = self.p[0] if index < PRIMARY_TILES else self.s[0]
        local = index if index < PRIMARY_TILES else index - PRIMARY_TILES
        t = tiles[local] if local < len(tiles) else np.zeros((8, 8), dtype=np.uint8)
        if hflip:
            t = t[:, ::-1]
        if vflip:
            t = t[::-1, :]
        rgb = self.palettes[pal][t]
        alpha = np.where(t == 0, 0, 255).astype(np.uint8)
        return np.dstack([rgb, alpha])

    def layer(self, mid: int, which: int) -> np.ndarray:
        """Livello 0 (basso) o 1 (alto) come RGBA 16x16."""
        key = (mid, which)
        if key not in self._cache:
            entries = self._entry(mid)[0][which * 4:which * 4 + 4]
            out = np.zeros((16, 16, 4), dtype=np.uint8)
            for k, e in enumerate(entries):
                y, x = (k // 2) * 8, (k % 2) * 8
                out[y:y + 8, x:x + 8] = self.subtile(int(e))
            self._cache[key] = out
        return self._cache[key]

    def full(self, mid: int) -> Image.Image:
        base = Image.new("RGBA", (16, 16), tuple(int(v) for v in self.palettes[0][0]) + (255,))
        base.alpha_composite(Image.fromarray(self.layer(mid, 0)))
        base.alpha_composite(Image.fromarray(self.layer(mid, 1)))
        return base

    def split(self, mid: int):
        """(sotto, sopra): immagini da mettere sotto e sopra il giocatore. `sopra` è None se vuoto."""
        lt = self.layer_type(mid)
        low, high = self.layer(mid, 0), self.layer(mid, 1)
        base = Image.new("RGBA", (16, 16), tuple(int(v) for v in self.palettes[0][0]) + (255,))
        base.alpha_composite(Image.fromarray(low))
        if lt == 1 or not high[..., 3].any():
            base.alpha_composite(Image.fromarray(high))
            return base, None
        return base, Image.fromarray(high)
