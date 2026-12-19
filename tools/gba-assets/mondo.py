"""Costruisce l'Arcipelago dei Lumi: un mondo giocabile fatto con la grafica di gba-source.

Uso, dalla radice del repository (dopo organizza.py):
    python tools/gba-assets/mondo.py

Cosa produce, dentro assets/borgo-limelume (struttura descritta in docs/PACCHETTI-ASSET.md):
- pacchetti/arcipelago/…          il pacchetto «arcipelago»: copie RGBA delle sole immagini usate
                                  (indice 0 della palette → trasparente), ordinate per tipo
                                  (tileset, personaggi, creature, oggetti, decorazioni, effetti, immagini);
- pacchetti/arcipelago/tileset/…  un atlante Tiled per ogni foglio di ambienti, più animazioni e impronte;
- tiled/arcipelago/*.tmj          una mappa per ogni foglio: 36 zone esterne su una griglia collegata,
                                  interni, palestre, rifugi e il fondale;
- gioco.json                      specie, mosse, animazioni, oggetti, sprite e sfondi di lotta.
  Le voci già presenti restano: il generatore sostituisce solo quelle con `"pacchetto": "arcipelago"`.

Il risultato è deterministico: rilanciarlo rigenera gli stessi file.
"""

from __future__ import annotations

import colorsys
import hashlib
import json
import os
import random
import re
import subprocess
import sys
from collections import Counter, defaultdict, deque
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mondo_dati import (  # noqa: E402
    CAPSULE, COLLEZIONE, DESCRIZIONE_PAROLA, DOPO, FRASI, INTERNI, LUOGHI, MODIFICATORI, PALESTRE,
    RADICI_MOSSE, SCONFITTE, SFIDE, STATO_PER_TIPO, STRUMENTI, TIPO_PAROLA,
)
from organizza import GAME, SRC, rgba, walk_sheet  # noqa: E402

T = 16
PACK = "arcipelago"
OUT = GAME / "pacchetti" / PACK
TILED = GAME / "tiled" / PACK
TSDIR = OUT / "tileset"
# Dove finisce ogni cartella di gba-source dentro il pacchetto (vince la prima corrispondenza).
DEST = [
    ("ambienti/arene/", "immagini/arene/"), ("ambienti/decorazioni/", "decorazioni/"),
    ("ambienti/rifugio/oggetti/", "decorazioni/rifugio/"), ("ambienti/", "tileset/fogli/"),
    ("caratteri/", "immagini/caratteri/"), ("interfaccia/", "immagini/interfaccia/"),
    ("scenari/creature/", "decorazioni/creature/"), ("scenari/", "immagini/"),
    ("creature/", "creature/"), ("effetti/", "effetti/"), ("oggetti/", "oggetti/"), ("personaggi/", "personaggi/"),
]
COPIED: dict[str, str] = {}  # percorso nel progetto → percorso in gba-source


def dest(rel: str) -> str:
    """Percorso dentro il pacchetto per un file di gba-source."""
    for prefix, target in DEST:
        if rel.startswith(prefix):
            return target + rel[len(prefix):]
    return "varie/" + rel


def generated(entry) -> bool:
    """Voce di gioco.json creata da questo generatore (anche nel formato precedente con `gba: true`)."""
    return isinstance(entry, dict) and (entry.get("pacchetto") == PACK or bool(entry.get("gba")))
W_OUT, H_OUT = 30, 22  # misura di tutte le zone esterne: si collegano senza scostamenti


def seeded(*parts) -> random.Random:
    return random.Random(int(hashlib.md5("/".join(map(str, parts)).encode()).hexdigest()[:12], 16))


USED: set[str] = set()


def use(rel: str, key0: bool = True) -> str:
    """Copia un PNG di gba-source nel progetto (RGBA) e restituisce il percorso relativo al progetto."""
    USED.add(rel)
    source, target = SRC / rel, OUT / dest(rel)
    COPIED[target.relative_to(GAME).as_posix()] = rel
    if not target.exists() or target.stat().st_mtime < source.stat().st_mtime:
        target.parent.mkdir(parents=True, exist_ok=True)
        rgba(source, key0).save(target)
    return target.relative_to(GAME).as_posix()


def derive(rel: str, name: str, make) -> str:
    """Immagine ricavata da un file di gba-source (es. fotogramma o specchio), salvata accanto alle copie."""
    USED.add(rel)
    target = OUT / Path(dest(rel)).parent / name
    COPIED[target.relative_to(GAME).as_posix()] = rel
    if not target.exists() or target.stat().st_mtime < (SRC / rel).stat().st_mtime:
        target.parent.mkdir(parents=True, exist_ok=True)
        make(rgba(SRC / rel, True)).save(target)
    return target.relative_to(GAME).as_posix()


def files(folder: str, pattern: str = "*.png") -> list[str]:
    return sorted(p.relative_to(SRC).as_posix() for p in (SRC / folder).glob(pattern))


def size(rel: str) -> tuple[int, int]:
    with Image.open(SRC / rel) as im:
        return im.size


def write_json(path: Path, data, compact=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=None if compact else 1)
    path.write_text(text + "\n", encoding="utf-8")


def prop(name, value):
    kind = "bool" if isinstance(value, bool) else "int" if isinstance(value, int) else "float" if isinstance(value, float) else "string"
    return {"name": name, "type": kind, "value": value}


