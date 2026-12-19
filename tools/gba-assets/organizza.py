"""Riordina gba-source per categorie e prepara gli sprite per il motore PoketRole.

Uso, dalla radice del repository:
    python tools/gba-assets/organizza.py            # riordina + anteprime + sprite di gioco
    python tools/gba-assets/organizza.py --solo-indice

1. Sposta ogni PNG piatto (sprite_N.png, tile_N.png, ...) in una cartella per categoria
   con un nome leggibile. La corrispondenza è in gba-source/indice.csv, quindi
   l'operazione si può ripetere o annullare.
2. Crea un'anteprima per ogni cartella in gba-source/_anteprime/.
3. Converte le strisce di camminata da 9 pose (16x32) nel foglio 3x4 del motore
   e le registra in assets/borgo-limelume/gioco.json.
"""

import csv
import json
import shutil
import sys
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "gba-source"
CATALOG = ROOT / "local-data" / "revisione-grafica" / "catalogo.csv"
INDEX = SRC / "indice.csv"
GAME = ROOT / "assets" / "borgo-limelume"
GAME_SPRITES = GAME / "sprites" / "gba-source"

# Ruoli neutri per i personaggi (i nomi del catalogo erano provvisori).
ABITANTI = {
    "artist": "artista", "beauty": "signora-elegante", "black-belt": "lottatore",
    "boy-1": "ragazzo-1", "boy-2": "ragazzo-2", "boy-3": "ragazzo-3",
    "bug-catcher": "entomologo", "cameraman": "operatore", "camper": "campeggiatore",
    "contest-judge": "giudice-gare", "cook": "cuoco", "devon-employee": "impiegato",
    "drake": "custode-4", "glacia": "custode-3", "phoebe": "custode-2", "sidney": "custode-1",
    "expert-f": "esperta", "expert-m": "esperto", "fat-man": "uomo-robusto", "fisherman": "pescatore",
    "anabel": "maestro-sfide-1", "brandon": "maestro-sfide-2", "greta": "maestro-sfide-3",
    "lucy": "maestro-sfide-4", "noland": "maestro-sfide-5", "spenser": "maestro-sfide-6",
    "tucker": "maestro-sfide-7", "gameboy-kid": "ragazzo-videogioco", "gentleman": "gentiluomo",
    "girl-1": "ragazza-1", "girl-2": "ragazza-2", "girl-3": "ragazza-3",
    "brawly": "capopalestra-1", "flannery": "capopalestra-2", "juan": "capopalestra-3",
    "liza": "capopalestra-4", "norman": "capopalestra-5", "roxanne": "capopalestra-6",
    "tate": "capopalestra-7", "wattson": "capopalestra-8", "winona": "capopalestra-9",
    "hex-maniac": "occultista", "hiker": "escursionista", "hot-springs-old-woman": "anziana-terme",
    "lass": "ragazzina", "leaf": "viaggiatrice-ospite", "link-receptionist": "addetta-collegamenti",
    "little-boy": "bambino-1", "little-girl": "bambina", "man-1": "uomo-1", "man-2": "uomo-2",
    "man-3": "uomo-3", "man-4": "uomo-4", "man-5": "uomo-5", "maniac": "collezionista",
    "mart-employee": "commesso", "mauville-old-man-1": "anziano-2", "mauville-old-man-2": "anziano-3",
    "mom": "madre", "mystery-event-deliveryman": "fattorino", "ninja-boy": "ninja",
    "nurse": "infermiera", "old-man": "anziano-1", "old-woman": "anziana",
    "picnicker": "gitante", "pokefan-f": "appassionata", "pokefan-m": "appassionato",
    "prof-birch": "professore", "psychic-m": "sensitivo", "quinty-plump": "gemelli-tondi",
    "red": "viaggiatore-ospite", "reporter-f": "giornalista", "reporter-m": "giornalista-2",
    "rich-boy": "ragazzo-ricco", "rooftop-sale-woman": "venditrice", "rs-little-boy": "bambino-2",
    "running-triathlete-f": "podista-f", "running-triathlete-m": "podista-m", "sailor": "marinaio",
    "school-kid-m": "scolaro", "scientist-1": "scienziato-1", "scientist-2": "scienziato-2",
    "scott": "osservatore", "steven": "campione", "swimmer-f": "nuotatrice", "teala": "assistente",
    "aqua-member-f": "banda-onde-f", "aqua-member-m": "banda-onde-m", "archie": "capo-banda-onde",
    "magma-member-f": "banda-lava-f", "magma-member-m": "banda-lava-m", "maxie": "capo-banda-lava",
    "tuber-f": "bambina-salvagente", "tuber-m": "bambino-salvagente",
    "tuber-m-swimming": "bambino-salvagente-nuota", "twin": "gemella",
    "union-room-attendant": "addetto-sala", "unused-woman": "donna-6", "wallace": "campione-acque",
    "wally": "amico-gracile", "woman-1": "donna-1", "woman-2": "donna-2", "woman-3": "donna-3",
    "woman-4": "donna-4", "woman-5": "donna-5", "youngster": "ragazzino",
}
AZIONI = {
    "decorating": "arreda", "field-move": "interagisce", "fishing": "pesca", "running": "corre",
    "surfing": "naviga", "underwater": "s-immerge", "walking": "cammina", "watering": "annaffia",
}
RACCOLTA = {
    "duello": "effetti/lotta", "effetti-da-campo": "effetti/mappa", "transizioni": "effetti/transizioni",
    "animazioni-interne": "effetti/interni", "meccanismi": "effetti/meccanismi", "ingresso": "effetti/ingresso",
    "fondali": "scenari/fondali", "paesaggio": "scenari/paesaggio", "scene": "scenari/scene",
    "prologo": "scenari/prologo", "ritratti": "scenari/ritratti",
    "arbusti": "ambienti/decorazioni/arbusti", "segnaletica": "ambienti/decorazioni/segnaletica",
    "frutti": "oggetti/frutti",
}


