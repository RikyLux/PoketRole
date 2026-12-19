"""Porta un progetto dalla vecchia struttura (sprites/, tiled/*.tsj, gba/) a quella a pacchetti.

Uso, dalla radice del repository (una volta sola; rilanciarlo non cambia nulla):
    python tools/pacchetti/riorganizza.py [assets/borgo-limelume]

- la grafica fatta a mano (sprites/personaggi, sprites/creature, sprites/oggetti e i tileset in tiled/)
  va in pacchetti/limelume/ secondo docs/PACCHETTI-ASSET.md;
- i percorsi in gioco.json, poketrole.json, mappe .tmj e tileset .tsj vengono aggiornati;
- le vecchie copie generate da mondo.py (gba/, tiled/gba/, sprites/gba-source/) vengono rimosse:
  rilanciare tools/gba-assets/mondo.py le ricrea in pacchetti/arcipelago/ e tiled/arcipelago/.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_GAME = ROOT / "assets" / "borgo-limelume"
PACK = "limelume"
CREATURE_PARTS = ("fronte", "retro", "mappa", "movimento", "impronta")


def planned_moves(game: Path) -> dict[str, str]:
    moves: dict[str, str] = {}
    base = f"pacchetti/{PACK}"
    # Ogni file di sprites/ (tranne le vecchie copie generate) finisce nella cartella del suo tipo.
    kinds = {"animazioni": "effetti"}
    sprites = game / "sprites"
    for path in sorted(sprites.rglob("*.png")) if sprites.exists() else []:
        rel = path.relative_to(sprites).as_posix()
        top, rest = rel.split("/", 1) if "/" in rel else ("varie", rel)
        if top == "gba-source":
            continue
        if top == "creature":
            stem = Path(rest).stem
            part = next((p for p in CREATURE_PARTS if stem.endswith("-" + p)), None)
            rest = f"{stem[:-len(part) - 1]}/{part}.png" if part else rest
        moves[f"sprites/{rel}"] = f"{base}/{kinds.get(top, top)}/{rest}"
    for path in sorted((game / "tiled").glob("*")):
        if path.is_file() and path.suffix in (".tsj", ".png"):
            moves[f"tiled/{path.name}"] = f"{base}/tileset/{path.name}"
    return moves


def rel_to(file_rel: str, target_rel: str) -> str:
    return os.path.relpath(target_rel, os.path.dirname(file_rel) or ".").replace(os.sep, "/")


def fix_relative(value: str, old_file: str, new_file: str, moves: dict[str, str]) -> str:
    """Un percorso relativo al file che lo contiene, dopo lo spostamento del file e/o del bersaglio."""
    target = os.path.normpath(os.path.join(os.path.dirname(old_file), value)).replace(os.sep, "/")
    return rel_to(new_file, moves.get(target, target))


def fix_project_paths(text: str, moves: dict[str, str]) -> str:
    """Percorsi relativi al progetto (gioco.json, script `immagine`…): sostituzione esatta."""
    for old, new in sorted(moves.items(), key=lambda kv: -len(kv[0])):
        text = text.replace(f'"{old}"', f'"{new}"').replace(f" {old}\\n", f" {new}\\n").replace(f" {old}\"", f" {new}\"")
    return text


def rewrite_tiled(text: str, old_file: str, new_file: str, moves: dict[str, str]) -> str:
    """Ricalcola `source` e `image` (relativi al file) lasciando intatta la formattazione."""
    def fix(match):
        return f'{match.group(1)}"{fix_relative(match.group(2), old_file, new_file, moves)}"'
    return re.sub(r'("(?:source|image)"\s*:\s*)"([^"]+)"', fix, text)


def main():
    game = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_GAME
    moves = planned_moves(game)
    if not moves:
        print("Niente da spostare: il progetto usa già i pacchetti.")
    # 1. Mappe e tileset: percorsi relativi ricalcolati prima di spostare.
    tiled_files = sorted({p.relative_to(game).as_posix() for p in (game / "tiled").glob("*.tmj")}
                         | {k for k in moves if k.endswith(".tsj")})
    rewritten = {}
    for old in tiled_files:
        new = moves.get(old, old)
        text = rewrite_tiled((game / old).read_text(encoding="utf-8"), old, new, moves)
        rewritten[new] = fix_project_paths(text, moves)
    # 2. Sposta i file.
    for old, new in moves.items():
        source, target = game / old, game / new
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(source, target)
    for new, text in rewritten.items():
        (game / new).write_text(text, encoding="utf-8")
    # 3. Database e descrittore legacy.
    for name in ("gioco.json", "poketrole.json"):
        path = game / name
        if path.exists():
            path.write_text(fix_project_paths(path.read_text(encoding="utf-8"), moves), encoding="utf-8")
    data = json.loads((game / "gioco.json").read_text(encoding="utf-8"))
    data["mappe"] = [p for p in data["mappe"] if not p.startswith("tiled/gba/")]
    (game / "gioco.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # 4. Manifesto del pacchetto fatto a mano.
    manifest = game / "pacchetti" / PACK / "pacchetto.json"
    if not manifest.exists() and moves:
        manifest.parent.mkdir(parents=True, exist_ok=True)
        manifest.write_text(json.dumps({
            "id": PACK, "nome": "Borgo Limelume", "versione": "1",
            "autore": "PoketRole", "licenza": "Originale del progetto PoketRole",
            "origine": "Disegnato a mano per il progetto", "prefisso": "",
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # 5. Vecchie copie generate da mondo.py.
    for legacy in ("gba", "tiled/gba", "sprites/gba-source"):
        if (game / legacy).exists():
            shutil.rmtree(game / legacy)
    for folder in sorted((p for p in (game / "sprites").rglob("*") if p.is_dir()), key=lambda p: -len(p.parts)) if (game / "sprites").exists() else []:
        if not any(folder.iterdir()):
            folder.rmdir()
    if (game / "sprites").exists() and not any((game / "sprites").iterdir()):
        (game / "sprites").rmdir()
    print(f"Spostati {len(moves)} file in pacchetti/{PACK}; aggiornati {len(rewritten)} file Tiled.")


if __name__ == "__main__":
    main()
