"""Misure di una pianta di classi, per confrontare le mappe generate con i riferimenti.

- proporzioni delle classi (prato, alberi, erba alta, acqua...);
- frammentazione: quante macchie separate per classe ogni 100 celle e quanto sono grandi;
- larghezza tipica dei sentieri e spessore del bordo invalicabile;
- percorribilità: quota delle celle calpestabili raggiungibili dalla zona principale.

    python -B tools/gba-assets/valuta.py --riferimenti          # tabella per ambiente
    python -B tools/gba-assets/valuta.py pianta.json --come littleroot-town
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict, deque
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from classi import CLASSES, label  # noqa: E402
from metatile import Banks  # noqa: E402

DECODED = HERE.parents[1] / "local-data/riferimenti-mappe/emerald/decodifica"
INDEX = HERE.parents[1] / "local-data/riferimenti-mappe/emerald/indice.json"
WALK = {c for c, v in CLASSES.items() if v["passabile"]}
GROUPS = {  # classi raggruppate per le misure
    "prato": ".*", "erba": ",c", "sentiero": ":", "suolo": "gpts_", "alberi": "TB", "rocce": "^RoW",
    "acqua": "~w|", "salti": "v<>", "edifici": "HDS#X=",
}


def regions(grid: list[str], members: str):
    H, W = len(grid), len(grid[0])
    seen = np.zeros((H, W), bool)
    sizes = []
    for y in range(H):
        for x in range(W):
            if seen[y, x] or grid[y][x] not in members:
                continue
            n, todo = 0, deque([(y, x)])
            seen[y, x] = True
            while todo:
                cy, cx = todo.popleft()
                n += 1
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < H and 0 <= nx < W and not seen[ny, nx] and grid[ny][nx] in members:
                        seen[ny, nx] = True
                        todo.append((ny, nx))
            sizes.append(n)
    return sizes


def path_width(grid: list[str], members=":"):
    """Larghezza media dei sentieri: per ogni cella, la più corta fra estensione orizzontale e verticale."""
    H, W = len(grid), len(grid[0])
    widths = []
    for y in range(H):
        for x in range(W):
            if grid[y][x] not in members:
                continue
            a = b = 1
            while x - a >= 0 and grid[y][x - a] in members: a += 1
            l = a
            while x + b < W and grid[y][x + b] in members: b += 1
            horizontal = l + b - 1
            a = b = 1
            while y - a >= 0 and grid[y - a][x] in members: a += 1
            u = a
            while y + b < H and grid[y + b][x] in members: b += 1
            vertical = u + b - 1
            widths.append(min(horizontal, vertical))
    return float(np.median(widths)) if widths else 0.0


def border_closed(grid: list[str]):
    H, W = len(grid), len(grid[0])
    edge = [grid[y][x] for y in range(H) for x in range(W) if y in (0, H - 1) or x in (0, W - 1)]
    return sum(c not in WALK or c == "~" for c in edge) / len(edge)


def connected_share(grid: list[str]):
    sizes = regions(grid, "".join(c for c in WALK))
    return max(sizes) / sum(sizes) if sizes else 1.0


def measure(grid: list[str]) -> dict:
    H, W = len(grid), len(grid[0])
    n = H * W
    counts = Counter("".join(grid))
    out = {"area": n}
    for name, members in GROUPS.items():
        out[name] = round(sum(counts[c] for c in members) / n, 3)
    for name in ("erba", "alberi", "sentiero", "acqua"):
        sizes = regions(grid, GROUPS[name])
        big = [s for s in sizes if s >= 4]
        out[f"macchie_{name}_100"] = round(100 * len(sizes) / n, 2)
        out[f"briciole_{name}"] = round(sum(1 for s in sizes if s < 4) / max(1, len(sizes)), 2)
        out[f"macchia_{name}_media"] = round(float(np.mean(big)), 1) if big else 0
    out["larghezza_sentiero"] = path_width(grid)
    out["bordo_chiuso"] = round(border_closed(grid), 2)
    out["percorribile_connesso"] = round(connected_share(grid), 2)
    return out


def reference_grid(slug: str) -> list[str]:
    d = json.loads((DECODED / f"{slug}.json").read_text(encoding="utf-8"))
    b = Banks(d["primario"], d["secondario"])
    lut = {}
    rows = []
    for r in d["celle"]:
        row = []
        for v in r:
            if v not in lut:
                lut[v] = label(b, v) if v >= 0 else "H"
            row.append(lut[v])
        rows.append("".join(row))
    return rows


def compare(a: dict, b: dict) -> dict:
    keys = [k for k in a if k != "area" and isinstance(a[k], (int, float))]
    return {k: round(a[k] - b[k], 3) for k in keys}


def references_by_environment():
    idx = json.loads(INDEX.read_text(encoding="utf-8"))
    env = {e["slug"]: e.get("ambiente", "?") for e in idx}
    table = defaultdict(list)
    for f in sorted(DECODED.glob("*.json")):
        table[env.get(f.stem, "?")].append((f.stem, measure(reference_grid(f.stem))))
    return table


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pianta", nargs="?")
    ap.add_argument("--come", help="slug del riferimento da confrontare")
    ap.add_argument("--riferimenti", action="store_true")
    args = ap.parse_args()
    if args.riferimenti:
        for env, rows in sorted(references_by_environment().items()):
            print(f"== {env}")
            for slug, m in rows:
                print(slug, json.dumps({k: v for k, v in m.items() if v}, ensure_ascii=False))
        return
    from pianta import compile_plan
    plan = json.loads(Path(args.pianta).read_text(encoding="utf-8"))
    c = compile_plan(plan)
    m = measure(c.chars)
    print(json.dumps(m, ensure_ascii=False))
    if args.come:
        r = measure(reference_grid(args.come))
        print("riferimento", json.dumps(r, ensure_ascii=False))
        print("differenza", json.dumps(compare(m, r), ensure_ascii=False))


if __name__ == "__main__":
    main()
