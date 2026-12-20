"""Decodifica le piante di riferimento Emerald in ID di metatile e ne ricava le regole di raccordo.

Le immagini in local-data/riferimenti-mappe/emerald/mappe sono render 1:1 dei banchi
pokeemerald del pacchetto Test: ogni cella da 16x16 corrisponde a un metatile di
primary/<p> (ID 0-511) o secondary/<s> (ID 512+). La decodifica resta in local-data
(materiale di studio). Nel repository finisce solo la statistica dei vicini, in
regole-metatile.json: quali metatile stanno accanto a quali, mai una pianta.

    python -B tools/gba-assets/riferimenti.py            # decodifica + regole
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BANKS = ROOT / "assets/test/pacchetti/emerald/tileset/pokeemerald"
REF = ROOT / "local-data/riferimenti-mappe/emerald"
DECODED = REF / "decodifica"
RULES = Path(__file__).with_name("regole-metatile.json")


def snake(name: str) -> str:
    name = name.removeprefix("gTileset_")
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


_cache: dict[str, np.ndarray] = {}


def bank(kind: str, key: str) -> np.ndarray:
    path = f"{kind}/{key}"
    if path not in _cache:
        im = np.asarray(Image.open(BANKS / kind / key / "metatiles.png").convert("RGBA")).astype(np.int16)
        h = im.shape[0] // 16
        _cache[path] = im.reshape(h, 16, 16, 16, 4).transpose(0, 2, 1, 3, 4).reshape(-1, 16, 16, 4)
    return _cache[path]


def decode(image: Path, primary: str, secondary: str):
    p, s = bank("primary", primary), bank("secondary", secondary)
    tiles = np.concatenate([p, s])[..., :3]
    ids = np.array(list(range(len(p))) + [512 + i for i in range(len(s))])
    exact = {}
    for i in range(len(tiles) - 1, -1, -1):  # a parità di pixel vince l'ID più basso
        exact[tiles[i].tobytes()] = int(ids[i])
    ref = np.asarray(Image.open(image).convert("RGB")).astype(np.int16)
    H, W = ref.shape[0] // 16, ref.shape[1] // 16
    grid, err = [], []
    flat = tiles.reshape(len(tiles), -1).astype(np.int32)
    for y in range(H):
        row = []
        for x in range(W):
            cell = ref[y * 16:y * 16 + 16, x * 16:x * 16 + 16]
            hit = exact.get(cell.tobytes())
            if hit is not None:
                row.append(hit); err.append(0.0)
                continue
            d = np.abs(flat - cell.reshape(-1).astype(np.int32)).sum(1)
            k = int(d.argmin())
            e = d[k] / 768
            # Celle con sprite o animazioni: tieni l'ID solo se l'errore è piccolo.
            row.append(int(ids[k]) if e < 12 else -1); err.append(float(e))
        grid.append(row)
    return grid, np.array(err)


def entries():
    data = json.loads((REF / "indice.json").read_text(encoding="utf-8"))
    for e in data:
        if not e.get("file") or not e.get("secondario"):
            continue
        yield e, snake(e["primario"]), snake(e["secondario"])


def main():
    DECODED.mkdir(exist_ok=True)
    pairs: dict[str, Counter] = defaultdict(Counter)
    freq: dict[str, Counter] = defaultdict(Counter)
    report = []
    for e, prim, sec in entries():
        try:
            grid, err = decode(REF / e["file"], prim, sec)
        except FileNotFoundError as exc:
            report.append((e["slug"], "manca banco", str(exc)))
            continue
        exact = float((err == 0).mean())
        unknown = sum(v == -1 for r in grid for v in r)
        report.append((e["slug"], f"{exact:.3f}", unknown))
        (DECODED / f"{e['slug']}.json").write_text(json.dumps(
            {"slug": e["slug"], "ambiente": e.get("ambiente"), "primario": prim, "secondario": sec,
             "larghezza": len(grid[0]), "altezza": len(grid), "celle": grid}), encoding="utf-8")
        key = f"{prim}+{sec}"
        H, W = len(grid), len(grid[0])
        for y in range(H):
            for x in range(W):
                a = grid[y][x]
                if a < 0:
                    continue
                freq[key][a] += 1
                if x + 1 < W and grid[y][x + 1] >= 0:
                    pairs[key][f"{a}>{grid[y][x + 1]}"] += 1
                if y + 1 < H and grid[y + 1][x] >= 0:
                    pairs[key][f"{a}v{grid[y + 1][x]}"] += 1
    RULES.write_text(json.dumps({
        "nota": "Coppie di metatile adiacenti osservate nei riferimenti: a>b (b a destra di a), avb (b sotto a).",
        "banchi": {k: {"frequenze": dict(freq[k].most_common()), "coppie": dict(pairs[k])} for k in sorted(freq)},
    }, separators=(",", ":")), encoding="utf-8")
    for r in report:
        print(*r)


if __name__ == "__main__":
    sys.exit(main())