def mean_color(im: Image.Image):
    px = [p for p in (im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata()) if p[3] > 0]
    if not px:
        return (0, 0, 0), 0.0
    n = len(px)
    return (sum(p[0] for p in px) // n, sum(p[1] for p in px) // n, sum(p[2] for p in px) // n), n / (im.width * im.height)


def shade(im: Image.Image, factor: float, toward=(0, 0, 0)) -> Image.Image:
    """Mescola i pixel opachi verso un colore (factor 0 = invariato)."""
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (int(r + (toward[0] - r) * factor), int(g + (toward[1] - g) * factor), int(b + (toward[2] - b) * factor), a)
    return out


def hexc(rgb):
    return "#%02x%02x%02x" % tuple(max(0, min(255, int(c))) for c in rgb)


# ————————————————————————————————————————————————————————————— Atlanti degli ambienti

class Atlas:
    """Atlante Tiled ricavato da un foglio di ambienti.

    Righe dell'atlante (8 colonne da 16 px):
      0  fascia superiore (terreno all'aperto, parete negli interni)
      1  fascia inferiore (sentiero all'aperto, pavimento negli interni)
      2  tetto: alto sx/centro/dx, gronda sx/centro/dx, gradino, zerbino
      3  facciata: muro sx/centro/dx, finestra, porta, quattro varianti di terreno
      4… le celle del foglio, copiate così come sono (arredi con sfondo trasparente)
    """

    def __init__(self, slug: str, rel: str):
        self.slug, self.rel = slug, rel
        src = rgba(SRC / rel, True)
        indexed = Image.open(SRC / rel)
        w, h = src.size
        header = 48 if h >= 64 else 16
        if header == 48:
            band_a, band_b = src.crop((0, 4, 128, 20)), src.crop((0, 28, 128, 44))
        else:
            band_a = src.crop((0, 0, 128, 16))
            band_b = shade(band_a, 0.28)
        base_a, _ = mean_color(band_a.crop((16, 0, 128, 16)))
        base_b, _ = mean_color(band_b.crop((16, 0, 128, 16)))

        def band_tiles(band, base):
            tiles = []
            for i in range(8):
                x = 16 * (i if i else 4)
                tile = Image.new("RGBA", (T, T), base + (255,))
                tile.alpha_composite(band.crop((x, 0, x + T, T)))
                tiles.append(tile)
            return tiles

        a_tiles, b_tiles = band_tiles(band_a, base_a), band_tiles(band_b, base_b)
        self.color_a, self.color_b = base_a, base_b

        # Celle: righe intere da 32 px, poi un'eventuale riga parziale da 16 px (banconi).
        cells, partial = [], []
        y = header
        while y + 32 <= h:
            for cx in range(0, w, 32):
                cells.append((cx, y))
            y += 32
        if h - y >= 16:
            partial = [(cx, y) for cx in range(0, w, 32)]
        self.kinds = []
        for cx, cy in cells:
            box = indexed.crop((cx, cy, cx + 32, cy + 32))
            data = box.tobytes()
            empty = data.count(0) / len(data)
            color, _ = mean_color(src.crop((cx, cy, cx + 32, cy + 32)))
            r, g, b = color
            self.kinds.append("O" if empty > 0.15 else "G" if g > r + 15 and g > b else "S")

        rows = 4 + 2 * ((len(cells) + 3) // 4) + (1 if partial else 0)
        self.image = Image.new("RGBA", (128, rows * T), (0, 0, 0, 0))
        for i, tile in enumerate(a_tiles):
            self.image.alpha_composite(tile, (i * T, 0))
        for i, tile in enumerate(b_tiles):
            self.image.alpha_composite(tile, (i * T, T))
        self._structures(a_tiles, b_tiles, src)
        for i, (cx, cy) in enumerate(cells):
            col, row = (i % 4) * 2, 4 + (i // 4) * 2
            self.image.alpha_composite(src.crop((cx, cy, cx + 32, cy + 32)), (col * T, row * T))
        self.cell_tiles = []
        for i in range(len(cells)):
            col, row = (i % 4) * 2, 4 + (i // 4) * 2
            base = row * 8 + col
            self.cell_tiles.append((base, base + 1, base + 8, base + 9))
        self.counter_tiles = []
        if partial:
            row = rows - 1
            for i, (cx, cy) in enumerate(partial):
                self.image.alpha_composite(src.crop((cx, cy, cx + 32, cy + 16)), (i * 32, row * T))
                self.counter_tiles.append((row * 8 + i * 2, row * 8 + i * 2 + 1))
        self.tilecount = rows * 8

    def _structures(self, a_tiles, b_tiles, src):
        colors = sorted({p[:3] for p in src.getdata() if p[3]}, key=lambda c: c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11)
        dark, light = colors[0], colors[-1]
        roof = shade(b_tiles[2], 0.35, dark)
        d = ImageDraw.Draw(roof)
        for y in range(3, T, 4):  # tegole
            d.line((0, y, T, y), fill=dark + (255,))
        for x0 in range(0, T, 4):
            for y in range(0, T, 8):
                d.point((x0 + (2 if (y // 4) % 2 else 0), y + 1), fill=shade(Image.new("RGBA", (1, 1), dark + (255,)), 0.5, light).getpixel((0, 0)))
        wall = shade(a_tiles[3], 0.35, light)

        def outlined(tile, left=False, right=False, top=False, bottom=False, shadow=False):
            t = tile.copy()
            dd = ImageDraw.Draw(t)
            if top:
                dd.line((0, 0, T - 1, 0), fill=dark + (255,))
            if left:
                dd.line((0, 0, 0, T - 1), fill=dark + (255,))
            if right:
                dd.line((T - 1, 0, T - 1, T - 1), fill=dark + (255,))
            if bottom:
                dd.line((0, T - 1, T - 1, T - 1), fill=dark + (255,))
            if shadow:
                dd.rectangle((0, T - 4, T - 1, T - 1), fill=shade(Image.new("RGBA", (1, 1), dark + (255,)), 0.25).getpixel((0, 0)))
                dd.line((0, T - 5, T - 1, T - 5), fill=dark + (255,))
            return t

        window = wall.copy()
        dw = ImageDraw.Draw(window)
        glass = shade(Image.new("RGBA", (1, 1), light + (255,)), 0.35, (120, 180, 230)).getpixel((0, 0))
        dw.rectangle((3, 3, 12, 11), fill=dark + (255,))
        dw.rectangle((4, 4, 11, 10), fill=glass)
        dw.line((4, 7, 11, 7), fill=dark + (255,))
        dw.line((7, 4, 7, 10), fill=dark + (255,))
        door = wall.copy()
        dd = ImageDraw.Draw(door)
        dd.rectangle((3, 2, 12, 15), fill=dark + (255,))
        dd.rectangle((4, 3, 11, 15), fill=shade(Image.new("RGBA", (1, 1), self.color_b + (255,)), 0.45).getpixel((0, 0)))
        dd.point((10, 9), fill=light + (255,))
        ledge = a_tiles[5].copy()
        dl = ImageDraw.Draw(ledge)
        dl.rectangle((0, 11, T - 1, T - 1), fill=shade(Image.new("RGBA", (1, 1), self.color_a + (255,)), 0.45).getpixel((0, 0)))
        dl.line((0, 11, T - 1, 11), fill=dark + (255,))
        mat = b_tiles[1].copy()
        dm = ImageDraw.Draw(mat)
        dm.rectangle((1, 3, 14, 12), outline=dark + (255,), fill=shade(Image.new("RGBA", (1, 1), self.color_b + (255,)), 0.3, (180, 60, 60)).getpixel((0, 0)))
        row2 = [outlined(roof, left=True, top=True), outlined(roof, top=True), outlined(roof, right=True, top=True),
                outlined(roof, left=True, shadow=True), outlined(roof, shadow=True), outlined(roof, right=True, shadow=True), ledge, mat]
        row3 = [outlined(wall, left=True, bottom=True), outlined(wall, bottom=True), outlined(wall, right=True, bottom=True),
                outlined(window, bottom=True), door, a_tiles[1], a_tiles[2], a_tiles[6]]
        for i, tile in enumerate(row2):
            self.image.alpha_composite(tile, (i * T, 2 * T))
        for i, tile in enumerate(row3):
            self.image.alpha_composite(tile, (i * T, 3 * T))

    # Tile locali con nomi leggibili.
    A = staticmethod(lambda i: i % 8)
    B = staticmethod(lambda i: 8 + i % 8)
    ROOF = {"tl": 16, "tm": 17, "tr": 18, "el": 19, "em": 20, "er": 21}
    LEDGE, MAT = 22, 23
    WALL = {"l": 24, "m": 25, "r": 26}
    WINDOW, DOOR = 27, 28

    def cells_of(self, kind: str):
        return [self.cell_tiles[i] for i, k in enumerate(self.kinds) if k == kind]

    def save(self):
        TSDIR.mkdir(parents=True, exist_ok=True)
        self.image.save(TSDIR / f"{self.slug}.png")
        tiles = []
        for i, kind in enumerate(self.kinds):
            for local in self.cell_tiles[i]:
                if kind == "O":
                    tiles.append({"id": local, "properties": [prop("collisione", True)]})
                elif kind == "G":
                    tiles.append({"id": local, "properties": [prop("comportamento", "erba-alta")]})
        for pair in self.counter_tiles:
            for local in pair:
                tiles.append({"id": local, "properties": [prop("collisione", True)]})
        tiles.sort(key=lambda t: t["id"])
        write_json(TSDIR / f"{self.slug}.tsj", {
            "type": "tileset", "version": "1.10", "tiledversion": "1.10.2", "name": self.slug,
            "tilewidth": T, "tileheight": T, "tilecount": self.tilecount, "columns": 8,
            "image": f"{self.slug}.png", "imagewidth": 128, "imageheight": self.image.height,
            "margin": 0, "spacing": 0, "tiles": tiles,
            "properties": [prop("origine", self.rel)],
        })


class AnimAtlas:
    """Tile animate da effetti/mappa ed effetti/interni, più alcune tessere fisse."""

    COLS = 16

    def __init__(self):
        self.frames: list[Image.Image] = []
        self.anims: list[dict] = []  # {first, frames, kind, source}

    def _add(self, frames: list[Image.Image], source: str, duration: int):
        if not frames:
            return
        first = len(self.frames)
        self.frames.extend(frames)
        color, cover = mean_color(frames[0])
        r, g, b = color
        if cover < 0.6:
            kind = "decoro"
        elif b > r + 20 and b > g - 10:
            kind = "acqua"
        else:
            kind = "pavimento"
        self.anims.append({"first": first, "ids": list(range(first, first + len(frames))), "kind": kind,
                           "source": source, "duration": duration})

    @staticmethod
    def _tile16(im: Image.Image) -> Image.Image:
        if im.size == (T, T):
            return im
        tile = Image.new("RGBA", (T, T), (0, 0, 0, 0))
        if im.width <= 8 and im.height <= 8:
            _, cover = mean_color(im)
            if cover > 0.9:  # texture: ripetuta 2×2
                for x in (0, 8):
                    for y in (0, 8):
                        tile.alpha_composite(im, (x, y))
                return tile
        tile.alpha_composite(im, ((T - im.width) // 2, (T - im.height) // 2))
        return tile

    def build(self):
        for rel in files("effetti/interni", "colonna-*.png"):
            use(rel)
            im = rgba(SRC / rel, True)
            for x in range(0, im.width, T):
                frames = [im.crop((x, y, x + T, y + T)) for y in range(0, im.height - T + 1, T)]
                self._add(frames, rel, 180)
        for rel in files("effetti/interni", "tessera-*.png"):
            use(rel)
            self._add([self._tile16(rgba(SRC / rel, True).crop((0, 0, T, T)))], rel, 0)
        for rel in files("effetti/mappa", "fascia-*.png"):
            use(rel)
            im = rgba(SRC / rel, True)
            fh = 8 if im.height == 8 else T
            fw = fh
            for y in range(0, im.height - fh + 1, fh):
                frames = [self._tile16(im.crop((x, y, x + fw, y + fh))) for x in range(0, im.width - fw + 1, fw)]
                self._add(frames, rel, 160)
        for rel in files("effetti/mappa", "tessera-*.png"):
            use(rel)
            im = rgba(SRC / rel, True)
            if im.width <= T and im.height <= T:
                self._add([self._tile16(im)], rel, 0)
            else:
                for y in range(0, im.height - T + 1, T):
                    for x in range(0, im.width - T + 1, T):
                        self._add([im.crop((x, y, x + T, y + T))], rel, 0)
        for rel in files("ambienti/tileset", "fascia-acqua.png"):
            use(rel)
            im = rgba(SRC / rel, True)
            self._add([im.crop((x, 0, x + T, T)) for x in range(0, im.width, T)], rel, 200)

    def of(self, kind: str, animated: bool | None = None):
        return [a for a in self.anims if a["kind"] == kind and (animated is None or (len(a["ids"]) > 1) == animated)]

    def save(self):
        rows = (len(self.frames) + self.COLS - 1) // self.COLS
        image = Image.new("RGBA", (self.COLS * T, rows * T), (0, 0, 0, 0))
        for i, frame in enumerate(self.frames):
            image.alpha_composite(frame, ((i % self.COLS) * T, (i // self.COLS) * T))
        image.save(TSDIR / "gba-animazioni.png")
        tiles = []
        for a in self.anims:
            entry = {"id": a["first"], "properties": [prop("origine", a["source"])]}
            if a["kind"] == "acqua":
                entry["properties"].append(prop("comportamento", "acqua"))
            if len(a["ids"]) > 1:
                entry["animation"] = [{"tileid": i, "duration": a["duration"]} for i in a["ids"]]
            tiles.append(entry)
        write_json(TSDIR / "gba-animazioni.tsj", {
            "type": "tileset", "version": "1.10", "tiledversion": "1.10.2", "name": "gba-animazioni",
            "tilewidth": T, "tileheight": T, "tilecount": rows * self.COLS, "columns": self.COLS,
            "image": "gba-animazioni.png", "imagewidth": self.COLS * T, "imageheight": rows * T,
            "margin": 0, "spacing": 0, "tiles": tiles,
        })
        self.tilecount = rows * self.COLS


class PrintAtlas:
    """Le impronte delle creature, una tile per specie."""

    COLS = 16

    def __init__(self, species: dict):
        # Una sola impronta per creatura: le forme usano quella della creatura di base.
        self.paths = sorted({v["_impronta"] for v in species.values() if v.get("_impronta")})
        slot = {rel: i for i, rel in enumerate(self.paths)}
        self.index = {sid: slot[v["_impronta"]] for sid, v in species.items() if v.get("_impronta")}
        for v in species.values():
            v.pop("_impronta", None)

    def save(self):
        rows = (len(self.paths) + self.COLS - 1) // self.COLS
        image = Image.new("RGBA", (self.COLS * T, rows * T), (0, 0, 0, 0))
        for i, rel in enumerate(self.paths):
            use(rel)
            print_ = rgba(SRC / rel, True)
            # Impronta scura e semitrasparente, come lasciata sul terreno.
            mark = Image.new("RGBA", print_.size, (40, 32, 24, 0))
            alpha = print_.getchannel("A").point(lambda a: 150 if a else 0)
            mark.putalpha(alpha)
            image.alpha_composite(mark, ((i % self.COLS) * T, (i // self.COLS) * T))
        image.save(TSDIR / "gba-impronte.png")
        write_json(TSDIR / "gba-impronte.tsj", {
            "type": "tileset", "version": "1.10", "tiledversion": "1.10.2", "name": "gba-impronte",
            "tilewidth": T, "tileheight": T, "tilecount": rows * self.COLS, "columns": self.COLS,
            "image": "gba-impronte.png", "imagewidth": self.COLS * T, "imageheight": rows * T,
            "margin": 0, "spacing": 0,
        })
        self.tilecount = rows * self.COLS


# ————————————————————————————————————————————————————————————— Dati di gioco

def syllables(word: str) -> list[str]:
    parts = re.findall(r"[^aeiou]*[aeiou]+(?:[^aeiou]+$)?", word)
    return parts or [word]


def species_name(a: str, b: str) -> str:
    sa, sb = syllables(a), syllables(b)
    left = "".join(sa[:2]) if len(sa) > 1 else sa[0]
    right = "".join(sb[-2:]) if len(sb) > 1 else sb[0]
    name = left + right
    if len(name) > 10:
        name = sa[0] + right
    if len(name) > 10:
        name = sa[0] + sb[-1]
    name = re.sub(r"([aeiou])\1", r"\1", name)
    return name[:1].upper() + name[1:]


def strip_frames(rel: str) -> tuple[int, int, int]:
    """(larghezza, altezza, numero) dei fotogrammi di una striscia di effetti."""
    w, h = size(rel)
    if h > w and h % w == 0:
        return w, w, h // w
    if w > h and w % h == 0:
        return h, h, w // h
    return w, h, 1


TYPE_HUES = [  # (tonalità massima, tipi candidati)
    (15, ["Fuoco", "Lotta"]), (45, ["Terra", "Roccia", "Fuoco"]), (70, ["Elettro", "Coleottero"]),
    (165, ["Erba", "Coleottero", "Veleno"]), (200, ["Ghiaccio", "Acqua"]), (250, ["Acqua", "Volante", "Drago"]),
    (300, ["Psico", "Spettro", "Veleno", "Drago"]), (345, ["Psico", "Lotta", "Fuoco"]), (361, ["Fuoco", "Lotta"]),
]


def build_moves(existing: dict) -> tuple[dict, dict]:
    """Una mossa per ogni animazione di effetti/lotta. Restituisce (mosse, animazioni)."""
    animations, moves = {}, {}
    sources = files("effetti/lotta")
    per_type = defaultdict(list)
    rr = Counter()
    for rel in sources:
        fw, fh, count = strip_frames(rel)
        anim_id = "lotta-" + Path(rel).stem
        animations[anim_id] = {"immagine": use(rel), "larghezza": fw, "altezza": fh,
                               "durata": 70 if count > 1 else 400, "ciclo": False}
        color, _ = mean_color(rgba(SRC / rel, True))
        h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in color))
        if s < 0.18:
            candidates = ["Normale", "Acciaio"] if v > 0.55 else ["Buio", "Spettro", "Acciaio"]
        else:
            deg = h * 360
            candidates = next(c for limit, c in TYPE_HUES if deg < limit)
        kind = min(candidates, key=lambda t: rr[t])
        rr[kind] += 1
        per_type[kind].append(anim_id)
    # Ogni tipo ha almeno 8 mosse: si prendono dai tipi più affollati.
    all_types = list(RADICI_MOSSE)
    for kind in all_types:
        while len(per_type[kind]) < 8:
            donor = max(per_type, key=lambda t: len(per_type[t]))
            per_type[kind].append(per_type[donor].pop())
    used_names = {m["nome"] for m in existing.values()}
    stats = ["att", "dif", "atsp", "difsp", "vel"]
    for kind in all_types:
        rng = seeded("mosse", kind)
        roots = RADICI_MOSSE[kind]
        names = [f"{r} {m}".strip() for m in MODIFICATORI for r in roots]
        rng.shuffle(names)
        names = [n for n in names if n not in used_names]
        for i, anim_id in enumerate(per_type[kind]):
            name = names[i % len(names)] if i < len(names) else f"{roots[i % len(roots)]} {i}"
            used_names.add(name)
            move_id = re.sub(r"[^a-z0-9]+", "-", name.lower().replace("à", "a").replace("ò", "o")).strip("-")
            if move_id in existing or move_id in moves:
                move_id = f"{move_id}-{i}"
            status = rng.random() < 0.25
            move = {"nome": name, "tipo": kind, "categoria": "stato" if status else "danno", "animazione": anim_id}
            if status:
                choice = rng.random()
                move.update(potenza=0, pp=rng.choice([15, 20, 25, 30]))
                if choice < 0.35 and kind in STATO_PER_TIPO:
                    move.update(precisione=rng.choice([70, 75, 85]), effetto={"stato": STATO_PER_TIPO[kind]})
                    move["descrizione"] = f"Una tecnica di tipo {kind} che altera lo stato del bersaglio."
                elif choice < 0.7:
                    stat = rng.choice(stats)
                    move.update(precisione=0, effetto={"statistica": stat, "stadi": rng.choice([1, 1, 2]), "bersaglio": "se"})
                    move["descrizione"] = f"Concentra le energie {kind.lower()}: aumenta una statistica."
                elif choice < 0.9:
                    stat = rng.choice(stats + ["precisione"])
                    move.update(precisione=100, effetto={"statistica": stat, "stadi": -1, "bersaglio": "nemico"})
                    move["descrizione"] = "Indebolisce il nemico abbassandone una statistica."
                else:
                    move.update(precisione=0, effetto={"cura": 0.5})
                    move["descrizione"] = "Recupera metà dei PS massimi."
            else:
                power = rng.choice([30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 100, 110, 120])
                move.update(potenza=power, precisione=rng.choice([100, 100, 100, 95, 90, 85]) if power < 100 else 85,
                            pp=35 if power <= 40 else 25 if power <= 65 else 15 if power <= 90 else 10)
                if rng.random() < 0.3:
                    effect = rng.choice(["stato", "assorbe", "contraccolpo", "calo"])
                    if effect == "stato" and kind in STATO_PER_TIPO:
                        move["effetto"] = {"stato": STATO_PER_TIPO[kind], "probabilita": rng.choice([10, 20, 30])}
                    elif effect == "assorbe":
                        move["effetto"] = {"assorbe": 0.5}
                    elif effect == "contraccolpo" and power >= 80:
                        move["effetto"] = {"contraccolpo": 0.25}
                    else:
                        move["effetto"] = {"statistica": rng.choice(stats), "stadi": -1, "bersaglio": "nemico", "probabilita": 20}
                if power <= 40 and rng.random() < 0.15:
                    move["priorita"] = 1
                move["descrizione"] = f"Attacco di tipo {kind} con potenza {power}."
            moves[move_id] = move
    return moves, animations


def build_species(moves: dict) -> dict:
    by_type = defaultdict(list)
    for move_id, move in moves.items():
        by_type[move["tipo"]].append(move_id)
    for kind in by_type:
        by_type[kind].sort(key=lambda m: (moves[m]["potenza"], m))
    species = {}
    names = set()
    units = []  # (id, cartella della creatura, sottocartella della forma)
    for folder in sorted(p.name for p in (SRC / "creature").iterdir() if p.is_dir()):
        base = SRC / "creature" / folder
        if (base / "fronte.png").exists() or (base / "movimento.png").exists() or (base / "retro.png").exists():
            units.append((folder, folder, None))
        for form in sorted(p.name for p in base.iterdir() if p.is_dir() and (p / "fronte.png").exists()):
            units.append((f"{folder}-{form}", folder, form))
    for sid, folder, form in units:
        a, b = folder.split("-", 1)
        rng = seeded("specie", folder)
        main = TIPO_PAROLA.get(b, "Normale")
        second = TIPO_PAROLA.get(a, "Normale")
        types = [main] if second == main or rng.random() < 0.45 else [main, second]
        name = species_name(a, b)
        if form:
            label = {"exclamation-mark": "!", "question-mark": "?"}.get(form, form.upper() if len(form) == 1 else form.capitalize())
            name = f"{name} {label}"[:12]
        while name in names:
            name += "o"
        names.add(name)
        total = 280 + int(hashlib.md5(folder.encode()).hexdigest()[:4], 16) % 260
        weights = [rng.uniform(0.7, 1.4) for _ in range(6)]
        base = {stat: max(20, round(total * w / sum(weights))) for stat, w in zip(["ps", "att", "dif", "atsp", "difsp", "vel"], weights)}
        pool = []
        for kind in types + ["Normale"]:
            pool += [m for m in by_type.get(kind, [])]
        rng.shuffle(pool)
        chosen = sorted(dict.fromkeys(pool[:8]), key=lambda m: (moves[m]["potenza"], m))
        levels = [1, 1, 5, 9, 14, 20, 27, 35]
        learnset = [[levels[i], m] for i, m in enumerate(chosen)]
        here = f"creature/{folder}/{form}" if form else f"creature/{folder}"
        parent = f"creature/{folder}"
        has = lambda rel: (SRC / rel).exists()
        if has(f"{here}/fronte.png"):
            front = use(f"{here}/fronte.png")
        elif has(f"{here}/movimento.png"):
            front = derive(f"{here}/movimento.png", "fronte-derivata.png", lambda im: im.crop((0, 0, im.width, im.width)))
        else:
            front = derive(f"{here}/retro.png", "fronte-derivata.png", lambda im: im.transpose(Image.FLIP_LEFT_RIGHT))
        if has(f"{here}/retro.png"):
            back = use(f"{here}/retro.png")
        else:
            source = f"{here}/fronte.png" if has(f"{here}/fronte.png") else f"{here}/movimento.png"
            back = derive(source, "retro-derivato.png",
                          lambda im: shade(im.crop((0, 0, im.width, im.width)).transpose(Image.FLIP_LEFT_RIGHT), 0.25))
        icon = f"{here}/icona.png" if has(f"{here}/icona.png") else f"{parent}/icona.png"
        entry = {
            "nome": name, "tipi": types, "base": base, "esperienza": max(40, total // 4),
            "cattura": max(20, 255 - total // 2), "crescita": rng.choice(["veloce", "medio-veloce", "medio-lenta", "lenta"]),
            "mosse": learnset, "fronte": front, "retro": back, "mappa": use(icon) if has(icon) else front,
            "descrizione": f"{name} {DESCRIZIONE_PAROLA.get(b, 'vive in luoghi nascosti')} e {DESCRIZIONE_PAROLA.get(a, 'è molto curioso')}.",
                    }
        if has(f"{here}/movimento.png"):
            entry["movimento"] = use(f"{here}/movimento.png")
        if has(f"{parent}/impronta.png"):
            entry["_impronta"] = f"{parent}/impronta.png"
        species[sid] = entry
    return species


def build_items() -> tuple[dict, dict]:
    """Oggetti e relativi sprite (icone)."""
    items, sprites = {}, {}

    def icon(item_id, rel):
        sprite_id = f"ogg-{item_id}"
        w, h = size(rel)
        sprites[sprite_id] = {"immagine": use(rel), "larghezza": w, "altezza": h}
        return sprite_id

    for rel in files("oggetti/strumenti"):
        stem = Path(rel).stem
        if stem in STRUMENTI:
            item_id, name, kind, value, price, text = STRUMENTI[stem]
        else:
            item_id = re.sub(r"[^a-z0-9]+", "-", COLLEZIONE.get(stem, stem).lower().replace("'", "-"))
            item_id = item_id.replace("à", "a").replace("è", "e").replace("ò", "o").strip("-")
            name, kind, value, price = COLLEZIONE.get(stem, stem.title()), "chiave", None, 0
            text = f"{name}. Un oggetto curioso da collezione."
        entry = {"nome": name, "tipo": kind, "prezzo": price, "descrizione": text, "sprite": icon(item_id, rel)}
        if value is not None:
            entry["valore"] = value
        items[item_id] = entry
    for folder in sorted(p for p in (SRC / "oggetti" / "frutti").iterdir() if p.is_dir()):
        item_id = f"frutto-{folder.name}"
        rng = seeded("frutto", folder.name)
        value = rng.choice([10, 15, 20, 25, 30, 40])
        name = folder.name.replace("-d-", " d'").replace("-", " ").capitalize()
        items[item_id] = {"nome": name, "tipo": "cura", "valore": value, "prezzo": value * 8,
                          "descrizione": f"Un frutto raccolto dalle piante della regione. Ripristina {value} PS.",
                          "sprite": icon(item_id, f"oggetti/frutti/{folder.name}/inventario.png")}
        if (folder / "ritratto.png").exists():
            use(f"oggetti/frutti/{folder.name}/ritratto.png")
    for key, (name, value, price) in CAPSULE.items():
        rel = f"oggetti/capsule/{key}/inventario.png"
        if not (SRC / rel).exists():
            continue
        item_id = f"capsula-{key}"
        items[item_id] = {"nome": name, "tipo": "sfera", "valore": value, "prezzo": price,
                          "descrizione": f"Una capsula per catturare creature. Efficacia ×{value}.",
                          "sprite": icon(item_id, rel)}
    for key, name in (("agile", "Bicicletta agile"), ("strada", "Bicicletta da strada"), ("ripiegabile", "Bicicletta pieghevole")):
        item_id = f"bici-{key}"
        items[item_id] = {"nome": name, "tipo": "chiave", "prezzo": 0, "descrizione": f"{name}, regalo dell'Officina dei Cicli.",
                          "sprite": icon(item_id, f"personaggi/biciclette/{key}/inventario.png")}
    badge_icon = icon("distintivo", "oggetti/capsule/segnali/emblema-capsula.png")
    for i, (_, kind, leader, badge) in enumerate(PALESTRE, 1):
        items[f"distintivo-{i}"] = {"nome": badge, "tipo": "chiave", "prezzo": 0,
                                    "descrizione": f"Il distintivo di {leader}, capopalestra di tipo {kind}.",
                                    "sprite": badge_icon}
    return items, sprites


def frames_sprite(rel: str, frame_w: int | None = None, frame_h: int | None = None, duration=180) -> dict:
    """Voce `sprite` per un'immagine, animata se è una striscia di fotogrammi quadrati o di misura data."""
    w, h = size(rel)
    entry = {"immagine": use(rel)}
    if frame_w and w > frame_w and w % frame_w == 0:
        entry.update(larghezza=frame_w, altezza=frame_h or h, fotogrammi=w // frame_w, durata=duration)
    elif frame_h and h > frame_h and h % frame_h == 0:
        entry.update(larghezza=frame_w or w, altezza=frame_h, fotogrammi=h // frame_h, verticale=True, durata=duration)
    elif w > h and w % h == 0:
        entry.update(larghezza=h, altezza=h, fotogrammi=w // h, durata=duration)
    elif h > w and h % w == 0:
        entry.update(larghezza=w, altezza=w, fotogrammi=h // w, verticale=True, durata=duration)
    else:
        entry.update(larghezza=w, altezza=h)
    return entry


def build_decorations() -> dict:
    sprites = {}
    for rel in files("ambienti/decorazioni/arbusti"):
        name = Path(rel).stem.replace("-crescita", "")
        w, h = size(rel)
        sprites[f"deco-pianta-{name}"] = frames_sprite(rel, 16, 32 if h == 32 else 16, 900)
    for rel in files("ambienti/rifugio/oggetti"):
        sprites[f"deco-{Path(rel).stem}"] = frames_sprite(rel)
    for rel in files("ambienti/decorazioni/segnaletica"):
        w, h = size(rel)
        if max(w, h) <= 64:
            sprites[f"deco-segnale-{Path(rel).stem}"] = frames_sprite(rel, w, 16 if h > 24 else h, 300)
    for folder in ("effetti/ingresso", "effetti/meccanismi", "effetti/mappa", "effetti/transizioni"):
        for rel in files(folder, "quadro-*.png") + files(folder, "tessera-*.png"):
            w, h = size(rel)
            if w <= 64 and h <= 64 and w >= 16 and h >= 16:
                sprites[f"deco-{folder.split('/')[1]}-{Path(rel).stem}"] = frames_sprite(rel, duration=200)
    for rel in files("creature", "*/schiusa.png") + files("creature", "*/guscio.png") + files("creature", "*/icona-rapida*.png"):
        sprites[f"deco-{rel.split('/')[1]}-{Path(rel).stem}"] = frames_sprite(rel, duration=260)
    for rel in files("scenari/creature"):
        sprites[f"deco-{Path(rel).stem}"] = frames_sprite(rel, duration=220)
    for rel in files("oggetti/capsule/segnali"):
        sprites[f"deco-{Path(rel).stem}"] = frames_sprite(rel, duration=250)
    for rel in files("personaggi/biciclette"):
        w, h = size(rel)
        if h == 32 and w > 32:
            sprites[f"deco-{Path(rel).stem}"] = frames_sprite(rel, 32, 32, 120)
        elif w == 64:
            sprites[f"deco-{Path(rel).stem}"] = frames_sprite(rel, 64, 64, 300)
    # Abitanti con soli fotogrammi frontali (niente camminata): sprite fermo animato.
    for rel in files("personaggi/abitanti"):
        w, h = size(rel)
        if w != 144 and w % 16 == 0:
            sprites[f"gba-{Path(rel).stem}"] = frames_sprite(rel, 16, h, 350)
    for who in ("protagonista", "compagna"):
        for rel in files(f"personaggi/{who}"):
            stem = Path(rel).stem
            w, h = size(rel)
            if stem.startswith("cammina"):
                continue
            if h == 32 and w in (144,):
                sprites[f"posa-{who}-{stem}"] = frames_sprite(rel, 16, 32, 110)
            elif h == 32 and w > 32:
                sprites[f"posa-{who}-{stem}"] = frames_sprite(rel, 32, 32, 160)
            elif w == 64:
                sprites[f"posa-{who}-{stem}"] = frames_sprite(rel, 64, 64, 400)
            else:
                sprites[f"posa-{who}-{stem}"] = frames_sprite(rel)
    return sprites


def build_backgrounds() -> dict:
    backgrounds = {}
    for rel in files("ambienti/arene"):
        slug = Path(rel).stem
        im = rgba(SRC / rel, True)
        a, _ = mean_color(im.crop((16, 0, 128, 24)))
        b, _ = mean_color(im.crop((0, 24, 128, 48)))
        sky = [hexc(shade(Image.new("RGBA", (1, 1), a + (255,)), f, (255, 255, 255)).getpixel((0, 0))[:3]) for f in (0.75, 0.65, 0.55)]
        ground = [hexc(shade(Image.new("RGBA", (1, 1), b + (255,)), f, (255, 255, 255)).getpixel((0, 0))[:3]) for f in (0.2, 0.15, 0.1, 0.05)]
        rim = shade(Image.new("RGBA", (1, 1), b + (255,)), 0.45).getpixel((0, 0))[:3]
        plat = [hexc(rim), hexc(b), hexc(shade(Image.new("RGBA", (1, 1), b + (255,)), 0.25, (255, 255, 255)).getpixel((0, 0))[:3]),
                hexc(shade(Image.new("RGBA", (1, 1), b + (255,)), 0.5, (255, 255, 255)).getpixel((0, 0))[:3])]
        backgrounds[slug] = {"cielo": sky, "terreno": ground, "piattaforma": plat, "immagine": use(rel)}
    return backgrounds


# ————————————————————————————————————————————————————————————— Costruzione delle mappe

class MapBuilder:
    def __init__(self, map_id: str, name: str, w: int, h: int, atlas: Atlas, anim: AnimAtlas, prints: PrintAtlas,
                 extra: list[Atlas] | None = None):
        self.id, self.name, self.w, self.h = map_id, name, w, h
        self.atlas, self.anim, self.prints = atlas, anim, prints
        self.extra = extra or []
        n = w * h
        self.ground = [0] * n
        self.detail = [0] * n
        self.over = [0] * n
        self.block = [False] * n
        self.water = [False] * n
        self.reserved = [False] * n
        self.taken = [False] * n  # celle con eventi
        self.events: list[dict] = []
        self.props: list[dict] = []
        self.rng = seeded("mappa", map_id)
        # firstgid dei tileset
        self.first = {}
        gid = 1
        for key, count in [("main", atlas.tilecount), *[(f"extra{i}", a.tilecount) for i, a in enumerate(self.extra)],
                           ("anim", anim.tilecount), ("prints", prints.tilecount)]:
            self.first[key] = gid
            gid += count

    # — utilità
    def i(self, x, y):
        return y * self.w + x

    def inside(self, x, y):
        return 0 <= x < self.w and 0 <= y < self.h

    def g(self, local, which="main"):
        return self.first[which] + local

    def set(self, layer, x, y, gid):
        getattr(self, layer)[self.i(x, y)] = gid

    def walkable(self, x, y):
        k = self.i(x, y)
        return self.inside(x, y) and not self.block[k] and not self.water[k] and not self.taken[k]

    def free(self, x, y):
        k = self.i(x, y)
        return self.walkable(x, y) and not self.reserved[k] and not self.detail[k]

    def put_cell(self, x, y, tiles, which="main", block=True, layer="detail"):
        """Disegna una cella 2×2 dell'atlante a partire da (x, y)."""
        for k, (dx, dy) in enumerate(((0, 0), (1, 0), (0, 1), (1, 1))):
            if self.inside(x + dx, y + dy):
                self.set(layer, x + dx, y + dy, self.g(tiles[k], which))
                if block:
                    self.block[self.i(x + dx, y + dy)] = True

    def reach(self, start):
        seen = {start}
        queue = deque([start])
        while queue:
            x, y = queue.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if (nx, ny) not in seen and self.inside(nx, ny):
                    k = self.i(nx, ny)
                    if not self.block[k] and not self.water[k] and not self.taken[k]:
                        seen.add((nx, ny))
                        queue.append((nx, ny))
        return seen

    def path_to(self, start, targets: set):
        """Percorso più breve da start a una cella di targets attraverso celle non bloccate."""
        prev = {start: None}
        queue = deque([start])
        while queue:
            cell = queue.popleft()
            if cell in targets:
                out = []
                while cell:
                    out.append(cell)
                    cell = prev[cell]
                return out
            x, y = cell
            for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                n = (x + dx, y + dy)
                if n not in prev and self.inside(*n) and not self.block[self.i(*n)] and not self.water[self.i(*n)]:
                    prev[n] = cell
                    queue.append(n)
        return None

    def spot(self, near_path=False, area=None, tries=400):
        for _ in range(tries):
            x0, y0, x1, y1 = area or (1, 1, self.w - 2, self.h - 2)
            x, y = self.rng.randint(x0, x1), self.rng.randint(y0, y1)
            if not self.free(x, y):
                continue
            if near_path and not any(self.inside(x + dx, y + dy) and self.reserved[self.i(x + dx, y + dy)]
                                     for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                continue
            return x, y
        return None

    def safe_spot(self, anchors, **kw):
        """Cella libera che, occupata, non isola nessuna delle celle di riferimento."""
        for _ in range(40):
            cell = self.spot(**kw)
            if not cell:
                return None
            k = self.i(*cell)
            self.taken[k] = True
            ok = all(a in self.reach(anchors[0]) for a in anchors[1:]) if anchors else True
            self.taken[k] = False
            if ok:
                return cell
        return None

    # — eventi
    def event(self, name, kind, x, y, **props):
        self.taken[self.i(x, y)] = kind in ("npc", "allenatore", "creatura", "oggetto")
        obj = {"id": len(self.events) + 1, "name": name, "type": kind, "x": x * T, "y": y * T, "width": T, "height": T,
               "rotation": 0, "visible": True}
        props = {k: v for k, v in props.items() if v is not None and v != ""}
        if props:
            obj["properties"] = [prop(k, v) for k, v in props.items()]
        self.events.append(obj)
        return obj

    def save(self, extra_props: dict):
        def layer(lid, name, data, visible=True):
            return {"id": lid, "name": name, "type": "tilelayer", "x": 0, "y": 0, "width": self.w, "height": self.h,
                    "opacity": 1, "visible": visible, "data": data}

        coll = [1 if b else 0 for b in self.block]
        ts = os.path.relpath(TSDIR, TILED).replace(os.sep, "/")
        tilesets = [{"firstgid": self.first["main"], "source": f"{ts}/{self.atlas.slug}.tsj"}]
        for i, a in enumerate(self.extra):
            tilesets.append({"firstgid": self.first[f"extra{i}"], "source": f"{ts}/{a.slug}.tsj"})
        tilesets += [{"firstgid": self.first["anim"], "source": f"{ts}/gba-animazioni.tsj"},
                     {"firstgid": self.first["prints"], "source": f"{ts}/gba-impronte.tsj"}]
        properties = [prop("nome", self.name), prop("generata", "tools/gba-assets/mondo.py")]
        for k, v in extra_props.items():
            properties.append(prop(k, v if isinstance(v, (str, int, float, bool)) else json.dumps(v, ensure_ascii=False)))
        data = {
            "type": "map", "version": "1.10", "tiledversion": "1.10.2", "orientation": "orthogonal", "renderorder": "right-down",
            "width": self.w, "height": self.h, "tilewidth": T, "tileheight": T, "infinite": False,
            "backgroundcolor": hexc(self.atlas.color_b if extra_props.get("_interno") else (16, 20, 24)),
            "layers": [
                layer(1, "Terreno", self.ground), layer(2, "Dettagli", self.detail),
                {"id": 3, "name": "Personaggi ed eventi", "type": "objectgroup", "x": 0, "y": 0, "opacity": 1, "visible": True,
                 "draworder": "topdown", "objects": self.events},
                layer(4, "Chiome e tetti", self.over), layer(5, "Collisioni", coll, visible=False),
            ],
            "tilesets": tilesets, "nextlayerid": 6, "nextobjectid": len(self.events) + 1,
            "properties": [p for p in properties if not p["name"].startswith("_")],
        }
        write_json(TILED / f"{self.id}.tmj", data, compact=True)


# ————————————————————————————————————————————————————————————— Il mondo

GRID = [
    ["arena-neve", "borgo-osservatorio", "torre-del-miraggio", "arena-galleria", "piramide", "arena-sabbia"],
    ["borgo-sospeso", "arena-buia", "grotta-d-ingresso", "citta-nel-cratere", "borgo-della-cenere", "sorgenti-calde"],
    ["arena-muschi", "vivaio", "citta-reticolare", "arena-tavolato", "citta-pietra-rossa", "arena-interna"],
    ["esterni-comuni", "arena-erba", "piazzale-ovest", "piazzale-est", "distretto-competizioni", "ville-rocce-bianche"],
    ["arena-campagna", "borgo-dei-cedri", "citta-del-mercato", "arena-riva", "citta-costiera", "cascate-carsiche"],
    ["borgo-sulle-zattere", "arena-onde", "porto-dell-isola", "banchina-insulare", "arena-sottacqua", "scoglio-remoto"],
]
START = (0, 3)

HOSTS = {  # interno → zona che lo ospita
    "laboratorio": "esterni-comuni", "infermeria": "esterni-comuni", "furgone": "esterni-comuni",
    "emporio": "piazzale-ovest", "casa-eventi": "piazzale-ovest", "sala-sfide": "piazzale-est", "laboratorio-sfide": "piazzale-est",
    "sala-accoglienza": "piazzale-est", "palco-gare": "distretto-competizioni", "sala-risultati": "distretto-competizioni",
    "palazzo": "ville-rocce-bianche", "museo-marittimo": "porto-dell-isola", "nave-interni": "banchina-insulare",
    "sala-giochi-isolana": "banchina-insulare", "officina-cicli": "citta-reticolare", "sala-collegamenti": "citta-reticolare",
    "struttura-di-servizio": "citta-reticolare", "pinacoteca": "citta-pietra-rossa", "cupola": "borgo-osservatorio",
    "torre-vigilata": "borgo-osservatorio", "sala-giochi": "citta-del-mercato", "serra-commercio": "vivaio",
    "stanza-del-giardino": "vivaio", "galleria": "grotta-d-ingresso", "labirinto-interno": "piramide",
    "corridoio-tortuoso": "torre-del-miraggio", "aula": "borgo-dei-cedri", "sala-associazione": "citta-costiera",
    "casa-esploratore": "borgo-sospeso", "casa-scogliera": "scoglio-remoto", "edifici-condivisi": "citta-nel-cratere",
    "edifici-modulari": "borgo-sulle-zattere",
}
GYM_HOSTS = ["borgo-dei-cedri", "vivaio", "citta-del-mercato", "citta-costiera", "borgo-della-cenere", "citta-reticolare",
             "borgo-sospeso", "citta-pietra-rossa", "sorgenti-calde"]
RIFUGI = [  # (foglio principale, foglio alternativo, zona che ne ospita l'ingresso)
    ("capanna-fra-i-rami", "arena-muschi"), ("covo-nel-roveto", "arena-campagna"), ("grotta-di-ardesia", "arena-galleria"),
    ("grotta-di-argilla", "arena-sabbia"), ("grotta-di-ocra", "arena-tavolato"), ("grotta-di-torba", "arena-buia"),
]
ARENA_FOR = {
    "neve": "arena-neve", "osservatorio": "arena-neve", "miraggio": "arena-galleria", "piramide": "arena-sabbia",
    "grotta": "arena-buia", "cratere": "arena-sabbia", "cenere": "arena-sabbia", "sorgenti": "arena-sabbia",
    "costiera": "arena-riva", "porto": "arena-onde", "banchina": "arena-onde", "zattere": "arena-riva", "scoglio": "arena-onde",
    "cascate": "arena-muschi", "vivaio": "arena-erba", "cedri": "arena-erba", "esterni": "arena-erba", "sospeso": "arena-muschi",
    "fondale": "arena-sottacqua", "galleria": "arena-galleria", "labirinto": "arena-galleria", "corridoio": "arena-buia",
}


def arena_for(slug: str, indoor: bool):
    if slug.startswith("arena-"):
        return slug
    for key, arena in ARENA_FOR.items():
        if key in slug:
            return arena
    return "arena-interna" if indoor else "arena-campagna"


class World:
    def __init__(self, data: dict, species: dict, anim: AnimAtlas, prints: PrintAtlas):
        self.data, self.species, self.anim, self.prints = data, species, anim, prints
        self.atlases: dict[str, Atlas] = {}
        self.maps: list[str] = []
        self.walkers = sorted(k for k, v in data["sprite"].items() if k.startswith("gba-") and v.get("camminata"))
        self.portraits = files("scenari/ritratti")
        # Scene alternate tra le quattro raccolte, così ogni galleria ne mostra di tutti i tipi.
        groups = [[r for r in files(f) if min(size(r)) >= 24] for f in ("scenari/paesaggio", "scenari/scene", "scenari/fondali", "scenari/prologo")]
        self.scenes = [g[i] for i in range(max(map(len, groups))) for g in groups if i < len(g)]
        self.screens = [r for f in ("interfaccia/ambienti", "interfaccia/sfondi", "interfaccia/componenti",
                                    "interfaccia/affinita", "interfaccia/elementi")
                        for r in files(f) if min(size(r)) >= 16]
        self.big_pictures = [r for f in ("effetti/ingresso", "effetti/transizioni") for r in files(f, "quadro-*.png")
                             if max(size(r)) > 64]
        self.deco = sorted(k for k in data["sprite"] if k.startswith("deco-") and not k.startswith("deco-pianta")
                           and not k.startswith("deco-segnale") and not k.startswith("deco-figurina") and not k.startswith("deco-tessuto"))
        self.plants = sorted(k for k in data["sprite"] if k.startswith("deco-pianta"))
        self.signs = sorted(k for k in data["sprite"] if k.startswith("deco-segnale-tessera"))
        self.fruits = sorted(k for k in data["oggetti"] if k.startswith("frutto-"))
        self.collect = sorted(k for k, v in data["oggetti"].items() if generated(v) and v["tipo"] == "chiave"
                              and not k.startswith(("distintivo", "bici-")))
        self.useful = sorted(k for k, v in data["oggetti"].items() if v["tipo"] in ("cura", "stato", "rianima", "sfera"))
        self.counters = defaultdict(int)  # per distribuire ritratti, scene e sprite senza ripetizioni ravvicinate
        self.distance = {}
        for gy, row in enumerate(GRID):
            for gx, slug in enumerate(row):
                self.distance[slug] = abs(gx - START[0]) + abs(gy - START[1])
        # Specie: le più deboli vicino all'inizio.
        order = sorted(species, key=lambda s: (sum(species[s]["base"].values()), s))
        zones = sorted(self.distance, key=lambda s: (self.distance[s], s))
        self.tables = {slug: [] for slug in zones}
        for i, sid in enumerate(order):
            self.tables[zones[min(len(zones) - 1, i * len(zones) // len(order))]].append(sid)

    def next(self, key, pool):
        # Le raccolte condivise (scene, schermate) hanno un solo contatore: niente ripetizioni tra mappe.
        key = "scene" if pool is self.scenes else "schermate" if pool is self.screens else key
        value = pool[self.counters[key] % len(pool)]
        self.counters[key] += 1
        if isinstance(value, str) and value.endswith(".png") and (SRC / value).exists():
            return use(value)  # le immagini si copiano solo quando servono davvero
        return value

    def portrait(self):
        return self.next("ritratti", self.portraits)

    def scene(self):
        return self.next("scene", self.scenes)

    def atlas(self, slug, rel=None):
        if slug not in self.atlases:
            if not rel:
                found = sorted(p for p in (SRC / "ambienti").rglob(f"{slug}.png"))
                if not found:
                    raise SystemExit(f"Foglio non trovato: {slug}")
                rel = found[0].relative_to(SRC).as_posix()
            use(rel)
            atlas = Atlas(slug, rel)
            atlas.save()
            self.atlases[slug] = atlas
        return self.atlases[slug]

    def level(self, slug):
        return 4 + 4 * self.distance.get(slug, 2)

    def team(self, rng, slug, size_, bonus=0, kind=None):
        pool = self.tables.get(slug) or list(self.species)
        if kind:
            typed = [s for s in self.species if kind in self.species[s]["tipi"]]
            typed.sort(key=lambda s: sum(self.species[s]["base"].values()))
            pool = typed or pool
        lv = self.level(slug) + bonus
        return ", ".join(f"{rng.choice(pool)}:{max(2, lv + rng.randint(-1, 1))}" for _ in range(size_))

    # — script ricorrenti
    def talk(self, rng, lines=None, portrait=True):
        out = []
        if portrait:
            out.append(f"ritratto {self.portrait()}")
        for line in lines or [rng.choice(FRASI)]:
            out.append(f"dici {line}")
        return "\n".join(out)

    def nurse(self):
        return "\n".join([
            f"ritratto {self.portrait()}",
            "dici Benvenuto! Qui ci prendiamo cura delle tue creature.",
            "chiedi Vuoi che le curi?",
            "se risposta",
            "  cura",
            "  punto_cura",
            "  dici Fatto! Le tue creature sono in piena forma.",
            "altrimenti",
            "  dici Torna quando vuoi!",
            "fine",
        ])

    def shop(self, rng, depth, n=6):
        healing = [i for i in self.useful if self.data["oggetti"][i]["tipo"] != "sfera"]
        spheres = [i for i in self.useful if self.data["oggetti"][i]["tipo"] == "sfera"]
        healing.sort(key=lambda i: self.data["oggetti"][i].get("prezzo", 0))
        spheres.sort(key=lambda i: self.data["oggetti"][i].get("prezzo", 0))
        start = min(len(healing) - 4, depth * 3)
        stock = spheres[min(len(spheres) - 2, depth):][:2] + rng.sample(healing[max(0, start - 4):start + 8], k=min(n - 2, 6))
        return " ".join(dict.fromkeys(stock))

    # — mappe esterne
    def outdoor(self, slug, gx, gy, interiors: list[str], extras: list):
        name, kind = LUOGHI[slug]
        gx = -10 if gx is None else gx
        gy = -10 if gy is None else gy
        atlas = self.atlas(slug)
        m = MapBuilder(slug, name, W_OUT, H_OUT, atlas, self.anim, self.prints)
        rng = m.rng
        W, H = m.w, m.h
        neighbours = {}
        for d, (dx, dy) in {"sinistra": (-1, 0), "destra": (1, 0), "su": (0, -1), "giu": (0, 1)}.items():
            nx, ny = gx + dx, gy + dy
            if 0 <= ny < len(GRID) and 0 <= nx < len(GRID[ny]) and GRID[ny][nx]:
                neighbours[d] = GRID[ny][nx]
        objects = atlas.cells_of("O") or [atlas.cell_tiles[0]]
        grass = atlas.cells_of("G")
        stone = atlas.cells_of("S")
        # Terreno e bordo di arredi (i "boschi" di questa grafica).
        for y in range(H):
            for x in range(W):
                m.set("ground", x, y, m.g(Atlas.A(rng.randrange(8))))
        exits = {"sinistra": (0, 10), "destra": (W - 2, 10), "su": (14, 0), "giu": (14, H - 2)}
        open_blocks = {exits[d] for d in neighbours}
        if slug == "esterni-comuni":
            open_blocks.add(exits["sinistra"])
        border_kind = objects[rng.randrange(len(objects))]
        for y in range(0, H, 2):
            for x in range(0, W, 2):
                if (x in (0, W - 2) or y in (0, H - 2)) and (x, y) not in open_blocks:
                    m.put_cell(x, y, border_kind if rng.random() < 0.7 else rng.choice(objects))
        # Croce di sentieri.
        for x in range(2, W - 2):
            for y in (10, 11):
                m.set("ground", x, y, m.g(Atlas.B(rng.randrange(8))))
                m.reserved[m.i(x, y)] = True
        for y in range(2, H - 2):
            for x in (14, 15):
                m.set("ground", x, y, m.g(Atlas.B(rng.randrange(8))))
                m.reserved[m.i(x, y)] = True
        for bx, by in open_blocks:
            for dx in (0, 1):
                for dy in (0, 1):
                    m.set("ground", bx + dx, by + dy, m.g(Atlas.B(rng.randrange(8))))
                    m.reserved[m.i(bx + dx, by + dy)] = True
        center = (14, 10)
        # Piazza di pietra al centro.
        if stone:
            cell = rng.choice(stone)
            for y in range(9, 13):
                for x in range(13, 17):
                    m.set("ground", x, y, m.g(cell[(x % 2) + 2 * (y % 2)]))
        # Edifici con porta: uno per ogni interno ospitato.
        doors = []
        slots = [(x, y) for y in (2, 13) for x in (3, 8, 17, 22)]
        rng.shuffle(slots)
        for interior in interiors:
            placed = False
            for sx, sy in list(slots):
                cells = [(sx + dx, sy + dy) for dx in range(5) for dy in range(5)]
                if any(not m.inside(*c) or m.block[m.i(*c)] or m.reserved[m.i(*c)] for c in cells):
                    continue
                slots.remove((sx, sy))
                self.building(m, sx, sy, rng)
                door = (sx + 2, sy + 3)
                spawn = (sx + 2, sy + 4)
                route = m.path_to(spawn, {c for c in [(x, y) for y in (10, 11) for x in range(2, W - 2)] + [(x, y) for x in (14, 15) for y in range(2, H - 2)]})
                for cx, cy in route or []:
                    if not m.reserved[m.i(cx, cy)]:
                        m.set("ground", cx, cy, m.g(Atlas.B(rng.randrange(8))))
                        m.reserved[m.i(cx, cy)] = True
                m.reserved[m.i(*spawn)] = True
                doors.append((interior, door, spawn))
                placed = True
                break
            if not placed:
                print(f"  ! nessuno spazio per {interior} in {slug}")
        anchors = [center] + [spawn for _, _, spawn in doors] + [((bx + 0), (by + 0)) for bx, by in open_blocks]
        # Erba alta.
        patches = 0
        if grass:
            for _ in range(10 if kind == "percorso" else 5):
                pw, ph = rng.randint(3, 7), rng.randint(2, 4)
                x0, y0 = rng.randint(2, W - 2 - pw), rng.randint(2, H - 2 - ph)
                cells = [(x, y) for x in range(x0, x0 + pw) for y in range(y0, y0 + ph)]
                if any(m.block[m.i(*c)] or m.reserved[m.i(*c)] for c in cells):
                    continue
                cell = rng.choice(grass)
                for x, y in cells:
                    m.set("ground", x, y, m.g(cell[(x % 2) + 2 * (y % 2)]))
                    m.reserved[m.i(x, y)] = True  # niente ostacoli nell'erba
                patches += 1
        # Laghetto con acqua animata.
        waters = self.anim.of("acqua", True)
        if waters and (kind in ("percorso", "selva") or rng.random() < 0.5):
            water = rng.choice(waters)
            for _ in range(20):
                pw, ph = rng.randint(3, 6), rng.randint(2, 3)
                x0, y0 = rng.randint(2, W - 2 - pw), rng.randint(2, H - 2 - ph)
                cells = [(x, y) for x in range(x0, x0 + pw) for y in range(y0, y0 + ph)]
                if any(m.block[m.i(*c)] or m.reserved[m.i(*c)] for c in cells):
                    continue
                for x, y in cells:
                    m.set("detail", x, y, m.g(water["first"], "anim"))
                    m.water[m.i(x, y)] = True
                if not all(a in m.reach(center) for a in anchors):
                    for x, y in cells:
                        m.set("detail", x, y, 0)
                        m.water[m.i(x, y)] = False
                    continue
                break
        # Ostacoli sparsi.
        for _ in range(16 if kind != "citta" else 10):
            x, y = rng.randrange(2, W - 3, 2), rng.randrange(2, H - 3, 2)
            cells = [(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)]
            if any(m.block[m.i(*c)] or m.reserved[m.i(*c)] or m.water[m.i(*c)] for c in cells):
                continue
            m.put_cell(x, y, rng.choice(objects))
            if not all(a in m.reach(center) for a in anchors):
                for c in cells:
                    m.block[m.i(*c)] = False
                    m.set("detail", *c, 0)
        # Decori animati sul terreno (fiori, scintille…).
        decor = self.anim.of("decoro")
        for _ in range(8):
            cell = m.spot()
            if cell and decor:
                a = rng.choice(decor)
                m.set("detail", *cell, m.g(a["first"], "anim"))
        floors = self.anim.of("pavimento", True)
        if floors and kind == "citta":
            # Quattro piastrelle animate agli angoli della piazza.
            a = rng.choice(floors)
            for x, y in ((12, 8), (17, 8), (12, 13), (17, 13)):
                if not m.block[m.i(x, y)] and not m.detail[m.i(x, y)]:
                    m.set("detail", x, y, m.g(a["first"], "anim"))
        self.populate_outdoor(m, slug, kind, doors, anchors, rng)
        for build in extras:
            build(m, anchors)
        connections = [{"direzione": d, "mappa": other, "offset": 0} for d, other in neighbours.items()]
        props = {
            "musica": "borgo" if kind == "citta" else "percorso",
            "sfondo_lotta": arena_for(slug, False),
            "connessioni": connections,
            "bordo": "0,0,2,2",
        }
        table = self.tables.get(slug, [])
        if table and patches:
            lv = self.level(slug)
            props["incontri"] = {"tasso": 16 if kind == "percorso" else 10,
                                 "erba": [{"specie": s, "min": max(2, lv - 2), "max": lv + 1, "peso": 10 + (i * 7) % 25}
                                          for i, s in enumerate(table)]}
        m.save(props)
        self.maps.append(slug)
        return m, doors

    def building(self, m: MapBuilder, sx, sy, rng):
        roof = Atlas.ROOF
        for dx in range(5):
            pos = "l" if dx == 0 else "r" if dx == 4 else "m"
            m.set("detail", sx + dx, sy, m.g(roof["t" + pos]))
            m.set("detail", sx + dx, sy + 1, m.g(roof["e" + pos]))
            m.set("detail", sx + dx, sy + 2, m.g(Atlas.WINDOW if dx in (1, 3) else Atlas.WALL[pos]))
            m.set("detail", sx + dx, sy + 3, m.g(Atlas.DOOR if dx == 2 else Atlas.WALL[pos]))
            for dy in range(4):
                m.block[m.i(sx + dx, sy + dy)] = True
        m.block[m.i(sx + 2, sy + 3)] = False  # la porta è un warp

    def populate_outdoor(self, m: MapBuilder, slug, kind, doors, anchors, rng):
        name = m.name
        lv = self.level(slug)
        # Cartello d'ingresso.
        cell = m.safe_spot(anchors, near_path=True)
        if cell:
            m.event("cartello-luogo", "npc", *cell, sprite=rng.choice(self.signs), movimento="fisso",
                    script=f"cartello {name.upper()}\ncartello {self.motto(slug, kind)}")
        # Abitanti.
        for n in range(rng.randint(3, 5)):
            cell = m.safe_spot(anchors, near_path=rng.random() < 0.6)
            if not cell:
                break
            m.event(f"abitante-{n}", "npc", *cell, sprite=self.next("walker", self.walkers),
                    movimento=rng.choice(["vaga", "gira", "fermo"]), raggio=2, script=self.talk(rng))
        # Allenatori.
        for n in range(rng.randint(1, 3) if kind != "citta" else rng.randint(0, 1)):
            cell = m.safe_spot(anchors, near_path=True)
            if not cell:
                break
            sprite = self.next("walker", self.walkers)
            role = sprite.replace("gba-", "").replace("-", " ").title()
            m.event(f"allenatore-{n}", "allenatore", *cell, sprite=sprite, nome=f"{role} {rng.choice(['Aldo', 'Bea', 'Ciro', 'Dora', 'Elio', 'Fede', 'Gino', 'Ivo', 'Lia', 'Mina', 'Nico', 'Olga', 'Pia', 'Rino', 'Sara', 'Teo', 'Ugo', 'Vera'])}",
                    direzione=rng.choice(["giu", "su", "sinistra", "destra"]), vista=3,
                    squadra=self.team(rng, slug, rng.randint(1, 3), 1), sfida=rng.choice(SFIDE),
                    sconfitta=rng.choice(SCONFITTE), dopo=rng.choice(DOPO), ricompensa=lv * 40)
        # Oggetti a terra e nascosti.
        for n in range(rng.randint(2, 3)):
            cell = m.safe_spot(anchors)
            if not cell:
                break
            item = rng.choice(self.useful if rng.random() < 0.6 else self.collect)
            m.event(f"oggetto-{n}", "oggetto", *cell, oggetto=item, sprite=self.data["oggetti"][item].get("sprite"))
        for n in range(2):
            cell = m.spot()
            if cell:
                m.event(f"nascosto-{n}", "nascosto", *cell, oggetto=rng.choice(self.collect + self.fruits))
        # Piante da frutto.
        for n in range(rng.randint(1, 2)):
            cell = m.safe_spot(anchors)
            if not cell:
                break
            plant = self.next("pianta", self.plants)
            fruit = self.next("frutto", self.fruits)
            flag = f"raccolto:{slug}:{n}"
            m.event(f"pianta-{n}", "npc", *cell, sprite=plant, movimento="fisso", script="\n".join([
                f"se !{flag}",
                f"  immagine {self.data['oggetti'][fruit]['ritratto']}" if self.data["oggetti"][fruit].get("ritratto") else "  # frutto",
                "  dici La pianta è carica di frutti maturi!",
                f"  dai_oggetto {fruit} 2",
                f"  flag {flag}",
                "altrimenti",
                "  dici La pianta sta mettendo nuovi germogli.",
                "fine"]))
        # Creature visibili e impronte.
        table = self.tables.get(slug) or []
        if table:
            cell = m.safe_spot(anchors)
            if cell:
                specie = rng.choice(table)
                m.event("creatura", "creatura", *cell, specie=specie, livello=lv + 2,
                        direzione=rng.choice(["sinistra", "destra"]),
                        testo=f"{self.species[specie]['nome'].upper()} ti fissa incuriosito!")
            tracked = [s for s in table if s in self.prints.index]
            for n in range(2 if tracked else 0):
                cell = m.spot()
                if not cell:
                    break
                specie = rng.choice(tracked)
                m.set("detail", *cell, m.g(self.prints.index[specie], "prints"))
                flag = f"impronte:{slug}:{n}"
                m.event(f"impronte-{n}", "cartello", *cell, condizione=f"!{flag}", script="\n".join([
                    f"dici Ci sono impronte fresche sul terreno…",
                    "chiedi Vuoi seguirle?",
                    "se risposta",
                    f"  dici Le impronte portano a un {self.species[specie]['nome'].upper()}!",
                    f"  lotta {specie} {lv + 1}",
                    f"  flag {flag}",
                    "fine"]))
        # Decorazioni animate (meccanismi, creature in scena, ciclisti…).
        for n in range(rng.randint(1, 3)):
            cell = m.safe_spot(anchors)
            if not cell:
                break
            sprite = self.next("deco", self.deco)
            text = rng.choice(["Che strano congegno…", "Sembra muoversi da solo!", "Un'installazione degli artisti locali.",
                               "Qualcuno l'ha lasciato qui per festeggiare.", "Brilla in modo curioso."])
            m.event(f"decoro-{n}", "npc", *cell, sprite=sprite, movimento="fisso", script=f"cartello {text}")
        # Porte degli edifici.
        for interior, door, spawn in doors:
            m.event(f"porta-{interior}", "warp", *door, mappa=interior, arrivo="ingresso")
            m.event(f"fuori-{interior}", "spawn", *spawn, direzione="giu")

    def motto(self, slug, kind):
        mottos = {"citta": "Benvenuti! Le porte sono sempre aperte ai viaggiatori.",
                  "percorso": "Attenzione: creature selvatiche nell'erba alta.",
                  "selva": "Zona naturale protetta. Rispettate le creature.",
                  "grotta": "Luogo antico. Muoversi con prudenza."}
        return mottos.get(kind, "")

    # — interni
    def interior(self, slug, host, w=14, h=11, furnish=True, atlas_slug=None, name=None, extra=None):
        atlas = self.atlas(atlas_slug or slug)
        name = name or INTERNI.get(slug, slug.replace("-", " ").title())
        m = MapBuilder(slug, name, w, h, atlas, self.anim, self.prints, [self.atlas(e) for e in extra or []])
        rng = m.rng
        self.room(m, atlas, rng, furnish)
        door = (w // 2, h - 1)
        m.set("ground", *door, m.g(Atlas.MAT))
        m.block[m.i(*door)] = False
        m.event("uscita", "warp", *door, mappa=host, arrivo=f"fuori-{slug}", uscita="giu")
        m.event("ingresso", "spawn", door[0], door[1] - 1, direzione="su")
        anchors = [(door[0], door[1] - 1)]
        return m, rng, anchors

    def room(self, m: MapBuilder, atlas: Atlas, rng, furnish=True):
        W, H = m.w, m.h
        for y in range(H):
            for x in range(W):
                wall = y < 2 or x == 0 or x == W - 1 or y == H - 1
                m.set("ground", x, y, m.g(Atlas.A(rng.randrange(8)) if wall else Atlas.B(rng.randrange(8))))
                if wall:
                    m.block[m.i(x, y)] = True
        if not furnish:
            return
        objects = atlas.cells_of("O")
        for x in range(1, W - 2, 2):
            if objects and rng.random() < 0.75 and abs(x + 1 - W // 2) > 1:
                m.put_cell(x, 2, rng.choice(objects))

    def furnish(self, m: MapBuilder, atlas: Atlas, rng, anchors, count=3):
        objects = atlas.cells_of("O") + atlas.cells_of("S") + atlas.cells_of("G")
        for _ in range(count * 3):
            if count <= 0 or not objects:
                break
            x, y = rng.randrange(1, m.w - 3), rng.randrange(5, m.h - 3)
            cells = [(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)]
            if any(m.block[m.i(*c)] or m.taken[m.i(*c)] or m.reserved[m.i(*c)] for c in cells):
                continue
            m.put_cell(x, y, rng.choice(objects))
            if not all(a in m.reach(anchors[0]) for a in anchors) or not self.room_ok(m, anchors[0]):
                for c in cells:
                    m.block[m.i(*c)] = False
                    m.set("detail", *c, 0)
                continue
            count -= 1

    @staticmethod
    def room_ok(m: MapBuilder, start):
        """Tutte le celle libere della stanza restano raggiungibili."""
        seen = m.reach(start)
        return all((x, y) in seen for y in range(m.h) for x in range(m.w)
                   if not m.block[m.i(x, y)] and not m.water[m.i(x, y)] and not m.taken[m.i(x, y)])

    def rug(self, m: MapBuilder, rng, anchors):
        floors = self.anim.of("pavimento", True)
        if not floors:
            return
        a = rng.choice(floors)
        x0, y0 = rng.randrange(2, m.w - 4), rng.randrange(5, m.h - 3)
        for x in range(x0, x0 + 3):
            for y in range(y0, y0 + 2):
                if m.inside(x, y) and not m.block[m.i(x, y)]:
                    m.set("detail", x, y, m.g(a["first"], "anim"))

    def screens_on_furniture(self, m: MapBuilder, rng, pool, count, prefix, intro):
        """Cartelli sugli arredi della parete: mostrano un'immagine."""
        spots = [(x, 3) for x in range(1, m.w - 1) if m.block[m.i(x, 3)] and m.detail[m.i(x, 3)] and m.inside(x, 4) and not m.block[m.i(x, 4)]]
        rng.shuffle(spots)
        for n, (x, y) in enumerate(spots[:count]):
            picture = self.next(prefix, pool)
            m.event(f"{prefix}-{n}", "cartello", x, y, script=f"immagine {picture}\ndici {rng.choice(intro)}\ntogli_immagine")

    def people(self, m, rng, anchors, n, sprites=None, lines=None):
        for k in range(n):
            cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 2))
            if not cell:
                break
            m.event(f"persona-{k}", "npc", *cell, sprite=(sprites[k % len(sprites)] if sprites else self.next("walker", self.walkers)),
                    movimento=rng.choice(["gira", "fermo", "vaga"]), raggio=1,
                    script=self.talk(rng, [lines[k % len(lines)]] if lines else None))

    def generic_interior(self, slug, host, depth):
        m, rng, anchors = self.interior(slug, host)
        self.furnish(m, m.atlas, rng, anchors, 2)
        self.rug(m, rng, anchors)
        self.screens_on_furniture(m, rng, self.screens if "sala" in slug or "laboratorio" in slug or "struttura" in slug else self.scenes,
                                  3, "schermo", ["Lo schermo mostra un'immagine curiosa.", "Sul monitor scorrono dati incomprensibili.",
                                                 "C'è un'illustrazione appesa qui.", "Una vecchia fotografia sbiadita."])
        self.people(m, rng, anchors, rng.randint(2, 3))
        if rng.random() < 0.5:
            cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 2))
            if cell:
                m.event("infermiera", "npc", *cell, sprite="gba-infermiera", movimento="fermo", script=self.nurse())
        return m

    def save_interior(self, m: MapBuilder, slug, music="casa"):
        m.save({"musica": music, "sfondo_lotta": arena_for(slug, True), "mostra_nome": True, "_interno": True})
        self.maps.append(slug)


# ————————————————————————————————————————————————————————————— Programma

def merge_data(data: dict, moves, animations, species, items, sprites, backgrounds):
    def keep(section, prefixes=(), flag=True):
        current = data.get(section) or {}
        return {k: v for k, v in current.items() if not generated(v) and not k.startswith(prefixes)}

    for section in (moves, animations, species, items, sprites, backgrounds):
        for entry in section.values():
            entry.pop("gba", None)
            entry["pacchetto"] = PACK

    data["mosse"] = {**keep("mosse"), **moves}
    data["animazioni"] = {**keep("animazioni", ("lotta-",)), **animations}
    data["specie"] = {**keep("specie"), **species}
    data["oggetti"] = {**keep("oggetti"), **items}
    data["sprite"] = {**keep("sprite", ("deco-", "posa-", "ogg-", "gba-")), **sprites}
    data["sfondi"] = {**keep("sfondi", ("arena-",)), **backgrounds}


def main():
    data_path = GAME / "gioco.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))
    print("Mosse e animazioni di lotta…")
    moves, animations = build_moves({k: v for k, v in data["mosse"].items() if not generated(v)})
    print(f"  {len(moves)} mosse, {len(animations)} animazioni")
    species = build_species(moves)
    print(f"  {len(species)} specie")
    prints = PrintAtlas(species)
    items, item_sprites = build_items()
    for fruit in [k for k in items if k.startswith("frutto-")]:
        portrait = SRC / "oggetti" / "frutti" / fruit[len("frutto-"):] / "ritratto.png"
        if portrait.exists():
            items[fruit]["ritratto"] = use(portrait.relative_to(SRC).as_posix())
    sprites = {**item_sprites, **build_decorations()}
    # Corsa e pose da lotta del protagonista.
    sprites.update(build_walkers())
    sprites["posa-protagonista-corsa-foglio"] = walker("personaggi/protagonista/corre-abito-alternativo.png", "protagonista-corsa")
    data["giocatore"]["corsa"] = "posa-protagonista-corsa-foglio"
    data["giocatore"]["lotta"] = use("personaggi/protagonista/duello-retro-abito-alternativo.png")
    use("personaggi/protagonista/duello-fronte-abito-alternativo.png")
    backgrounds = build_backgrounds()
    data["transizioni"] = [use(r) for f in ("effetti/transizioni",) for r in files(f)]
    merge_data(data, moves, animations, species, items, sprites, backgrounds)

    print("Atlanti…")
    anim = AnimAtlas()
    anim.build()
    TSDIR.mkdir(parents=True, exist_ok=True)
    anim.save()
    prints.save()
    print(f"  animazioni di tile: {len(anim.anims)} ({Counter(a['kind'] for a in anim.anims)})")

    world = World(data, species, anim, prints)
    sys.modules.setdefault("mondo", sys.modules[__name__])  # mondo_mappe condivide questo modulo (e USED)
    import mondo_mappe  # noqa: E402  (le storie e gli interni speciali)
    mondo_mappe.build(world)

    # Elenco delle mappe in gioco.json: le altre restano, le generate si aggiornano.
    maps_rel = TILED.relative_to(GAME).as_posix() + "/"
    made = [f"{maps_rel}{slug}.tmj" for slug in world.maps]
    data["mappe"] = [p for p in data["mappe"] if not p.startswith((maps_rel, "tiled/gba/"))] + made
    for stale in TILED.glob("*.tmj"):
        if stale.stem not in world.maps:
            stale.unlink()
    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_manifest()
    print(f"Copie non citate rimosse dal pacchetto: {prune(data)}")
    problems = validate(data)
    report(world, data)
    if problems:
        print(f"{len(problems)} problemi:")
        for line in problems[:60]:
            print("  " + line)
        sys.exit(1)
    redraw = Path(__file__).resolve().parents[1] / "pixel-art" / "redraw.py"
    subprocess.run([sys.executable, "-B", str(redraw), "--arcipelago"], check=True)


def walker(rel: str, name: str) -> dict | None:
    """Foglio di camminata 3×4 del motore, ricavato da una striscia di pose di gba-source."""
    sheet = walk_sheet(SRC / rel)
    if sheet is None:
        return None
    USED.add(rel)
    target = OUT / "personaggi" / f"{name}.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target)
    path = target.relative_to(GAME).as_posix()
    COPIED[path] = rel
    return {"immagine": path, "larghezza": 16, "altezza": sheet.height // 4, "camminata": True}


def build_walkers() -> dict:
    """Sprite `gba-<nome>` per protagonista, compagna e tutti gli abitanti con camminata."""
    sources = {"protagonista": "personaggi/protagonista/cammina-abito-alternativo.png",
               "compagna": "personaggi/compagna/cammina.png"}
    sources.update({Path(rel).stem: rel for rel in files("personaggi/abitanti")})
    sprites = {}
    for name, rel in sorted(sources.items()):
        entry = walker(rel, name)
        if entry:
            sprites[f"gba-{name}"] = entry
    return sprites


def write_manifest():
    write_json(OUT / "pacchetto.json", {
        "id": PACK,
        "nome": "Arcipelago dei Lumi",
        "versione": "1",
        "autore": "PoketRole — arte procedurale originale",
        "licenza": "Originale del progetto PoketRole",
        "origine": "gba-source (libreria in sola lettura), convertita da tools/gba-assets/mondo.py",
        "prefisso": "",
        "generato": True,
        "note": "Non modificare a mano: rilanciare mondo.py rigenera il pacchetto. "
                "Le modifiche fatte nella pagina Risorse alle voci con \"pacchetto\": \"arcipelago\" vengono sovrascritte.",
    })


def project_text(data: dict) -> str:
    """Tutto il testo che può citare un file: gioco.json, mappe e tileset."""
    parts = [json.dumps(data, ensure_ascii=False)]
    for path in sorted((GAME / "tiled").rglob("*.tmj")) + sorted((GAME / "pacchetti").rglob("*.tsj")):
        parts.append(path.read_text(encoding="utf-8"))
    return "\n".join(parts)


def prune(data: dict) -> int:
    """Toglie dal pacchetto le copie che nessun file del progetto cita (gli atlanti restano)."""
    text = project_text(data)
    removed = 0
    for path in sorted(OUT.rglob("*.png")):
        if path.parent == TSDIR:
            continue
        if path.relative_to(GAME).as_posix() not in text:
            path.unlink()
            removed += 1
    for folder in sorted((p for p in OUT.rglob("*") if p.is_dir()), key=lambda p: -len(p.parts)):
        if not any(folder.iterdir()):
            folder.rmdir()
    return removed


def validate(data: dict) -> list[str]:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pacchetti"))
    from verifica import check  # noqa: E402

    maps_rel = TILED.relative_to(GAME).as_posix() + "/"
    return check(GAME, data, strict_maps={Path(r).stem for r in data["mappe"] if r.startswith(maps_rel)})


def report(world: World, data: dict):
    """Conta i file di gba-source che il gioco usa davvero (copiati e citati, o composti negli atlanti)."""
    all_png = {p.relative_to(SRC).as_posix() for p in SRC.rglob("*.png") if not p.relative_to(SRC).as_posix().startswith("_anteprime")}
    text = project_text(data)
    used = {src for path, src in COPIED.items() if path in text}
    used |= set(re.findall(r'"origine", "type": "string", "value": "([^"]+)"', text))
    used |= {a.rel for a in world.atlases.values()}
    used |= {r for r in USED if r.endswith("impronta.png") or r.startswith(("effetti/interni", "effetti/mappa"))}
    used &= all_png

    def group(p):
        parts = p.split("/")
        return "creature" if parts[0] == "creature" else "/".join(parts[:2]) if len(parts) > 2 else parts[0]

    by_group, used_group = Counter(map(group, all_png)), Counter(map(group, used))
    print(f"Mappe generate: {len(world.maps)}  ·  mappe in gioco: {len(data['mappe'])}")
    print(f"Immagini di gba-source usate dal gioco: {len(used)} su {len(all_png)} ({100 * len(used) // len(all_png)}%)")
    for key in sorted(by_group):
        print(f"  {key:30} {used_group[key]:5} / {by_group[key]}")
    unused = sorted(all_png - used)
    (OUT / "non-usate.txt").write_text("\n".join(unused) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
