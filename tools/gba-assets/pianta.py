"""Compila una pianta di classi in una mappa Tiled con i metatile Emerald.

La pianta è un JSON scritto a mano (o da Claude) che descrive COSA c'è in ogni cella; il
compilatore sceglie QUALI metatile usare con i raccordi imparati dai riferimenti
(sintesi.py) e stampa gli edifici del catalogo (edifici-em.json).

    {
      "nome": "Borgo del Ginepro",
      "primario": "general", "secondario": "petalburg",
      "pianta": ["TTTTTTTT..TTTTTTTT", "T................T", ...],
      "edifici": [{"tipo": "petalburg-d", "x": 3, "y": 4, "nome": "casa-ovest"}]
    }

Classi della pianta (un carattere per cella): vedi classi-metatile.json o `--classi`.

    python -B tools/gba-assets/pianta.py pianta.json --png anteprima.png [--tmj mappa.tmj]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, deque
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from classi import CLASSES, label, passable  # noqa: E402
from metatile import BANKS, Banks  # noqa: E402
from sintesi import Model  # noqa: E402

TILE = 16
CATALOG = json.loads((HERE / "edifici-em.json").read_text(encoding="utf-8"))
ATLAS_DIR = BANKS / "contrade"
WALK = {c for c, v in CLASSES.items() if v["passabile"]}
_models: dict[tuple[str, str], Model] = {}


def model(primary: str, secondary: str) -> Model:
    key = (primary, secondary)
    if key not in _models:
        _models[key] = Model(primary, secondary)
    return _models[key]


def buildings_for(primary: str, secondary: str) -> dict:
    out = dict(CATALOG.get(primary, {}))
    out.update(CATALOG.get(f"{primary}+{secondary}", {}))
    return out


class Compiled:
    def __init__(self, plan: dict, tiles: np.ndarray, chars: list[str], doors: list, banks: Banks, report: dict):
        self.plan, self.tiles, self.chars, self.doors, self.banks, self.report = plan, tiles, chars, doors, banks, report

    @property
    def size(self):
        return self.tiles.shape[1], self.tiles.shape[0]


def compile_plan(plan: dict, seed: int = 0) -> Compiled:
    primary, secondary = plan.get("primario", "general"), plan["secondario"]
    rows = [list(r) for r in plan["pianta"]]
    H, W = len(rows), max(len(r) for r in rows)
    problems = []
    for y, r in enumerate(rows):
        if len(r) != W:
            problems.append(f"riga {y}: {len(r)} celle invece di {W}")
            r.extend("." * (W - len(r)))
        for x, c in enumerate(r):
            if c not in CLASSES:
                problems.append(f"cella {x},{y}: classe sconosciuta {c!r}, uso prato")
                r[x] = "."
    m = model(primary, secondary)
    catalog = buildings_for(primary, secondary)
    fixed, doors = {}, []
    # i blocchi sono rettangoli di metatile copiati da un riferimento (edifici tagliati dal bordo,
    # strutture fuori catalogo): si stampano come gli edifici, le porte sono le celle D
    items = [(b, catalog.get(b["tipo"])) for b in plan.get("edifici", [])]
    for k, b in enumerate(plan.get("blocchi", [])):
        tiles = b["tile"]
        porte = [[dx, dy] for dy, row in enumerate(tiles) for dx, t in enumerate(row)
                 if t >= 0 and label(m.banks, t) == "D"]
        items.append(({"tipo": f"blocco-{k}", "x": b["x"], "y": b["y"], "nome": b.get("nome", f"blocco-{k}")},
                      {"tile": tiles, "porte": porte}))
    for b, item in items:
        if not item:
            problems.append(f"edificio sconosciuto {b['tipo']}")
            continue
        bx, by = b["x"], b["y"]
        for dy, row in enumerate(item["tile"]):
            for dx, t in enumerate(row):
                x, y = bx + dx, by + dy
                if t < 0:
                    continue
                if not (0 <= x < W and 0 <= y < H):
                    problems.append(f"{b['tipo']} esce dalla mappa in {x},{y}")
                    continue
                if (y, x) in fixed:
                    problems.append(f"{b['tipo']} si sovrappone a un altro edificio in {x},{y}")
                fixed[y, x] = t
                rows[y][x] = label(m.banks, t)
        for dx, dy in item["porte"]:
            doors.append({"edificio": b.get("nome", b["tipo"]), "x": bx + dx, "y": by + dy,
                          "fuori": [bx + dx, by + dy + 1], **({"verso": b["verso"]} if "verso" in b else {})})
    stray = [(x, y) for y in range(H) for x in range(W) if rows[y][x] in "HD" and (y, x) not in fixed]
    if stray:
        problems.append(f"{len(stray)} celle H/D senza edificio diventano prato (es. {stray[0][0]},{stray[0][1]}): "
                        "gli edifici si mettono in 'edifici'")
        for x, y in stray:
            rows[y][x] = "."
    tiles, final = m.synthesize(["".join(r) for r in rows], fixed, seed=seed)
    bad, total = m.invalid_pairs(tiles, skip=frozenset(fixed))
    chars = [[label(m.banks, int(t)) if t >= 0 else final[y][x] for x, t in enumerate(row)] for y, row in enumerate(tiles)]
    report = {"dimensioni": f"{W}x{H}", "raccordi_non_visti": len(bad), "raccordi_totali": total,
              "qualita_raccordi": round(1 - len(bad) / max(1, total), 4), "problemi": problems,
              "porte": doors, "celle_cambiate": sum(final[y][x] != plan["pianta"][y][x]
                                                    for y in range(H) for x in range(min(W, len(plan["pianta"][y]))))}
    c = Compiled(plan, tiles, ["".join(r) for r in chars], doors, m.banks, report)
    c.fixed = frozenset(fixed)
    report["isolati"] = unreachable(c)
    return c


# ---------------------------------------------------------------------- piante dai riferimenti
REF_DIR = HERE.parents[1] / "local-data/riferimenti-mappe/emerald"


def reference_list() -> list[dict]:
    """Riferimenti decodificati: slug, nome, ambiente, banchi e misure."""
    index = {e["slug"]: e for e in json.loads((REF_DIR / "indice.json").read_text(encoding="utf-8"))}
    out = []
    for f in sorted((REF_DIR / "decodifica").glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        e = index.get(d["slug"], {})
        out.append({"slug": d["slug"], "nome": e.get("name", d["slug"]), "ambiente": e.get("ambiente", "?"),
                    "primario": d["primario"], "secondario": d["secondario"],
                    "dimensioni": f"{d['larghezza']}x{d['altezza']}"})
    return out


def _exits(rows: list[str]) -> list[dict]:
    """Aperture calpestabili sul bordo: una uscita per ogni tratto continuo."""
    H, W = len(rows), len(rows[0])
    sides = {"nord": [(x, 0) for x in range(W)], "sud": [(x, H - 1) for x in range(W)],
             "ovest": [(0, y) for y in range(H)], "est": [(W - 1, y) for y in range(H)]}
    out = []
    for side, cells in sides.items():
        run, n = [], 0
        for x, y in cells + [(-1, -1)]:
            if x >= 0 and rows[y][x] in WALK and rows[y][x] != "~":
                run.append((x, y))
                continue
            if len(run) >= 2:
                n += 1
                mx, my = run[len(run) // 2]
                out.append({"nome": f"{side}-{n}", "x": mx, "y": my, "larghezza": len(run)})
            run = []
    return out


def reference_plan(slug: str) -> dict:
    """Pianta di classi di un riferimento (classi, edifici del catalogo, blocchi, uscite): solo per self_test."""
    d = json.loads((REF_DIR / "decodifica" / f"{slug}.json").read_text(encoding="utf-8"))
    primary, secondary = d["primario"], d["secondario"]
    banks = Banks(primary, secondary)
    grid = np.array(d["celle"])
    H, W = grid.shape
    rows = [[label(banks, int(v)) if v >= 0 else "?" for v in r] for r in grid]
    taken = np.zeros((H, W), bool)
    buildings = []
    catalog = sorted(buildings_for(primary, secondary).items(),
                     key=lambda kv: -sum(t >= 0 for r in kv[1]["tile"] for t in r))
    for name, item in catalog:
        t = np.array(item["tile"])
        h, w = t.shape
        mask = t >= 0
        for y in range(H - h + 1):
            for x in range(W - w + 1):
                if taken[y:y + h, x:x + w][mask].any():
                    continue
                if (grid[y:y + h, x:x + w][mask] == t[mask]).all():
                    taken[y:y + h, x:x + w] |= mask
                    buildings.append({"tipo": name, "x": x, "y": y})
    # strutture fuori catalogo: componenti di celle edificio non coperte
    blocks, seen = [], np.zeros((H, W), bool)
    for y in range(H):
        for x in range(W):
            if seen[y, x] or taken[y, x] or rows[y][x] not in "HD" or grid[y, x] < 0:
                continue
            cells, todo = [], [(y, x)]
            seen[y, x] = True
            while todo:
                cy, cx = todo.pop()
                cells.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < H and 0 <= nx < W and not seen[ny, nx] and not taken[ny, nx] \
                            and rows[ny][nx] in "HD" and grid[ny, nx] >= 0:
                        seen[ny, nx] = True
                        todo.append((ny, nx))
            ys, xs = zip(*cells)
            y0, x0 = min(ys), min(xs)
            tiles = [[-1] * (max(xs) - x0 + 1) for _ in range(max(ys) - y0 + 1)]
            for cy, cx in cells:
                tiles[cy - y0][cx - x0] = int(grid[cy, cx])
                taken[cy, cx] = True
            blocks.append({"x": x0, "y": y0, "tile": tiles})
    # celle con sprite o animazioni: classe più comune fra i vicini
    for y in range(H):
        for x in range(W):
            if rows[y][x] == "?" or (rows[y][x] in "HD" and not taken[y, x]):
                near = Counter(rows[yy][xx] for yy in range(max(0, y - 1), min(H, y + 2))
                               for xx in range(max(0, x - 1), min(W, x + 2)) if rows[yy][xx] not in "?HD")
                rows[y][x] = near.most_common(1)[0][0] if near else "."
            if taken[y, x]:
                rows[y][x] = "H"
    plan_rows = ["".join(r) for r in rows]
    return {"nome": d["slug"], "riferimento": slug, "primario": primary, "secondario": secondary,
            "pianta": plan_rows, "edifici": buildings, "blocchi": blocks, "uscite": _exits(plan_rows)}


def self_test(slug: str, seed: int = 0) -> dict:
    """Prova del compilatore: ricostruisce un riferimento dalle sue classi e conta i tile identici.

    Serve a controllare che la scelta dei metatile (raccordi, chiome, rupi) sia corretta; la pianta
    del riferimento non va usata per le mappe del gioco, che hanno una disposizione originale.
    """
    plan = reference_plan(slug)
    c = compile_plan(plan, seed=seed)
    ref = np.array(json.loads((REF_DIR / "decodifica" / f"{slug}.json").read_text(encoding="utf-8"))["celle"])
    free = ref >= 0
    for y, x in c.fixed:
        free[y, x] = False
    same = int(((c.tiles == ref) & free).sum())
    return {"riferimento": slug, "tile_identici": round(same / max(1, int(free.sum())), 3),
            "qualita_raccordi": c.report["qualita_raccordi"], "_compilata": c, "_ref": np.where(ref >= 0, ref, 0)}


def walkable(c: Compiled, x: int, y: int) -> bool:
    return c.chars[y][x] in WALK


def unreachable(c: Compiled) -> list:
    """Porte e uscite che non si raggiungono a piedi dalla prima uscita (o dalla prima porta)."""
    W, H = c.size
    targets = [(d["fuori"][0], d["fuori"][1], f"porta {d['edificio']}") for d in c.doors]
    targets += [(u["x"], u["y"], f"uscita {u.get('nome', '')}") for u in c.plan.get("uscite", [])]
    targets = [t for t in targets if 0 <= t[0] < W and 0 <= t[1] < H]
    if not targets:
        return []
    start = targets[0][:2]
    seen = {start}
    todo = deque([start])
    while todo:
        x, y = todo.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and walkable(c, nx, ny):
                seen.add((nx, ny))
                todo.append((nx, ny))
    return [name for x, y, name in targets if (x, y) not in seen or not walkable(c, x, y)]


# ---------------------------------------------------------------------- uscita grafica e Tiled
def render(c: Compiled, scale: int = 1, marks: bool = False) -> Image.Image:
    W, H = c.size
    img = Image.new("RGBA", (W * TILE, H * TILE))
    for (y, x), t in np.ndenumerate(c.tiles):
        if t >= 0:
            img.paste(c.banks.full(int(t)), (x * TILE, y * TILE))
    if marks:
        from PIL import ImageDraw
        d = ImageDraw.Draw(img)
        for (y, x), kind in model(c.banks.primary, c.banks.secondary).invalid_pairs(c.tiles, c.fixed)[0]:
            if kind == "h":
                d.line([(x * TILE + 15, y * TILE + 2), (x * TILE + 15, y * TILE + 13)], fill=(255, 0, 0), width=2)
            else:
                d.line([(x * TILE + 2, y * TILE + 15), (x * TILE + 13, y * TILE + 15)], fill=(255, 0, 0), width=2)
    if scale != 1:
        img = img.resize((W * TILE * scale, H * TILE * scale), Image.NEAREST)
    return img


class Atlas:
    """Atlante completo di una coppia di banchi: ID stabili per tutte le mappe che la usano."""

    COLUMNS = 32

    def __init__(self, primary: str, secondary: str, lazy: bool = False):
        # lazy è accettato per compatibilità: l'atlante si costruisce comunque per intero,
        # perché gli ID devono restare stabili fra tutte le mappe della coppia di banchi
        self.banks = Banks(primary, secondary)
        self.name = f"em-{primary}-{secondary.replace('_', '-')}"
        self.overlays: dict[int, int] = {}
        self.images, self.defs = [Image.new("RGBA", (16, 16))], [self._props("collisione", "Strato logico")]
        self.low, self.high = {}, {}
        for mid in self.banks.ids:
            low, high = self.banks.split(mid)
            cls = label(self.banks, mid)
            origin = f"{self.banks.primary if mid < 512 else self.banks.secondary}/{mid}"
            self.low[mid] = self._add(low, self._props(CLASSES[cls]["nome"], origin, CLASSES[cls].get("comportamento")))
            if high is not None:
                self.high[mid] = self._add(high, self._props(CLASSES[cls]["nome"] + "-sopra", origin))

    def overlay(self, mid: int) -> int:
        """Gid del metatile intero (sotto + sopra) da posare sullo strato Dettagli, es. un cartello."""
        if mid not in self.overlays:
            cls = label(self.banks, mid)
            origin = f"{self.banks.primary if mid < 512 else self.banks.secondary}/{mid}"
            self.overlays[mid] = self._add(self.banks.full(mid), self._props(CLASSES[cls]["nome"] + "-decoro", origin))
        return self.overlays[mid]

    @staticmethod
    def _props(element, origin, behavior=None):
        p = [{"name": "Elemento", "type": "string", "value": element},
             {"name": "origine-em", "type": "string", "value": origin}]
        if behavior:
            p.append({"name": "comportamento", "type": "string", "value": behavior})
        return p

    def _add(self, image, props):
        self.images.append(image)
        self.defs.append(props)
        return len(self.images)  # gid con firstgid=1

    def save(self, folder: Path | None = None):
        folder = Path(folder) if folder else ATLAS_DIR
        folder.mkdir(parents=True, exist_ok=True)
        rows = -(-len(self.images) // self.COLUMNS)
        sheet = Image.new("RGBA", (self.COLUMNS * TILE, rows * TILE))
        for i, im in enumerate(self.images):
            sheet.paste(im, (i % self.COLUMNS * TILE, i // self.COLUMNS * TILE))
        sheet.save(folder / f"{self.name}.png", optimize=True)
        doc = {"type": "tileset", "version": "1.10", "name": f"EM · {self.banks.primary} + {self.banks.secondary}",
               "tilewidth": TILE, "tileheight": TILE, "image": f"{self.name}.png", "imagewidth": sheet.width,
               "imageheight": sheet.height, "columns": self.COLUMNS, "tilecount": len(self.images), "margin": 0,
               "spacing": 0, "tiles": [{"id": i, "properties": p} for i, p in enumerate(self.defs)],
               "properties": [{"name": "banco_primario", "type": "string", "value": self.banks.primary},
                              {"name": "banco_secondario", "type": "string", "value": self.banks.secondary}]}
        (folder / f"{self.name}.tsj").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def border_rect(c: Compiled):
    """Un blocco 2x2 di albero intero da usare come bordo fuori mappa."""
    W, H = c.size
    for y in range(H - 1):
        for x in range(W - 1):
            if all(c.chars[y + dy][x + dx] == "T" for dy in (0, 1) for dx in (0, 1)):
                t = c.tiles
                if (int(t[y, x]), int(t[y, x + 1]), int(t[y + 1, x]), int(t[y + 1, x + 1])) == (468, 469, 476, 477):
                    return f"{x},{y},2,2"
    return None


def layers(c: Compiled, atlas: Atlas, detail: dict | None = None):
    W, H = c.size
    detail = detail or {}
    low, mid, high, coll = [], [], [], []
    for y in range(H):
        for x in range(W):
            t = int(c.tiles[y, x])
            low.append(atlas.low.get(t, 0))
            high.append(atlas.high.get(t, 0))
            mid.append(detail.get((x, y), 0))
            ch = c.chars[y][x]
            coll.append(1 if ((not passable(ch) and ch != "~") or (x, y) in detail) else 0)
    return low, mid, high, coll


def to_tmj(c: Compiled, atlas: Atlas, atlas_source: str, properties: list | None = None, objects: list | None = None,
           detail: dict | None = None):
    """Mappa Tiled; `detail` = {(x, y): gid} posa decori (cartelli) sullo strato Dettagli e li rende solidi."""
    W, H = c.size
    low, mid, high, coll = layers(c, atlas, detail)

    def layer(i, name, data, visible=True):
        return {"id": i, "name": name, "type": "tilelayer", "x": 0, "y": 0, "width": W, "height": H,
                "opacity": 1, "visible": visible, "data": data}
    objects = objects or []
    props = list(properties or [])
    border = border_rect(c)
    if border and not any(p["name"] == "bordo" for p in props):
        props.append({"name": "bordo", "type": "string", "value": border})
    return {"type": "map", "version": "1.10", "orientation": "orthogonal", "renderorder": "right-down",
            "width": W, "height": H, "tilewidth": TILE, "tileheight": TILE, "infinite": False,
            "backgroundcolor": "#73c5a4", "nextlayerid": 6, "nextobjectid": len(objects) + 1, "properties": props,
            "layers": [layer(1, "Terreno", low), layer(2, "Dettagli", mid),
                       {"id": 3, "name": "Personaggi ed eventi", "type": "objectgroup", "visible": True, "opacity": 1,
                        "x": 0, "y": 0, "objects": objects},
                       layer(4, "Chiome e tetti", high), layer(5, "Collisioni", coll, False)],
            "tilesets": [{"firstgid": 1, "source": atlas_source}]}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pianta", nargs="?")
    ap.add_argument("--png", help="anteprima PNG")
    ap.add_argument("--scala", type=int, default=1)
    ap.add_argument("--seme", type=int, default=0)
    ap.add_argument("--segni", action="store_true", help="segna in rosso i raccordi mai visti nei riferimenti")
    ap.add_argument("--classi", action="store_true", help="elenca le classi della pianta")
    ap.add_argument("--edifici", help="elenca gli edifici disponibili per un secondario (es. petalburg)")
    ap.add_argument("--riferimenti", action="store_true", help="elenca le mappe di riferimento")
    ap.add_argument("--prova", metavar="SLUG", help="prova del compilatore: ricostruisce un riferimento dalle sue classi")
    args = ap.parse_args()
    if args.riferimenti:
        for r in reference_list():
            print(f"{r['slug']:32s} {r['dimensioni']:>7s}  {r['secondario']:28s} {r['ambiente']}  ({r['nome']})")
        return
    if args.prova:
        r = self_test(args.prova, args.seme)
        if args.png:
            c = r["_compilata"]
            a = render(c, args.scala, args.segni)
            b = render(Compiled(c.plan, r["_ref"], c.chars, [], c.banks, {}), args.scala)
            both = Image.new("RGBA", (a.width * 2 + 8, a.height), (30, 30, 30, 255))
            both.paste(a, (0, 0))
            both.paste(b, (a.width + 8, 0))
            both.save(args.png)
        print(json.dumps({k: v for k, v in r.items() if not k.startswith("_")}, ensure_ascii=False))
        return
    if args.classi:
        for ch, v in CLASSES.items():
            print(f"{ch}  {v['nome']}{'' if v['passabile'] else ' (blocca)'}")
        return
    if args.edifici:
        for name, item in buildings_for("general", args.edifici).items():
            print(f"{name}: {item['larghezza']}x{item['altezza']}, porte {item['porte']}")
        return
    plan = json.loads(Path(args.pianta).read_text(encoding="utf-8"))
    c = compile_plan(plan, seed=args.seme)
    if args.png:
        render(c, args.scala, args.segni).save(args.png)
    print(json.dumps(c.report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