def categorize(path: str) -> str:
    p = path.split("/")
    top, rest = p[0], p[1:]
    if top == "viaggio":
        sub = rest[0]
        if sub == "esploratore":
            return "/".join(["personaggi", "protagonista", *rest[1:]])
        if sub == "compagna":
            return "/".join(["personaggi", "compagna", *rest[1:]])
        if sub == "cicli":
            return "/".join(["personaggi", "biciclette", *rest[1:]])
        if sub == "prologo":
            return "/".join(["scenari", "prologo", *rest[1:]])
        if sub == "personaggi":
            if len(rest) == 3:
                group, stem = rest[1], rest[2].removesuffix(".png")
                if group == "compagna":
                    return f"personaggi/compagna/{AZIONI.get(stem, stem)}.png"
                if group == "ruby-sapphire-compagna":
                    return f"personaggi/compagna/{AZIONI.get(stem, stem)}-abito-alternativo.png"
                return f"personaggi/abitanti/{ABITANTI.get(stem, stem)}.png"
            stem = rest[1].removesuffix(".png")
            return f"personaggi/abitanti/{ABITANTI.get(stem, stem)}.png"
    if top == "bestiario":
        if rest[0] == "scene":
            return "/".join(["scenari", "creature", *rest[1:]])
        return "/".join(["creature", *rest])
    if top == "ambienti":
        if len(rest) == 1:
            sub = "arene" if rest[0].startswith("arena-") else "tileset"
            return f"ambienti/{sub}/{rest[0]}"
        return "/".join(["ambienti", *rest])
    if top == "raccolta":
        return "/".join([RACCOLTA[rest[0]], *rest[1:]])
    if top == "strumenti":
        return "/".join(["oggetti", "strumenti" if rest[0] == "vari" else rest[0], *rest[1:]])
    if top == "tipografia":
        return "/".join(["caratteri", *rest])
    if top == "interfaccia":
        if len(rest) == 1:
            return f"interfaccia/elementi/{rest[0]}"
        return "/".join(["interfaccia", *rest])
    raise ValueError(path)


def build_index():
    rows = []
    seen = set()
    for r in csv.DictReader(CATALOG.open(encoding="utf-8")):
        new = categorize(r["percorso"])
        if new in seen:
            raise SystemExit(f"Percorso duplicato: {new}")
        seen.add(new)
        rows.append({"file_originale": r["file_precedente"], "percorso": new,
                     "larghezza": r["larghezza"], "altezza": r["altezza"]})
    return rows


def move(rows):
    # Posizione attuale di ogni file: piatta, oppure quella dell'indice precedente.
    previous = {}
    if INDEX.exists():
        for r in csv.DictReader(INDEX.open(encoding="utf-8")):
            previous[r["file_originale"]] = SRC / r["percorso"]
    moved = 0
    for r in rows:
        old, new = SRC / r["file_originale"], SRC / r["percorso"]
        if new.exists():
            continue
        if not old.exists():
            old = previous.get(r["file_originale"], old)
        if not old.exists():
            raise SystemExit(f"Manca {r['file_originale']} e anche {r['percorso']}")
        new.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(old, new)
        moved += 1
    with INDEX.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["file_originale", "percorso", "larghezza", "altezza"])
        w.writeheader()
        w.writerows(sorted(rows, key=lambda r: r["percorso"]))
    return moved


def rgba(path: Path, key_index0: bool) -> Image.Image:
    im = Image.open(path)
    if im.mode == "P":
        transparent = im.info.get("transparency")
        idx = im.copy()
        out = im.convert("RGBA")
        if key_index0 or transparent == 0:
            # point() su un'immagine P agisce sulla palette: si lavora sui byte degli indici.
            mask = Image.frombytes("L", idx.size, bytes(0 if v == 0 else 255 for v in idx.tobytes()))
            out.putalpha(mask)
        return out
    return im.convert("RGBA")


