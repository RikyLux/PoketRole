"""Gestione dei pacchetti di un progetto PoketRole: elenco, attiva, disattiva.

Uso, dalla radice del repository:
    python tools/pacchetti/gestisci.py elenco                # mostra i pacchetti e lo stato
    python tools/pacchetti/gestisci.py disattiva <id>        # spegne un pacchetto (tiene la cartella)
    python tools/pacchetti/gestisci.py attiva <id>           # riaccende un pacchetto disattivato
Opzioni: --progetto <cartella> (predefinito assets/borgo-limelume),
         --forza (procedi anche se disattivare lascia riferimenti scoperti).

A differenza di «importa.py --rimuovi», disattivare non cancella nulla: toglie le voci del
pacchetto da gioco.json e le mette da parte in pacchetti/<id>/disattivato.json, così riattivare
è immediato e non serve reimportare. Prima di scrivere fa una copia di sicurezza in
local-data/backup/ e, se disattivare lascia riferimenti scoperti, si ferma (salvo --forza).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from importa import DEFAULT_GAME, backup, remove_pack  # noqa: E402
from verifica import check  # noqa: E402

# Le stesse sezioni di gioco.json che importa.py marca con "pacchetto".
SECTIONS = ("sprite", "animazioni", "specie", "oggetti", "sfondi", "mosse")
RESERVED = "progetto"


def write_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def manifest_path(game: Path, pack_id: str) -> Path:
    return game / "pacchetti" / pack_id / "pacchetto.json"


def stash_path(game: Path, pack_id: str) -> Path:
    return game / "pacchetti" / pack_id / "disattivato.json"


def read_manifest(game: Path, pack_id: str) -> dict:
    path = manifest_path(game, pack_id)
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
    return {}


def owns_entries(data: dict, pack_id: str) -> bool:
    return any(isinstance(v, dict) and v.get("pacchetto") == pack_id
              for section in SECTIONS for v in (data.get(section) or {}).values())


def collect_pack(data: dict, pack_id: str) -> dict:
    """Tutte le voci di gioco.json che appartengono al pacchetto, pronte da mettere da parte."""
    stash: dict = {}
    for section in SECTIONS:
        owned = {k: v for k, v in (data.get(section) or {}).items()
                 if isinstance(v, dict) and v.get("pacchetto") == pack_id}
        if owned:
            stash[section] = owned
    trans = [t for t in data.get("transizioni", []) if t.startswith(f"pacchetti/{pack_id}/")]
    if trans:
        stash["transizioni"] = trans
    maps = [m for m in data.get("mappe", []) if m.startswith(f"tiled/{pack_id}/")]
    if maps:
        stash["mappe"] = maps
    return stash


def restore_pack(data: dict, pack_id: str, stash: dict) -> list[str]:
    """Rimette le voci dello stash in gioco.json. Torna gli eventuali conflitti sovrascritti."""
    conflicts: list[str] = []
    for section in SECTIONS:
        if section not in stash:
            continue
        target = data.setdefault(section, {})
        for key, entry in stash[section].items():
            if key in target and target[key].get("pacchetto") != pack_id:
                conflicts.append(f"{section}/{key}")
            target[key] = {**entry, "pacchetto": pack_id}
    for key in ("transizioni", "mappe"):
        if key in stash:
            existing = data.setdefault(key, [])
            for value in stash[key]:
                if value not in existing:
                    existing.append(value)
    return conflicts


def count_voci(stash: dict) -> int:
    n = 0
    for key, value in stash.items():
        n += len(value) if isinstance(value, (dict, list)) else 0
    return n


def new_problems(game: Path, data: dict, before: list[str]) -> list[str]:
    """Problemi di verifica.py comparsi solo dopo la modifica (confrontati con prima)."""
    seen = set(before)
    return [p for p in check(game, data) if p not in seen]


def found_packs(game: Path) -> list[str]:
    base = game / "pacchetti"
    if not base.exists():
        return []
    return sorted(p.name for p in base.iterdir() if p.is_dir() and (p / "pacchetto.json").exists())


# ————————————————————————————————————————————————— comandi

def cmd_elenco(game: Path, data: dict, args) -> int:
    packs = found_packs(game)
    if not packs:
        print(f"Nessun pacchetto in {game / 'pacchetti'}.")
        return 0
    print(f"Pacchetti in {game.name}:\n")
    for pack_id in packs:
        manifest = read_manifest(game, pack_id)
        attivo = manifest.get("attivo", True)
        if attivo:
            voci = count_voci(collect_pack(data, pack_id))
            stato = "attivo    "
        else:
            stash = json.loads(stash_path(game, pack_id).read_text(encoding="utf-8")) if stash_path(game, pack_id).exists() else {}
            voci = count_voci(stash)
            stato = "DISATTIVATO"
        nome = manifest.get("nome", pack_id)
        print(f"  {stato}  {pack_id:16} {voci:4} voci   {nome}")
    print("\n  python tools/pacchetti/gestisci.py disattiva <id>   per spegnere un pacchetto")
    print("  python tools/pacchetti/gestisci.py attiva <id>      per riaccenderlo")
    return 0


def cmd_disattiva(game: Path, data: dict, args) -> int:
    pack_id = args.id
    if pack_id == RESERVED:
        print(f"Il pacchetto «{RESERVED}» contiene quello che crei in PoketRole: non si disattiva.")
        return 1
    if not manifest_path(game, pack_id).exists():
        print(f"Pacchetto «{pack_id}» non trovato in {game / 'pacchetti'}.")
        return 1
    manifest = read_manifest(game, pack_id)
    if not manifest.get("attivo", True):
        print(f"Il pacchetto «{pack_id}» è già disattivato.")
        return 0
    if not owns_entries(data, pack_id):
        print(f"Il pacchetto «{pack_id}» non ha voci in gioco.json: niente da disattivare.")
        return 1

    stash = collect_pack(data, pack_id)
    before = check(game, data)
    remove_pack(data, pack_id)
    problems = new_problems(game, data, before)
    if problems and not args.forza:
        print(f"Disattivare «{pack_id}» lascerebbe {len(problems)} riferimenti scoperti:")
        for line in problems[:40]:
            print("  " + line)
        if len(problems) > 40:
            print(f"  … e altri {len(problems) - 40}")
        print("\nNiente è stato modificato. Usa --forza per disattivarlo lo stesso,")
        print("oppure disattiva prima i pacchetti che lo usano.")
        return 1

    print(f"Copia di sicurezza in {backup(game, pack_id)}")
    write_json(stash_path(game, pack_id), stash)
    write_json(manifest_path(game, pack_id), {**manifest, "attivo": False})
    write_json(game / "gioco.json", data)
    print(f"Pacchetto «{pack_id}» disattivato ({count_voci(stash)} voci messe da parte in "
          f"{stash_path(game, pack_id).relative_to(game).as_posix()}).")
    if problems:
        print(f"Attenzione: {len(problems)} riferimenti ora scoperti (disattivato con --forza).")
    return 0


def cmd_attiva(game: Path, data: dict, args) -> int:
    pack_id = args.id
    if not manifest_path(game, pack_id).exists():
        print(f"Pacchetto «{pack_id}» non trovato in {game / 'pacchetti'}.")
        return 1
    manifest = read_manifest(game, pack_id)
    if manifest.get("attivo", True):
        print(f"Il pacchetto «{pack_id}» è già attivo.")
        return 0
    stash_file = stash_path(game, pack_id)
    if not stash_file.exists():
        print(f"Manca {stash_file.relative_to(game).as_posix()}: non so quali voci rimettere.")
        print(f"Reimporta il pacchetto con «python tools/pacchetti/importa.py <cartella>».")
        return 1
    stash = json.loads(stash_file.read_text(encoding="utf-8"))

    print(f"Copia di sicurezza in {backup(game, pack_id)}")
    conflicts = restore_pack(data, pack_id, stash)
    for key in conflicts:
        print(f"  avviso  «{key}» esisteva già fuori dal pacchetto: la voce del pacchetto la sostituisce")
    write_json(manifest_path(game, pack_id), {**manifest, "attivo": True})
    stash_file.unlink()
    write_json(game / "gioco.json", data)
    print(f"Pacchetto «{pack_id}» attivato ({count_voci(stash)} voci rimesse in gioco.json).")
    problems = check(game, data)
    if problems:
        print(f"{len(problems)} problemi nel progetto dopo l'attivazione:")
        for line in problems[:40]:
            print("  " + line)
        return 1
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Gestione dei pacchetti di un progetto PoketRole.")
    parser.add_argument("--progetto", default=str(DEFAULT_GAME))
    sub = parser.add_subparsers(dest="comando", required=True)
    sub.add_parser("elenco", help="mostra i pacchetti e lo stato")
    p_off = sub.add_parser("disattiva", help="spegne un pacchetto tenendo la cartella")
    p_off.add_argument("id")
    p_off.add_argument("--forza", action="store_true", help="disattiva anche con riferimenti scoperti")
    p_on = sub.add_parser("attiva", help="riaccende un pacchetto disattivato")
    p_on.add_argument("id")
    args = parser.parse_args()
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")

    game = Path(args.progetto).resolve()
    data = json.loads((game / "gioco.json").read_text(encoding="utf-8"))
    handler = {"elenco": cmd_elenco, "disattiva": cmd_disattiva, "attiva": cmd_attiva}[args.comando]
    sys.exit(handler(game, data, args))


if __name__ == "__main__":
    main()
