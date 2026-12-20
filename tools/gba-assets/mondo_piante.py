"""Costruisce le mappe di un Mondo a partire da piante di classi con eventi (docs/PIANTE-EM.md).

Il file del mondo elenca le mappe e la partenza:

    {
      "mondo": "test-2",
      "cartella": "regione",
      "inizio": {"mappa": "borgo-dei-pioppi", "spawn": "inizio", "direzione": "giu"},
      "mappe": [{"id": "borgo-dei-pioppi", "nome": "Borgo dei Pioppi", "pianta": "piante-test2/borgo-dei-pioppi.json"}]
    }

Ogni pianta (formato di pianta.py) può avere in più:
- "uscite": [{"verso": "<id mappa>", "x": .., "y": ..}] su una cella di bordo calpestabile;
  per ogni uscita nascono il warp «verso-<id>» e l'arrivo «da-<id>» una cella più dentro;
- "eventi": [{"tipo": "npc|allenatore|cartello|oggetto|nascosto|creatura|trigger|spawn", "x", "y", ...}]
  con le proprietà di docs/GUIDA-AI.md (sprite, direzione, script, squadra, testo, oggetto...);
- "incontri": {"tasso": 20, "erba": [{"specie": .., "min": .., "max": .., "peso": ..}]};
- "proprieta": {"musica": .., "sfondo_lotta": .., "meteo": .., "interno": false}.
Le porte degli edifici senza un evento diventano porte chiuse con un cartello.

    python -B tools/gba-assets/mondo_piante.py tools/gba-assets/mondo-test2.json [--write]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import deque
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

from classi import passable  # noqa: E402
from pianta import Atlas, compile_plan, to_tmj  # noqa: E402

TILE = 16
SIGN = 27  # cartello del banco general, posato sullo strato Dettagli
INT_PROPS = {"vista", "ricompensa", "livello", "raggio", "min", "max"}
BOOL_PROPS = {"solo_una_volta"}
ACTORS = {"npc", "allenatore", "creatura", "oggetto"}
TYPES = ACTORS | {"nascosto", "cartello", "trigger", "spawn"}
SIDE_STEP = {"giu": (0, 1), "su": (0, -1), "destra": (1, 0), "sinistra": (-1, 0)}


def prop_list(values: dict) -> list:
    out = []
    for k, v in values.items():
        if v is None:
            continue
        if k in BOOL_PROPS or isinstance(v, bool):
            out.append({"name": k, "type": "bool", "value": bool(v)})
        elif k in INT_PROPS or isinstance(v, int):
            out.append({"name": k, "type": "int", "value": int(v)})
        else:
            out.append({"name": k, "type": "string", "value": v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)})
    return out


class Zone:
    def __init__(self, entry: dict, plan: dict, index: int):
        self.id, self.entry, self.plan = entry["id"], entry, plan
        self.c = compile_plan(plan, seed=index)
        self.W, self.H = self.c.size
        self.events: list[dict] = []
        self.detail: dict = {}
        self.blocked_extra: set = set()
        self.problems: list[str] = []
        chars = self.c.chars
        self.walk = {(x, y) for y in range(self.H) for x in range(self.W) if passable(chars[y][x]) and chars[y][x] != "~"}
        self.problems += [f"pianta: {p}" for p in self.c.report["problemi"]]

    def add(self, name: str, kind: str, x: int, y: int, **props):
        self.events.append({"id": len(self.events) + 1, "name": name, "type": kind, "x": x * TILE, "y": y * TILE,
                            "width": TILE, "height": TILE, "rotation": 0, "visible": True, "properties": prop_list(props)})

    def cell_of(self, e) -> tuple[int, int]:
        return e["x"] // TILE, e["y"] // TILE

    def gates(self, zones: dict):
        for u in self.plan.get("uscite", []):
            other = u.get("verso")
            if not other:
                continue
            if other not in zones:
                self.problems.append(f"uscita verso una mappa sconosciuta: {other}")
                continue
            x, y = u["x"], u["y"]
            if y == 0:
                step, facing = (0, 1), "giu"
            elif y == self.H - 1:
                step, facing = (0, -1), "su"
            elif x == 0:
                step, facing = (1, 0), "destra"
            elif x == self.W - 1:
                step, facing = (-1, 0), "sinistra"
            else:
                self.problems.append(f"uscita verso {other} in {x},{y}: non è sul bordo")
                step, facing = (0, 1), "giu"
            if (x, y) not in self.walk:
                self.problems.append(f"uscita verso {other} in {x},{y}: cella non calpestabile")
            entry = (x + step[0], y + step[1])
            self.add(f"verso-{other}", "warp", x, y, mappa=other, arrivo=f"da-{self.id}")
            self.add(f"da-{other}", "spawn", *entry, direzione=facing)

    def plan_events(self, game: dict):
        doors_with_event = set()
        for k, e in enumerate(self.plan.get("eventi", [])):
            kind = e.get("tipo")
            if kind not in TYPES:
                self.problems.append(f"evento {k}: tipo sconosciuto {kind!r}")
                continue
            x, y = int(e["x"]), int(e["y"])
            if not (0 <= x < self.W and 0 <= y < self.H):
                self.problems.append(f"evento {k} fuori mappa in {x},{y}")
                continue
            props = {key: v for key, v in e.items() if key not in ("tipo", "x", "y", "nome")}
            name = e.get("nome") or f"{kind}-{k + 1}"
            ch = self.c.chars[y][x]
            if kind == "cartello" and ch != "S":
                self.detail[x, y] = SIGN
            if kind in ACTORS and (x, y) not in self.walk:
                self.problems.append(f"{name}: in {x},{y} la cella non è calpestabile ({ch!r})")
            if kind == "trigger" and ch == "D":
                doors_with_event.add((x, y))
            sprite = props.get("sprite")
            if sprite and sprite not in game.get("sprite", {}):
                self.problems.append(f"{name}: sprite sconosciuto {sprite}")
            item = props.get("oggetto")
            if item and item not in game.get("oggetti", {}):
                self.problems.append(f"{name}: oggetto sconosciuto {item}")
            for spec in str(props.get("squadra", "")).split(","):
                if spec and spec.split(":")[0] not in game.get("specie", {}):
                    self.problems.append(f"{name}: specie sconosciuta {spec}")
            if kind == "creatura" and props.get("specie") not in game.get("specie", {}):
                self.problems.append(f"{name}: specie sconosciuta {props.get('specie')}")
            if kind == "allenatore":
                props.setdefault("vista", 4)
            self.add(name, kind, x, y, **props)
        for d in self.c.doors:
            if (d["x"], d["y"]) not in doors_with_event:
                self.add(f"porta-{d['edificio']}", "cartello", d["x"], d["y"], testo="È chiuso.")
                self.blocked_extra.add((d["x"], d["y"]))

    def check(self):
        """Arrivi, porte e attori si raggiungono a piedi dal primo arrivo."""
        spawns = [self.cell_of(e) for e in self.events if e["type"] == "spawn"]
        if not spawns:
            self.problems.append("nessun arrivo")
            return
        actors = {self.cell_of(e) for e in self.events if e["type"] in ACTORS}
        safe = (self.walk - actors - self.blocked_extra) | set(spawns)
        seen, todo = {spawns[0]}, deque([spawns[0]])
        while todo:
            x, y = todo.popleft()
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n in safe and n not in seen:
                    seen.add(n)
                    todo.append(n)
        for e in self.events:
            p = self.cell_of(e)
            near = [p, (p[0] + 1, p[1]), (p[0] - 1, p[1]), (p[0], p[1] + 1), (p[0], p[1] - 1)]
            if e["type"] in ("spawn", "warp", "trigger"):
                if p not in seen and not (e["type"] == "trigger" and any(n in seen for n in near)):
                    self.problems.append(f"{e['name']} in {p} non si raggiunge a piedi")
            elif not any(n in seen for n in near[1:]):
                self.problems.append(f"{e['name']} in {p} non si raggiunge a piedi")

    def encode(self, atlas: Atlas, source: str) -> dict:
        props = dict(self.plan.get("proprieta", {}))
        inside = bool(props.pop("interno", False))
        values = {"nome": self.entry.get("nome", self.plan.get("nome", self.id)), "mostra_nome": True,
                  "musica": props.pop("musica", "percorso"), "sfondo_lotta": props.pop("sfondo_lotta", "erba"), **props}
        if self.plan.get("incontri"):
            values["incontri"] = json.dumps(self.plan["incontri"], ensure_ascii=False, separators=(",", ":"))
        detail = {p: atlas.overlay(mid) for p, mid in self.detail.items()}
        m = to_tmj(self.c, atlas, source, prop_list(values), self.events, detail)
        coll = next(layer for layer in m["layers"] if layer["name"] == "Collisioni")
        for x, y in self.blocked_extra:
            coll["data"][y * self.W + x] = 1
        if inside:
            m["properties"] = [p for p in m["properties"] if p["name"] != "bordo"]
            m["backgroundcolor"] = "#191920"
        return m


def build(spec_path: Path, write: bool):
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    world = ROOT / "assets" / spec["mondo"]
    game = json.loads((world / "gioco.json").read_text(encoding="utf-8"))
    folder = spec.get("cartella", "regione")
    zones, atlases = {}, {}
    for i, entry in enumerate(spec["mappe"]):
        plan_path = HERE / entry["pianta"]
        if not plan_path.exists():
            print(f"{entry['id']}: manca la pianta {plan_path.name}")
            continue
        zones[entry["id"]] = Zone(entry, json.loads(plan_path.read_text(encoding="utf-8")), i)
    for z in zones.values():
        z.gates(zones)
        z.plan_events(game)
    # ogni uscita deve avere il ritorno
    for z in zones.values():
        for e in z.events:
            if e["type"] == "warp":
                other = next(p["value"] for p in e["properties"] if p["name"] == "mappa")
                if other in zones and not any(w["name"] == f"verso-{z.id}" for w in zones[other].events):
                    z.problems.append(f"{other} non ha un'uscita di ritorno verso {z.id}")
    start = spec["inizio"]
    if start["mappa"] in zones and not any(e["name"] == start["spawn"] for e in zones[start["mappa"]].events):
        zones[start["mappa"]].problems.append(f"manca lo spawn di partenza {start['spawn']}")
    maps = {}
    for z in zones.values():
        z.check()
        pair = (z.plan.get("primario", "general"), z.plan["secondario"])
        if pair not in atlases:
            atlases[pair] = Atlas(*pair)
        atlas = atlases[pair]
        maps[z.id] = z.encode(atlas, f"../../pacchetti/emerald/tileset/pokeemerald/atlanti/{atlas.name}.tsj")
        r = z.c.report
        status = "ok" if not z.problems else f"{len(z.problems)} problemi"
        print(f"{z.id}: {z.W}x{z.H}, raccordi {r['qualita_raccordi']}, eventi {len(z.events)}, {status}")
        for p in z.problems:
            print(f"   - {p}")
    problems = sum(len(z.problems) for z in zones.values())
    if not write:
        return problems
    out = world / "tiled" / folder
    out.mkdir(parents=True, exist_ok=True)
    atlas_dir = world / "pacchetti/emerald/tileset/pokeemerald/atlanti"
    for atlas in atlases.values():
        atlas.save(atlas_dir)
    for id, m in maps.items():
        (out / f"{id}.tmj").write_text(json.dumps(m, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    game["mappe"] = [f"tiled/{folder}/{id}.tmj" for id in maps]
    game["inizio"] = start
    (world / "gioco.json").write_text(json.dumps(game, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sys.path.insert(0, str(ROOT / "tools/pacchetti"))
    from verifica import check
    found = check(world, strict_maps=set(maps))
    for p in found:
        print("verifica:", p)
    print(f"{len(maps)} mappe scritte in {out.relative_to(ROOT)}; verifica: {len(found)} problemi")
    return problems + len(found)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mondo", help="file JSON del mondo")
    ap.add_argument("--write", action="store_true", help="scrive mappe, atlanti e gioco.json")
    args = ap.parse_args()
    raise SystemExit(1 if build(Path(args.mondo), args.write) else 0)


if __name__ == "__main__":
    main()
