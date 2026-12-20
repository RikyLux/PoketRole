"""Converte il decomp di Pokémon Emerald (pokeemerald) in un pacchetto PoketRole.

Uso, dalla radice del repository:
    python -I tools/gba-assets/emerald.py <cartella-pokeemerald> [--out <cartella-pacchetto>]

Legge solo la cartella `graphics/` e `src/data/` del decomp e scrive un pacchetto
nel formato descritto in docs/PACCHETTI-ASSET.md (predefinito: <repo>/emerald/).
Poi si importa con:
    python tools/pacchetti/importa.py emerald --prova   # controllo
    python tools/pacchetti/importa.py emerald            # import

Scelte di conversione:
- Creature: fronte/retro/mappa (icona animata)/movimento (anim_front)/impronta, con
  scheda.json che porta tipi, statistiche base, cattura, esperienza, crescita ed evoluzione
  presi da src/data/pokemon/.
- Mosse: mosse.json con tutte le mosse di Emerald tradotte in italiano (nomi e descrizioni da
  tools/gba-assets/emerald_mosse_it.json; potenza/tipo/precisione/pp/priorità/effetto da
  src/data/battle_moves.h) e learnset.json con il moveset reale per livello di ogni creatura
  (src/data/pokemon/level_up_learnsets.h). Con --solo-mosse si scrivono solo questi due file,
  senza toccare il resto del pacchetto.
- Personaggi: i fogli overworld 144×32 (e 144×16 per i bambini) in object_events/pics/people.
- Oggetti: le icone 24×24 in items/icons.
- Allenatori: i ritratti da lotta 64×64 in trainers/front_pics, copiati in immagini/ritratti.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# ————————————————————————————————————————————————— tabelle di conversione

TYPES = {
    "NORMAL": "Normale", "FIRE": "Fuoco", "WATER": "Acqua", "ELECTRIC": "Elettro",
    "GRASS": "Erba", "ICE": "Ghiaccio", "FIGHTING": "Lotta", "POISON": "Veleno",
    "GROUND": "Terra", "FLYING": "Volante", "PSYCHIC": "Psico", "BUG": "Coleottero",
    "ROCK": "Roccia", "GHOST": "Spettro", "DRAGON": "Drago", "DARK": "Buio",
    "STEEL": "Acciaio", "MYSTERY": "???",
}
# GROWTH del progetto: veloce, medio-veloce, medio-lenta, lenta (vedi importa.py).
GROWTH = {
    "FAST": "veloce", "MEDIUM_FAST": "medio-veloce", "MEDIUM_SLOW": "medio-lenta",
    "SLOW": "lenta", "ERRATIC": "veloce", "FLUCTUATING": "lenta",
}
STATS = {
    "baseHP": "ps", "baseAttack": "att", "baseDefense": "dif",
    "baseSpeed": "vel", "baseSpAttack": "atsp", "baseSpDefense": "difsp",
}
# Livello di riserva per i metodi di evoluzione che non sono per livello (il motore
# conosce solo l'evoluzione per livello: {livello, in}).
EVO_DEFAULT_LEVEL = {
    "EVO_ITEM": 30, "EVO_FRIENDSHIP": 22, "EVO_FRIENDSHIP_DAY": 22,
    "EVO_FRIENDSHIP_NIGHT": 22, "EVO_TRADE": 36, "EVO_TRADE_ITEM": 36,
    "EVO_BEAUTY": 30,
}


def slug_species(token: str) -> str:
    """SPECIES_NIDORAN_F → cartella `nidoran_f` (uguale a graphics/pokemon)."""
    return token.lower()


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


# ————————————————————————————————————————————————— lettura dei dati del decomp

def parse_species_info(src: Path) -> dict[str, dict]:
    """Un blocco [SPECIES_X] = { ... } per specie da src/data/pokemon/species_info.h."""
    text = read(src / "src" / "data" / "pokemon" / "species_info.h")
    out: dict[str, dict] = {}
    for match in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*\{\s*\n(.*?)\n\s*\}", text, re.S):
        token, body = match.group(1), match.group(2)
        info: dict = {"base": {}}
        for field, stat in STATS.items():
            m = re.search(rf"\.{field}\s*=\s*(\d+)", body)
            if m:
                info["base"][stat] = int(m.group(1))
        types = re.search(r"\.types\s*=\s*\{\s*TYPE_(\w+)\s*,\s*TYPE_(\w+)\s*\}", body)
        if types:
            names = [TYPES.get(types.group(1)), TYPES.get(types.group(2))]
            info["tipi"] = list(dict.fromkeys(t for t in names if t)) or ["Normale"]
        for field, key in (("catchRate", "cattura"), ("expYield", "esperienza")):
            m = re.search(rf"\.{field}\s*=\s*(\d+)", body)
            if m:
                info[key] = int(m.group(1))
        growth = re.search(r"\.growthRate\s*=\s*GROWTH_(\w+)", body)
        if growth:
            info["crescita"] = GROWTH.get(growth.group(1), "medio-veloce")
        out[token] = info
    return out


def parse_evolutions(src: Path) -> dict[str, dict]:
    """Prima evoluzione di ogni specie da evolution.h → {livello, in(token)}."""
    text = read(src / "src" / "data" / "pokemon" / "evolution.h")
    out: dict[str, dict] = {}
    for match in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*\{(.*?)\},?\n", text, re.S):
        token, body = match.group(1), match.group(2)
        first = re.search(r"\{\s*(EVO_\w+)\s*,\s*([A-Z0-9_]+)\s*,\s*SPECIES_([A-Z0-9_]+)\s*\}", body)
        if not first:
            continue
        method, arg, target = first.group(1), first.group(2), first.group(3)
        if method.startswith("EVO_LEVEL") and arg.isdigit():
            level = int(arg)
        else:
            level = EVO_DEFAULT_LEVEL.get(method, 30)
        out[token] = {"livello": level, "in": slug_species(target)}
    return out


def parse_names(src: Path) -> dict[str, str]:
    text = read(src / "src" / "data" / "text" / "species_names.h")
    out: dict[str, str] = {}
    for match in re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*_\(\"([^\"]*)\"\)", text):
        token, name = match.group(1), match.group(2)
        out[token] = name.title() if name.isupper() else name
    return out


# ————————————————————————————————————————————————— mosse (battle_moves + learnset)

def const_slug(token: str) -> str:
    """MOVE_DOUBLE_SLAP/SPECIES_NIDORAN_F → `double-slap`/`nidoran-f` (come importa.py)."""
    return re.sub(r"[^a-z0-9]+", "-", token.lower()).strip("-")


MOVE_PREFIX = "emerald-"

# EFFECT_* → effetto del motore. Forme supportate dal gioco:
#   ("stat", statistica, stadi, bersaglio)   — mossa di stato che altera una statistica
#   ("stato", codice)                        — mossa di stato che infligge un'alterazione
#   ("hit_stat", statistica, stadi, bersaglio) — danno con effetto secondario su statistica
#   ("hit_stato", codice)                    — danno con effetto secondario di stato
#   ("drain", frazione) / ("recoil", frazione) / ("heal", frazione)
EFFECT_MAP = {
    "EFFECT_ATTACK_UP": ("stat", "att", 1, "se"),
    "EFFECT_ATTACK_UP_2": ("stat", "att", 2, "se"),
    "EFFECT_DEFENSE_UP": ("stat", "dif", 1, "se"),
    "EFFECT_DEFENSE_UP_2": ("stat", "dif", 2, "se"),
    "EFFECT_DEFENSE_CURL": ("stat", "dif", 1, "se"),
    "EFFECT_SPEED_UP_2": ("stat", "vel", 2, "se"),
    "EFFECT_SPECIAL_ATTACK_UP": ("stat", "atsp", 1, "se"),
    "EFFECT_SPECIAL_ATTACK_UP_2": ("stat", "atsp", 2, "se"),
    "EFFECT_SPECIAL_DEFENSE_UP_2": ("stat", "difsp", 2, "se"),
    "EFFECT_ATTACK_DOWN": ("stat", "att", -1, "nemico"),
    "EFFECT_EVASION_UP": ("stat", "elusione", 1, "se"),
    "EFFECT_MINIMIZE": ("stat", "elusione", 1, "se"),
    "EFFECT_EVASION_DOWN": ("stat", "elusione", -1, "nemico"),
    "EFFECT_ATTACK_DOWN_2": ("stat", "att", -2, "nemico"),
    "EFFECT_DEFENSE_DOWN": ("stat", "dif", -1, "nemico"),
    "EFFECT_DEFENSE_DOWN_2": ("stat", "dif", -2, "nemico"),
    "EFFECT_SPEED_DOWN": ("stat", "vel", -1, "nemico"),
    "EFFECT_SPEED_DOWN_2": ("stat", "vel", -2, "nemico"),
    "EFFECT_ACCURACY_DOWN": ("stat", "precisione", -1, "nemico"),
    "EFFECT_SPECIAL_DEFENSE_DOWN_2": ("stat", "difsp", -2, "nemico"),
    "EFFECT_SLEEP": ("stato", "son"),
    "EFFECT_POISON": ("stato", "vel"),
    "EFFECT_TOXIC": ("stato", "vel"),
    "EFFECT_PARALYZE": ("stato", "par"),
    "EFFECT_WILL_O_WISP": ("stato", "sco"),
    "EFFECT_POISON_HIT": ("hit_stato", "vel"),
    "EFFECT_POISON_FANG": ("hit_stato", "vel"),
    "EFFECT_POISON_TAIL": ("hit_stato", "vel"),
    "EFFECT_TWINEEDLE": ("hit_stato", "vel"),
    "EFFECT_PARALYZE_HIT": ("hit_stato", "par"),
    "EFFECT_THUNDER": ("hit_stato", "par"),
    "EFFECT_BURN_HIT": ("hit_stato", "sco"),
    "EFFECT_BLAZE_KICK": ("hit_stato", "sco"),
    "EFFECT_FREEZE_HIT": ("hit_stato", "gel"),
    "EFFECT_THAW_HIT": ("hit_stato", "sco"),
    "EFFECT_SPEED_DOWN_HIT": ("hit_stat", "vel", -1, "nemico"),
    "EFFECT_DEFENSE_DOWN_HIT": ("hit_stat", "dif", -1, "nemico"),
    "EFFECT_SPECIAL_DEFENSE_DOWN_HIT": ("hit_stat", "difsp", -1, "nemico"),
    "EFFECT_SPECIAL_ATTACK_DOWN_HIT": ("hit_stat", "atsp", -1, "nemico"),
    "EFFECT_ATTACK_DOWN_HIT": ("hit_stat", "att", -1, "nemico"),
    "EFFECT_ACCURACY_DOWN_HIT": ("hit_stat", "precisione", -1, "nemico"),
    "EFFECT_ATTACK_UP_HIT": ("hit_stat", "att", 1, "se"),
    "EFFECT_DEFENSE_UP_HIT": ("hit_stat", "dif", 1, "se"),
    "EFFECT_OVERHEAT": ("hit_stat", "atsp", -2, "se"),
    "EFFECT_ABSORB": ("drain", 0.5),
    "EFFECT_DREAM_EATER": ("drain", 0.5),
    "EFFECT_RECOIL": ("recoil", 0.25),
    "EFFECT_DOUBLE_EDGE": ("recoil", 1 / 3),
    "EFFECT_RESTORE_HP": ("heal", 0.5),
    "EFFECT_SOFTBOILED": ("heal", 0.5),
    "EFFECT_MORNING_SUN": ("heal", 0.5),
    "EFFECT_SYNTHESIS": ("heal", 0.5),
    "EFFECT_MOONLIGHT": ("heal", 0.5),
    "EFFECT_REST": ("heal", 1.0),
}

ANIM_BY_TYPE = {
    "FIRE": "fiamma", "WATER": "onda", "ICE": "onda", "ELECTRIC": "lampo",
    "GRASS": "foglie", "ROCK": "roccia", "GROUND": "roccia", "STEEL": "roccia",
}
POWDER_MOVES = {"POISON_POWDER", "STUN_SPORE", "SLEEP_POWDER", "SPORE", "COTTON_SPORE"}


def parse_moves(src: Path) -> dict[str, dict]:
    """Un blocco [MOVE_X] = { ... } per mossa da src/data/battle_moves.h."""
    text = read(src / "src" / "data" / "battle_moves.h")
    out: dict[str, dict] = {}
    for m in re.finditer(r"\[MOVE_([A-Z0-9_]+)\]\s*=\s*\{(.*?)\}", text, re.S):
        token, body = m.group(1), m.group(2)
        if token == "NONE":
            continue

        def field(name, default="0"):
            mm = re.search(rf"\.{name}\s*=\s*([^,\n]+)", body)
            return mm.group(1).strip() if mm else default
        out[token] = {
            "effect": field("effect", "EFFECT_HIT"),
            "power": int(field("power")),
            "type": (field("type", "TYPE_NORMAL")).replace("TYPE_", ""),
            "accuracy": int(field("accuracy")),
            "pp": int(field("pp") or "0"),
            "chance": int(field("secondaryEffectChance")),
            "priority": int(field("priority")),
            "target": field("target"),
            "flags": re.findall(r"FLAG_\w+", field("flags")),
        }
    return out


def parse_learnsets(src: Path) -> dict[str, list]:
    """SPECIES_X → [[livello, MOVE_Y], ...] da level_up_learnsets.h."""
    ptr = read(src / "src" / "data" / "pokemon" / "level_up_learnset_pointers.h")
    sp2arr = {m.group(1): m.group(2) for m in
              re.finditer(r"\[SPECIES_([A-Z0-9_]+)\]\s*=\s*(s\w+LevelUpLearnset)", ptr)}
    lu = read(src / "src" / "data" / "pokemon" / "level_up_learnsets.h")
    arr2moves: dict[str, list] = {}
    for m in re.finditer(r"(s\w+LevelUpLearnset)\[\]\s*=\s*\{(.*?)\}", lu, re.S):
        pairs = re.findall(r"LEVEL_UP_MOVE\(\s*(\d+)\s*,\s*MOVE_([A-Z0-9_]+)\)", m.group(2))
        arr2moves[m.group(1)] = [[int(lvl), mv] for lvl, mv in pairs]
    return {sp: arr2moves.get(arr, []) for sp, arr in sp2arr.items()}


def load_translations() -> dict[str, dict]:
    path = Path(__file__).with_name("emerald_mosse_it.json")
    return json.loads(path.read_text(encoding="utf-8"))


def move_entry(const: str, data: dict, tr: dict) -> dict:
    """Converte una mossa del decomp nel formato mosse.json del progetto."""
    power = data["power"]
    categoria = "danno" if power > 0 else "stato"
    tipo = TYPES[data["type"]]
    it = tr.get(const, {})
    entry = {
        "nome": it.get("nome", const.replace("_", " ").title()),
        "tipo": tipo,
        "categoria": categoria,
        "potenza": power,
        "precisione": data["accuracy"],
        "pp": data["pp"],
        "emerald": {
            "effetto": data["effect"],
            "probabilita": data["chance"],
            "bersaglio": data["target"],
            "flag": data["flags"],
        },
    }
    if data["priority"]:
        entry["priorita"] = data["priority"]

    effetto = None
    spec = EFFECT_MAP.get(data["effect"])
    if const == "BOUNCE":
        spec = ("hit_stato", "par")
    if spec:
        kind = spec[0]
        if kind == "stat" and categoria == "stato":
            effetto = {"statistica": spec[1], "stadi": spec[2], "bersaglio": spec[3]}
        elif kind == "stato" and categoria == "stato":
            effetto = {"stato": spec[1]}
        elif kind == "hit_stat" and categoria == "danno":
            effetto = {"statistica": spec[1], "stadi": spec[2], "bersaglio": spec[3],
                       "probabilita": data["chance"] or 100}
        elif kind == "hit_stato" and categoria == "danno":
            effetto = {"stato": spec[1], "probabilita": data["chance"] or 100}
        elif kind == "drain" and categoria == "danno":
            effetto = {"assorbe": spec[1]}
        elif kind == "recoil" and categoria == "danno":
            effetto = {"contraccolpo": spec[1]}
        elif kind == "heal":
            effetto = {"cura": spec[1]}
    if effetto:
        entry["effetto"] = effetto

    if categoria == "stato":
        entry["animazione"] = "polvere" if const in POWDER_MOVES else "aura"
    else:
        entry["animazione"] = ANIM_BY_TYPE.get(data["type"], "colpo")

    if it.get("descrizione"):
        entry["descrizione"] = it["descrizione"]
    return entry


def build_moves(src: Path, out: Path) -> int:
    """Scrive out/mosse.json con tutte le mosse del decomp nel formato del progetto."""
    moves = parse_moves(src)
    tr = load_translations()
    table = {MOVE_PREFIX + const_slug(c): move_entry(c, d, tr) for c, d in moves.items()}
    out.mkdir(parents=True, exist_ok=True)
    (out / "mosse.json").write_text(
        json.dumps(table, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return len(table)


def build_learnsets(src: Path, out: Path, info: dict) -> int:
    """Scrive out/learnset.json: per ogni creatura presente, il moveset reale per livello."""
    learnsets = parse_learnsets(src)
    pokedir = src / "graphics" / "pokemon"
    table: dict[str, list] = {}
    for token in info:
        if find_part(pokedir / slug_species(token), "front.png") is None:
            continue
        rows = learnsets.get(token, [])
        if not rows:
            continue
        table[const_slug(token)] = [[lvl, MOVE_PREFIX + const_slug(mv)] for lvl, mv in rows]
    out.mkdir(parents=True, exist_ok=True)
    (out / "learnset.json").write_text(
        json.dumps(table, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return len(table)


# ————————————————————————————————————————————————— scrittura del pacchetto

def copy_png(source: Path, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, dest)


def find_part(source: Path, name: str) -> Path | None:
    """Il file dentro la cartella della specie o nella prima forma (unown, castform)."""
    if (source / name).exists():
        return source / name
    for form in sorted(p for p in source.iterdir() if p.is_dir()) if source.exists() else []:
        if (form / name).exists():
            return form / name
    return None


def build_creatures(src: Path, out: Path, info: dict, evolutions: dict, names: dict) -> int:
    """Una cartella per specie che ha un front.png (anche dentro una forma)."""
    pokedir = src / "graphics" / "pokemon"
    parts = (("front.png", "fronte.png"), ("back.png", "retro.png"),
             ("icon.png", "mappa.png"), ("anim_front.png", "movimento.png"),
             ("footprint.png", "impronta.png"))
    count = 0
    for token, data in info.items():
        folder = slug_species(token)
        source = pokedir / folder
        if find_part(source, "front.png") is None:
            continue
        dest = out / "creature" / folder
        for src_name, dest_name in parts:
            found = find_part(source, src_name)
            if found is not None:
                copy_png(found, dest / dest_name)
        sheet = {
            "nome": names.get(token, folder.replace("_", " ").title()),
            "tipi": data.get("tipi", ["Normale"]),
            "base": data["base"],
            "cattura": data.get("cattura", 120),
            "esperienza": data.get("esperienza", 64),
            "crescita": data.get("crescita", "medio-veloce"),
        }
        evo = evolutions.get(token)
        if evo and (pokedir / evo["in"] / "front.png").exists():
            sheet["evoluzione"] = evo
        (dest / "scheda.json").write_text(
            json.dumps(sheet, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        count += 1
    return count


def build_characters(src: Path, out: Path) -> int:
    """Fogli overworld 144×N (9 pose) da object_events/pics/people, anche nelle sottocartelle."""
    from PIL import Image
    people = src / "graphics" / "object_events" / "pics" / "people"
    dest = out / "personaggi"
    count = 0

    def ok(path: Path) -> bool:
        with Image.open(path) as im:
            w, h = im.size
        return (w == 144 and h in (16, 32)) or (w == 48 and h in (96, 128))

    for path in sorted(people.glob("*.png")):
        if ok(path):
            copy_png(path, dest / path.name)
            count += 1
    for sub in sorted(p for p in people.iterdir() if p.is_dir()):
        walking = sub / "walking.png"
        if walking.exists() and ok(walking):
            copy_png(walking, dest / f"{sub.name}.png")
            count += 1
        else:
            for path in sorted(sub.glob("*.png")):
                if path.name != "walking.png" and ok(path):
                    copy_png(path, dest / f"{sub.name}-{path.name}")
                    count += 1
    return count


def build_items(src: Path, out: Path) -> int:
    icons = src / "graphics" / "items" / "icons"
    if not icons.exists():
        return 0
    count = 0
    for path in sorted(icons.glob("*.png")):
        copy_png(path, out / "oggetti" / path.name)
        count += 1
    return count


def build_trainers(src: Path, out: Path) -> int:
    fronts = src / "graphics" / "trainers" / "front_pics"
    if not fronts.exists():
        return 0
    count = 0
    for path in sorted(fronts.glob("*.png")):
        copy_png(path, out / "immagini" / "ritratti" / "allenatori" / path.name)
        count += 1
    return count


def write_manifest(out: Path):
    manifest = {
        "id": "emerald",
        "nome": "Pokémon Emerald",
        "versione": "1",
        "autore": "Game Freak / Nintendo (grafica); pokeemerald (decomp)",
        "licenza": "Grafica proprietaria Nintendo — solo per uso personale/non commerciale",
        "prefisso": "emerald-",
        "origine": "decomp pokeemerald, convertito da tools/gba-assets/emerald.py",
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "pacchetto.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_readme(out: Path, counts: dict):
    lines = [
        "# Pokémon Emerald — pacchetto generato",
        "",
        "Generato da `tools/gba-assets/emerald.py` dal decomp pokeemerald. Non modificare a mano.",
        "",
        "Contenuto:",
        f"- creature: {counts['creature']}",
        f"- personaggi: {counts['personaggi']}",
        f"- oggetti: {counts['oggetti']}",
        f"- allenatori (immagini/ritratti): {counts['allenatori']}",
        "",
        "Le mosse non sono incluse: le mosse del progetto sono procedurali e non",
        "corrispondono a quelle reali di Emerald, quindi l'importatore genera una lista",
        "mosse adatta ai tipi di ogni creatura.",
    ]
    (out / "LEGGIMI.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Converte pokeemerald in un pacchetto PoketRole.")
    parser.add_argument("sorgente", help="cartella del decomp pokeemerald")
    parser.add_argument("--out", default=str(ROOT / "emerald"), help="cartella del pacchetto")
    parser.add_argument("--solo-mosse", action="store_true",
                        help="scrive solo mosse.json e learnset.json dentro --out (aggiuntivo, "
                             "non tocca gli altri file del pacchetto)")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    src = Path(args.sorgente).resolve()
    out = Path(args.out).resolve()
    if not (src / "graphics" / "pokemon").exists():
        sys.exit(f"{src}: non sembra un decomp pokeemerald (manca graphics/pokemon)")

    info = parse_species_info(src)

    if args.solo_mosse:
        n_moves = build_moves(src, out)
        n_learn = build_learnsets(src, out, info)
        print(f"Scritti mosse.json ({n_moves} mosse) e learnset.json ({n_learn} creature) in {out}")
        return

    evolutions = parse_evolutions(src)
    names = parse_names(src)

    write_manifest(out)
    counts = {
        "creature": build_creatures(src, out, info, evolutions, names),
        "personaggi": build_characters(src, out),
        "oggetti": build_items(src, out),
        "allenatori": build_trainers(src, out),
        "mosse": build_moves(src, out),
        "learnset": build_learnsets(src, out, info),
    }
    write_readme(out, counts)

    print(f"Pacchetto scritto in {out}")
    for kind, n in counts.items():
        print(f"  {kind:12} {n}")


if __name__ == "__main__":
    main()
