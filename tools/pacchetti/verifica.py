"""Verifica di un progetto PoketRole: file citati, tileset, mappe, eventi e script.

Uso, dalla radice del repository:
    python tools/pacchetti/verifica.py [assets/borgo-limelume]

Lo stesso controllo gira alla fine di importa.py e di tools/gba-assets/mondo.py.
Esce con codice 1 se trova problemi.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_GAME = ROOT / "assets" / "borgo-limelume"
SYNTAX = ROOT / "apps" / "web" / "src" / "shared" / "script-syntax.ts"
T = 16


def script_commands() -> set[str]:
    source = SYNTAX.read_text(encoding="utf-8")
    block = source[source.index("SCRIPT_COMMANDS"):]
    return set(re.findall(r"^  (\w+):", block, re.M))


def resolve(base: Path, relative: str) -> Path:
    return (base.parent / relative).resolve()


def object_cell(obj: dict) -> tuple[int, int]:
    """Come objectCell in apps/web/src/shared/tiled.ts."""
    cx = obj["x"] + (obj.get("width") or 0) / 2
    cy = obj["y"] - (obj.get("height") or T) / 2 if obj.get("gid") else obj["y"] + (obj.get("height") or 0) / 2
    return int(cx // T), int(cy // T)


def images_in(value, out: list[str]):
    """Raccoglie i percorsi .png citati in una voce di gioco.json (anche annidati)."""
    if isinstance(value, str):
        if value.lower().endswith(".png"):
            out.append(value)
    elif isinstance(value, dict):
        for v in value.values():
            images_in(v, out)
    elif isinstance(value, list):
        for v in value:
            images_in(v, out)
    return out


def check(game: Path, data: dict | None = None, strict_maps: set[str] | None = None) -> list[str]:
    """Elenco dei problemi del progetto. `strict_maps`: mappe in cui controllare anche le celle bloccate
    (di solito quelle generate; le mappe fatte a mano possono avere scelte volute)."""
    game = Path(game)
    if data is None:
        data = json.loads((game / "gioco.json").read_text(encoding="utf-8"))
    problems: list[str] = []

    # 1. File citati da gioco.json.
    for section in ("sprite", "animazioni", "specie", "oggetti", "sfondi", "giocatore", "transizioni"):
        for path in images_in(data.get(section), []):
            if not (game / path).exists():
                problems.append(f"gioco.json/{section}: immagine mancante {path}")

    # 2. Tileset: file .tsj e immagini.
    tilesets: dict[Path, dict] = {}

    def check_tileset_images(path: Path, ts: dict):
        images = [entry["image"] for entry in [ts, *ts.get("tiles", [])] if entry.get("image")]
        for image in images:
            if not resolve(path, image).is_file():
                problems.append(f"{path.relative_to(game).as_posix()}: immagine mancante {image}")

    def tileset(path: Path) -> dict | None:
        if path not in tilesets:
            try:
                tilesets[path] = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError) as error:
                problems.append(f"{path.relative_to(game).as_posix()}: tileset illeggibile ({error})")
                tilesets[path] = {}
            check_tileset_images(path, tilesets[path])
        return tilesets[path] or None

    # 3. Mappe ed eventi.
    commands = script_commands()
    maps: dict[str, dict] = {}
    for rel in data.get("mappe", []):
        path = game / rel
        if not path.exists():
            problems.append(f"gioco.json/mappe: mappa mancante {rel}")
            continue
        tmj = json.loads(path.read_text(encoding="utf-8"))
        mid = Path(rel).stem
        if mid in maps:
            problems.append(f"{rel}: id mappa duplicato «{mid}»")
        else:
            maps[mid] = tmj
        for ref in tmj.get("tilesets", []):
            if ref.get("source"):
                ts_path = resolve(path, ref["source"])
                if not ts_path.exists():
                    problems.append(f"{rel}: tileset mancante {ref['source']}")
                else:
                    tileset(ts_path)
            else:
                check_tileset_images(path, ref)
    names = {mid: {o.get("name"): o for layer in tmj["layers"] for o in layer.get("objects", [])} for mid, tmj in maps.items()}
    species, items, sprites = data.get("specie", {}), data.get("oggetti", {}), data.get("sprite", {})
    strict = strict_maps or set()

    def sprite_ok(sid: str) -> bool:
        return sid in sprites or (sid.endswith("-mappa") and sid[:-6] in species)

    for mid, tmj in maps.items():
        coll = next((l.get("data") for l in tmj["layers"] if l.get("name") == "Collisioni"), None)
        for name, obj in names[mid].items():
            props = {p["name"]: p["value"] for p in obj.get("properties", [])}
            where = f"{mid}/{name}"
            kind = obj.get("type")
            x, y = object_cell(obj)
            if mid in strict and coll and kind in ("npc", "allenatore", "creatura", "oggetto", "spawn"):
                if 0 <= x < tmj["width"] and 0 <= y < tmj["height"] and coll[y * tmj["width"] + x]:
                    problems.append(f"{where}: su una cella bloccata ({x}, {y})")
            if kind == "warp":
                target = props.get("mappa")
                if target not in maps:
                    problems.append(f"{where}: mappa di destinazione inesistente {target}")
                elif props.get("arrivo") and props["arrivo"] not in names[target]:
                    problems.append(f"{where}: arrivo {props['arrivo']} assente in {target}")
            if props.get("sprite") and not sprite_ok(str(props["sprite"])):
                problems.append(f"{where}: sprite sconosciuto {props['sprite']}")
            for part in str(props.get("squadra", "")).split(","):
                if part.strip() and part.strip().split(":")[0] not in species:
                    problems.append(f"{where}: specie sconosciuta in squadra {part}")
            if props.get("oggetto") and props["oggetto"] not in items:
                problems.append(f"{where}: oggetto sconosciuto {props['oggetto']}")
            if props.get("specie") and props["specie"] not in species:
                problems.append(f"{where}: specie sconosciuta {props['specie']}")
            depth = 0
            for line in str(props.get("script", "")).splitlines():
                words = line.split()
                if not words or words[0].startswith("#"):
                    continue
                cmd, args = words[0], words[1:]
                depth += cmd == "se"
                depth -= cmd == "fine"
                if cmd not in commands:
                    problems.append(f"{where}: comando sconosciuto {cmd}")
                elif cmd in ("dai_oggetto", "prendi_oggetto") and args and args[0] not in items:
                    problems.append(f"{where}: oggetto sconosciuto {args[0]}")
                elif cmd in ("lotta", "dai_creatura") and args and args[0] not in species:
                    problems.append(f"{where}: specie sconosciuta {args[0]}")
                elif cmd == "scegli_creatura" and any(a not in species for a in args[1:]):
                    problems.append(f"{where}: specie sconosciuta in {line.strip()}")
                elif cmd == "negozio" and any(a not in items for a in args):
                    problems.append(f"{where}: oggetto sconosciuto in {line.strip()}")
                elif cmd in ("immagine", "ritratto") and args and not (game / args[0]).exists():
                    problems.append(f"{where}: immagine mancante {args[0]}")
                elif cmd == "teletrasporta" and args and (args[0] not in maps or (len(args) > 1 and args[1] not in names[args[0]])):
                    problems.append(f"{where}: teletrasporto verso {' '.join(args)} non valido")
            if depth:
                problems.append(f"{where}: blocchi se/fine non bilanciati")

    # 4. Riferimenti interni di gioco.json.
    for sid, spec in species.items():
        for _, move in spec.get("mosse", []):
            if move not in data.get("mosse", {}):
                problems.append(f"gioco.json/specie/{sid}: mossa sconosciuta {move}")
        evo = spec.get("evoluzione")
        if evo and evo.get("in") not in species:
            problems.append(f"gioco.json/specie/{sid}: evoluzione in specie sconosciuta {evo.get('in')}")
    for iid, item in items.items():
        if item.get("sprite") and item["sprite"] not in sprites:
            problems.append(f"gioco.json/oggetti/{iid}: sprite sconosciuto {item['sprite']}")
    for key in ("sprite", "corsa"):
        sid = data.get("giocatore", {}).get(key)
        if sid and sid not in sprites:
            problems.append(f"gioco.json/giocatore: sprite sconosciuto {sid}")
    start = data.get("inizio", {})
    if start.get("mappa") not in maps:
        problems.append(f"gioco.json/inizio: mappa sconosciuta {start.get('mappa')}")
    elif start.get("spawn") and start["spawn"] not in names[start["mappa"]]:
        problems.append(f"gioco.json/inizio: spawn {start['spawn']} assente in {start['mappa']}")
    return problems


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    game = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_GAME
    problems = check(game)
    if problems:
        print(f"{len(problems)} problemi in {game}:")
        for line in problems:
            print("  " + line)
        sys.exit(1)
    print(f"Nessun problema in {game}.")


if __name__ == "__main__":
    main()
