"""Catalogo degli edifici EM: blocchi di metatile struttura/porta ricavati dai riferimenti.

Un edificio è un insieme compatto di metatile (case, centri, negozi, palestre): il compilatore
lo stampa intero, così tetti, facciate e porte restano coerenti. Il catalogo indica per ogni
secondario quali edifici sono disponibili, con misure e posizione delle porte.

    python -B tools/gba-assets/edifici.py        # rigenera edifici-em.json e i fogli di catalogo
"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from classi import label
from metatile import Banks

HERE = Path(__file__).resolve().parent
DECODED = HERE.parents[1] / "local-data/riferimenti-mappe/emerald/decodifica"
CATALOG = HERE / "edifici-em.json"
SHEETS = HERE.parents[1] / "local-data/catalogo-edifici"
BUILDING = set("HDS")


def components(grid: np.ndarray, chars: np.ndarray):
    H, W = grid.shape
    seen = np.zeros((H, W), bool)
    for y in range(H):
        for x in range(W):
            if seen[y, x] or chars[y, x] not in ("H", "D"):
                continue
            stack, cells = [(y, x)], []
            seen[y, x] = True
            while stack:
                cy, cx = stack.pop()
                cells.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < H and 0 <= nx < W and not seen[ny, nx] and chars[ny, nx] in ("H", "D"):
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            yield cells


def fill_holes(mask: np.ndarray) -> np.ndarray:
    """Include le celle racchiuse dall'edificio (comignoli, insegne con un'altra classe)."""
    h, w = mask.shape
    outside = np.zeros_like(mask)
    stack = [(y, x) for y in range(h) for x in range(w) if (y in (0, h - 1) or x in (0, w - 1)) and not mask[y, x]]
    for y, x in stack:
        outside[y, x] = True
    while stack:
        y, x = stack.pop()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not mask[ny, nx] and not outside[ny, nx]:
                outside[ny, nx] = True
                stack.append((ny, nx))
    return ~outside


def build():
    by_bank = defaultdict(dict)
    for f in sorted(DECODED.glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        banks = Banks(d["primario"], d["secondario"])
        grid = np.array(d["celle"])
        chars = np.vectorize(lambda v: label(banks, int(v)) if v >= 0 else "?")(grid)
        H, W = grid.shape
        for cells in components(grid, chars):
            ys, xs = zip(*cells)
            y0, y1, x0, x1 = min(ys), max(ys), min(xs), max(xs)
            w, h = x1 - x0 + 1, y1 - y0 + 1
            # niente pezzi tagliati dal bordo, niente frammenti o complessi troppo grandi
            if y0 == 0 or x0 == 0 or y1 == H - 1 or x1 == W - 1 or len(cells) < 4 or w > 14 or h > 12:
                continue
            doors = [(x - x0, y - y0) for y, x in cells if chars[y, x] == "D"]
            if not doors:
                continue
            mask = np.zeros((h, w), bool)
            for y, x in cells:
                mask[y - y0, x - x0] = True
            mask = fill_holes(mask)
            tiles = np.where(mask, grid[y0:y1 + 1, x0:x1 + 1], -1)
            uses_secondary = bool((tiles >= 512).any())
            key = d["secondario"] if uses_secondary else d["primario"]
            sig = tiles.tobytes()
            entry = by_bank[(d["primario"], key)].setdefault(sig, {
                "larghezza": w, "altezza": h, "porte": doors, "tile": tiles.tolist(), "fonti": []})
            entry["fonti"].append(d["slug"])
    catalog = {}
    for (primary, key), items in sorted(by_bank.items()):
        named = {}
        for n, item in enumerate(sorted(items.values(), key=lambda e: (-len(e["fonti"]), e["altezza"], e["larghezza"]))):
            name = f"{key.replace('_', '-')}-{chr(97 + n) if n < 26 else n}"
            named[name] = {k: item[k] for k in ("larghezza", "altezza", "porte", "tile")} | {"usi": len(item["fonti"])}
        catalog[f"{primary}+{key}" if key != primary else primary] = named
    CATALOG.write_text(json.dumps(catalog, separators=(",", ":")), encoding="utf-8")
    return catalog


def sheet(catalog, group: str, secondary: str, out: Path):
    primary = group.split("+")[0]
    banks = Banks(primary, secondary)
    items = list(catalog[group].items())
    S = 2
    cell_w = max(i["larghezza"] for _, i in items) * 16 * S + 12
    cell_h = max(i["altezza"] for _, i in items) * 16 * S + 26
    cols = max(1, min(len(items), 1600 // cell_w))
    rows = (len(items) + cols - 1) // cols
    img = Image.new("RGB", (cols * cell_w, rows * cell_h), "#1c1c1c")
    draw = ImageDraw.Draw(img)
    for k, (name, item) in enumerate(items):
        ox, oy = k % cols * cell_w, k // cols * cell_h
        draw.text((ox + 4, oy + 4), f"{name} {item['larghezza']}x{item['altezza']} porte {item['porte']}", fill="#ffe060")
        for y, row in enumerate(item["tile"]):
            for x, t in enumerate(row):
                if t >= 0:
                    img.paste(banks.full(t).convert("RGB").resize((16 * S, 16 * S), Image.NEAREST),
                              (ox + 4 + x * 16 * S, oy + 20 + y * 16 * S))
    img.save(out)


if __name__ == "__main__":
    cat = build()
    SHEETS.mkdir(parents=True, exist_ok=True)
    for group, items in cat.items():
        print(group, len(items), sorted({f"{i['larghezza']}x{i['altezza']}" for i in items.values()}))
        secondary = group.split("+")[1] if "+" in group else "petalburg"
        sheet(cat, group, secondary, SHEETS / f"{group.replace('+', '-')}.png")
