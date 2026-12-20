"""Esporta il Dex di un progetto PoketRole come pacchetto reimportabile.

Uso, dalla radice del repository:
    python tools/pacchetti/esporta.py <id> [--progetto <cartella>] [--out <cartella>] [--pacchetto <id-origine>]

Produce un pacchetto nel formato di docs/PACCHETTI-ASSET.md con:
    pacchetto.json              manifest (prefisso vuoto, così gli id restano uguali al reimport)
    creature/<id>/              fronte/retro/mappa/movimento.png + scheda.json
    mosse.json                  definizioni complete delle mosse
    tipi.json                   { tipi, efficacia, fisici }
    regole.json                 parametri delle formule (solo se personalizzati)

Si reimporta in un altro Mondo con:
    python tools/pacchetti/importa.py <cartella-pacchetto>

Con --pacchetto <id-origine> esporta solo le creature che portano quel «pacchetto» in
gioco.json; mosse, tipi e regole (il vocabolario condiviso) si esportano sempre per intero,
così i riferimenti delle schede si risolvono di sicuro al reimport.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_GAME = ROOT / "assets" / "borgo-limelume"
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")
CREATURE_PARTS = ("fronte", "retro", "mappa", "movimento", "impronta")
SHEET_FIELDS = ("nome", "tipi", "base", "cattura", "esperienza", "crescita", "mosse", "evoluzione", "descrizione", "tinta")


def main():
    parser = argparse.ArgumentParser(description="Esporta il Dex di un progetto come pacchetto.")
    parser.add_argument("id", help="id del pacchetto da creare (minuscole, cifre, trattini)")
    parser.add_argument("--progetto", default=str(DEFAULT_GAME), help="cartella del Mondo di origine (con gioco.json)")
    parser.add_argument("--out", help="cartella di destinazione (predefinito <repo>/<id>)")
    parser.add_argument("--pacchetto", metavar="ID", help="esporta solo le creature con questo «pacchetto»")
    parser.add_argument("--autore", default="PoketRole")
    parser.add_argument("--licenza", default="originale")
    args = parser.parse_args()
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")

    if not ID.match(args.id) or args.id == "progetto":
        sys.exit(f"id «{args.id}» non valido: solo minuscole, cifre e trattini, e non «progetto».")

    game = Path(args.progetto).resolve()
    data = json.loads((game / "gioco.json").read_text(encoding="utf-8"))
    out = Path(args.out).resolve() if args.out else ROOT / args.id
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    specie = data.get("specie") or {}
    chosen = {sid: s for sid, s in specie.items()
              if not args.pacchetto or s.get("pacchetto") == args.pacchetto}

    # Creature: copia gli sprite e scrivi scheda.json (senza i percorsi, che l'import ricava dai PNG).
    exported = 0
    missing = []
    for sid, s in chosen.items():
        front = s.get("fronte")
        if not front or not (game / front).exists():
            missing.append(sid)
            continue
        folder = out / "creature" / sid
        folder.mkdir(parents=True, exist_ok=True)
        for part in CREATURE_PARTS:
            rel = s.get(part)
            if rel and (game / rel).exists():
                shutil.copyfile(game / rel, folder / f"{part}.png")
        sheet = {k: s[k] for k in SHEET_FIELDS if k in s and s[k] not in (None, "", [])}
        (folder / "scheda.json").write_text(json.dumps(sheet, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        exported += 1

    # Mosse: definizioni complete, senza il campo «pacchetto».
    mosse = {mid: {k: v for k, v in m.items() if k != "pacchetto"} for mid, m in (data.get("mosse") or {}).items()}
    (out / "mosse.json").write_text(json.dumps(mosse, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Tipi + matrice efficacia + lista fisici.
    tipi = {"tipi": data.get("tipi") or {}, "efficacia": data.get("efficacia") or {}, "fisici": data.get("fisici") or []}
    (out / "tipi.json").write_text(json.dumps(tipi, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Regole (parametri delle formule), solo se personalizzate.
    if data.get("regole"):
        (out / "regole.json").write_text(json.dumps(data["regole"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    manifest = {
        "id": args.id,
        "nome": data.get("nome", args.id),
        "versione": str(data.get("versione", "1")),
        "autore": args.autore,
        "licenza": args.licenza,
        "prefisso": "",
    }
    (out / "pacchetto.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Pacchetto «{args.id}» esportato in {out}")
    print(f"  creature   {exported}")
    print(f"  mosse      {len(mosse)}")
    print(f"  tipi       {len(tipi['tipi'])}")
    print(f"  regole     {'sì' if data.get('regole') else 'default'}")
    if missing:
        print(f"  saltate (senza fronte.png): {', '.join(missing[:20])}{' …' if len(missing) > 20 else ''}")
    print(f"Reimporta con: python tools/pacchetti/importa.py {out.relative_to(ROOT).as_posix() if out.is_relative_to(ROOT) else out}")


if __name__ == "__main__":
    main()