SPRITE_DIRS = ("personaggi/", "creature/", "effetti/", "oggetti/", "scenari/creature/")


def contact_sheets(rows):
    out = SRC / "_anteprime"
    out.mkdir(exist_ok=True)
    groups = defaultdict(list)
    for r in rows:
        parts = r["percorso"].split("/")
        if parts[0] == "creature" and parts[-1] != "fronte.png":
            continue  # una sola posa per creatura, altrimenti il foglio diventa illeggibile
        key = parts[0] if parts[0] == "creature" else "/".join(parts[:2]) if len(parts) > 2 else parts[0]
        groups[key].append(r["percorso"])
    for key, paths in sorted(groups.items()):
        paths.sort()
        cell, label, cols = 96, 12, 10
        rows_n = (len(paths) + cols - 1) // cols
        sheet = Image.new("RGBA", (cols * cell, rows_n * (cell + label)), (54, 58, 66, 255))
        draw = ImageDraw.Draw(sheet)
        for i, rel in enumerate(paths):
            im = rgba(SRC / rel, key_index0=rel.startswith(SPRITE_DIRS))
            if rel.startswith("personaggi/") and im.height in (16, 32) and im.width in (48, 144):
                im = im.crop((0, 0, 16, im.height))  # prima posa della striscia
            im.thumbnail((cell - 4, cell - 4), Image.NEAREST)
            if im.width * 2 <= cell - 4 and im.height * 2 <= cell - 4:
                k = min((cell - 4) // im.width, (cell - 4) // im.height)
                im = im.resize((im.width * k, im.height * k), Image.NEAREST)
            x, y = (i % cols) * cell, (i // cols) * (cell + label)
            sheet.alpha_composite(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
            name = rel.split("/")[-1].removesuffix(".png")
            if key == "creature":
                name = rel.split("/")[1]
            draw.text((x + 2, y + cell), name[:16], fill=(230, 230, 230, 255))
        sheet.save(out / (key.replace("/", "--") + ".png"))
    return len(groups)


def walk_sheet(path: Path) -> Image.Image | None:
    """Striscia di pose 16xH: 0 giù, 1 su, 2 sinistra, 3-4 passi giù, 5-6 su, 7-8 sinistra."""
    im = rgba(path, key_index0=True)
    h = im.height
    if h not in (16, 32) or im.width not in (48, 144):
        return None
    f = [im.crop((i * 16, 0, i * 16 + 16, h)) for i in range(im.width // 16)]
    if len(f) == 3:
        f += [f[0], f[0], f[1], f[1], f[2], f[2]]
    flip = lambda x: x.transpose(Image.FLIP_LEFT_RIGHT)
    grid = [
        [f[0], f[3], f[4]],                   # giù
        [f[2], f[7], f[8]],                   # sinistra
        [flip(f[2]), flip(f[7]), flip(f[8])],  # destra
        [f[1], f[5], f[6]],                   # su
    ]
    sheet = Image.new("RGBA", (48, 4 * h), (0, 0, 0, 0))
    for r, row in enumerate(grid):
        for c, cell in enumerate(row):
            sheet.alpha_composite(cell, (c * 16, r * h))
    return sheet


def game_sprites(rows):
    sources = {"protagonista": "personaggi/protagonista/cammina-abito-alternativo.png",
               "compagna": "personaggi/compagna/cammina.png"}
    for r in rows:
        if r["percorso"].startswith("personaggi/abitanti/"):
            sources[r["percorso"].split("/")[-1].removesuffix(".png")] = r["percorso"]
    # La striscia del protagonista con l'abito base non c'è: si usa quella disponibile.
    registered = {}
    for name, rel in sorted(sources.items()):
        sheet = walk_sheet(SRC / rel)
        if sheet is None:
            continue
        target = GAME_SPRITES / "personaggi" / f"{name}.png"
        target.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(target)
        registered[f"gba-{name}"] = {
            "immagine": target.relative_to(GAME).as_posix(),
            "larghezza": 16, "altezza": sheet.height // 4, "camminata": True,
        }
    data_path = GAME / "gioco.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))
    data["sprite"] = {k: v for k, v in data["sprite"].items() if not k.startswith("gba-")}
    data["sprite"].update(registered)
    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return registered


def main():
    rows = build_index()
    moved = move(rows)
    print(f"Spostati {moved} file, indice con {len(rows)} voci in {INDEX.relative_to(ROOT)}")
    if "--solo-indice" in sys.argv:
        return
    print(f"Anteprime create: {contact_sheets(rows)}")
    print(f"Sprite registrati in gioco.json: {len(game_sprites(rows))}")


if __name__ == "__main__":
    main()
