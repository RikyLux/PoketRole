"""Importa un pacchetto di asset in un progetto PoketRole (formato in docs/PACCHETTI-ASSET.md).

Uso, dalla radice del repository:
    python tools/pacchetti/importa.py <cartella-o-zip>            # importa (o reimporta) il pacchetto
    python tools/pacchetti/importa.py <cartella-o-zip> --prova    # controlla soltanto, non scrive nulla
    python tools/pacchetti/importa.py --rimuovi <id>              # toglie il pacchetto e le sue voci
Opzioni: --progetto <cartella> (predefinito assets/borgo-limelume).

Il pacchetto finisce in <progetto>/pacchetti/<id>/ con la stessa struttura per tipo; le mappe in
<progetto>/tiled/<id>/. Le voci create in gioco.json portano "pacchetto": "<id>", così reimportare
sostituisce solo quelle. Prima di scrivere, la versione precedente va in local-data/backup/.
"""

from __future__ import annotations

import argparse
import colorsys
import json
import os
import re
import shutil
import sys
import tarfile
import tempfile
import time
import zipfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
from verifica import check  # noqa: E402

DEFAULT_GAME = ROOT / "assets" / "borgo-limelume"
BACKUP = ROOT / "local-data" / "backup"
T = 16
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")
SIZE_SUFFIX = re.compile(r"^(?P<name>.+?)[_@](?P<w>\d+)x(?P<h>\d+)$")
ITEM_TYPES = {"cura", "sfera", "stato", "chiave", "rianima"}
GROWTH = {"veloce", "medio-veloce", "medio-lenta", "lenta"}
BEHAVIORS = {"", "erba-alta", "acqua", "ponte", "porta", "sporgenza-giu", "sporgenza-sinistra", "sporgenza-destra", "tappeto-uscita"}
CREATURE_PARTS = {"fronte", "retro", "mappa", "movimento", "impronta"}
KINDS = ("tileset", "personaggi", "creature", "oggetti", "decorazioni", "effetti", "immagini", "mappe")


class Report:
    def __init__(self):
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.counts: dict[str, int] = {}

    def error(self, where, text):
        self.errors.append(f"{where}: {text}")

    def warn(self, where, text):
        self.warnings.append(f"{where}: {text}")

    def count(self, kind, n=1):
        self.counts[kind] = self.counts.get(kind, 0) + n


# ————————————————————————————————————————————————— lettura del pacchetto

def unpack(source: Path) -> tuple[Path, tempfile.TemporaryDirectory | None]:
    """Cartella del pacchetto; un .zip o .tgz si estrae in una cartella temporanea (senza percorsi esterni)."""
    if source.is_dir():
        return source, None
    temp = tempfile.TemporaryDirectory(prefix="pacchetto-")
    out = Path(temp.name)
    if zipfile.is_zipfile(source):
        with zipfile.ZipFile(source) as archive:
            for member in archive.infolist():
                target = (out / member.filename).resolve()
                if not str(target).startswith(str(out.resolve())):
                    raise SystemExit(f"Percorso non valido nell'archivio: {member.filename}")
            archive.extractall(out)
    elif tarfile.is_tarfile(source):
        with tarfile.open(source) as archive:
            archive.extractall(out, filter="data")
    else:
        raise SystemExit(f"{source}: serve una cartella, un .zip o un .tgz")
    # Un archivio con una sola cartella in cima: il pacchetto è lì dentro.
    entries = [p for p in out.iterdir() if not p.name.startswith((".", "__MACOSX"))]
    if len(entries) == 1 and entries[0].is_dir() and not (out / "pacchetto.json").exists():
        return entries[0], temp
    return out, temp


def load_json(path: Path, report: Report, where: str):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        report.error(where, f"JSON non valido ({error})")
        return None


def split_size(stem: str) -> tuple[str, tuple[int, int] | None]:
    """`fontana_16x32` → ("fontana", (16, 32)): la misura del fotogramma scritta nel nome."""
    match = SIZE_SUFFIX.match(stem)
    if match:
        return match["name"], (int(match["w"]), int(match["h"]))
    return stem, None


def slug(text: str) -> str:
    text = text.lower().replace("à", "a").replace("è", "e").replace("é", "e").replace("ì", "i").replace("ò", "o").replace("ù", "u")
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def to_rgba(path: Path, manifest: dict) -> Image.Image:
    """RGBA con la trasparenza del pacchetto: canale alfa, indice 0 della palette o un colore chiave."""
    im = Image.open(path)
    key = manifest.get("trasparenza", "indice0")
    if im.mode == "P" and key == "indice0":
        mask = Image.new("L", im.size)
        mask.putdata([0 if i == 0 else 255 for i in im.get_flattened_data()])
        rgba = im.convert("RGBA")
        rgba.putalpha(Image.composite(rgba.getchannel("A"), mask, mask))
        return rgba
    rgba = im.convert("RGBA")
    if isinstance(key, str) and key.startswith("#") and len(key) == 7:
        color = tuple(int(key[i:i + 2], 16) for i in (1, 3, 5))
        rgba.putdata([(r, g, b, 0) if (r, g, b) == color else (r, g, b, a) for r, g, b, a in rgba.get_flattened_data()])
    return rgba


def frames(w: int, h: int, hint: tuple[int, int] | None, square_strips: bool):
    """(larghezza, altezza, n, verticale) di una striscia; None se l'immagine è un fotogramma solo."""
    if hint:
        fw, fh = hint
        if w % fw or h % fh:
            return "errore"
        cols, rows = w // fw, h // fh
        return (fw, fh, cols * rows, cols == 1 and rows > 1) if cols * rows > 1 else None
    if square_strips:
        if w > h and w % h == 0:
            return h, h, w // h, False
        if h > w and h % w == 0:
            return w, w, h // w, True
    return None


# ————————————————————————————————————————————————— installazione per tipo

class Importer:
    def __init__(self, pack: Path, game: Path, manifest: dict, data: dict, report: Report, dry: bool):
        self.pack, self.game, self.manifest, self.data, self.report, self.dry = pack, game, manifest, data, report, dry
        self.id = manifest["id"]
        self.prefix = manifest.get("prefisso", f"{self.id}-")
        self.out = game / "pacchetti" / self.id
        self.maps_out = game / "tiled" / self.id
        self.durata = int(manifest.get("durata", 120))
        self.overrides = manifest.get("fotogrammi", {})
        self.new = {k: {} for k in ("sprite", "animazioni", "specie", "oggetti", "sfondi", "mosse")}
        self.transitions: list[str] = []
        self.maps: list[str] = []
        # Definizioni globali portate dal pacchetto (tipi/efficacia/fisici/regole).
        self.types_add: dict = {}
        self.efficacia_add: dict = {}
        self.fisici_add: list[str] = []
        self.regole_add: dict = {}
        self.learnsets: dict = {}  # cid creatura → [[livello, id mossa], ...] da learnset.json
        self.tileset_paths: set[str] = set()

    # Percorsi.
    def rel(self, path: Path) -> str:
        return path.relative_to(self.pack).as_posix()

    def target(self, rel: str) -> str:
        return f"pacchetti/{self.id}/{rel}"

    def save(self, image: Image.Image, rel: str) -> str:
        if not self.dry:
            path = self.out / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            image.save(path)
        return self.target(rel)

    def image(self, path: Path) -> Image.Image | None:
        try:
            return to_rgba(path, self.manifest)
        except OSError as error:
            self.report.error(self.rel(path), f"immagine illeggibile ({error})")
            return None

    def frame_info(self, path: Path, im: Image.Image, square_strips: bool):
        name, hint = split_size(path.stem)
        override = self.overrides.get(self.rel(path), {})
        if "larghezza" in override and "altezza" in override:
            hint = (override["larghezza"], override["altezza"])
        info = frames(im.width, im.height, hint, square_strips)
        if info == "errore":
            self.report.error(self.rel(path), f"{im.width}×{im.height} non si divide in fotogrammi {hint[0]}×{hint[1]}")
            return name, None, override
        return name, info, override

    def sprite_entry(self, rel_out: str, im: Image.Image, info, override) -> dict:
        entry = {"immagine": rel_out}
        if info:
            fw, fh, n, vertical = info
            entry.update(larghezza=fw, altezza=fh, fotogrammi=n, durata=int(override.get("durata", self.durata * 2)))
            if vertical:
                entry["verticale"] = True
        else:
            entry.update(larghezza=im.width, altezza=im.height)
        return entry

    def pngs(self, folder: str, recursive=True) -> list[Path]:
        base = self.pack / folder
        if not base.exists():
            return []
        return sorted(p for p in (base.rglob("*") if recursive else base.glob("*")) if p.suffix.lower() == ".png")

    # Tileset.
    def tilesets(self):
        used_images: set[Path] = set()
        for path in sorted((self.pack / "tileset").rglob("*.tsj")):
            where = self.rel(path)
            ts = load_json(path, self.report, where)
            if not isinstance(ts, dict):
                if ts is not None:
                    self.report.error(where, "il tileset deve essere un oggetto JSON")
                continue
            used_images.update(self.tileset_images(ts, path, self.out / where))
            self.tileset_paths.add(where)
            if not self.dry:
                target = self.out / where
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps(ts, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            self.report.count("tileset")

        for path in self.pngs("tileset"):
            sidecar_tsj = path.with_suffix(".tsj")
            if self.rel(sidecar_tsj) in self.tileset_paths or path.resolve() in used_images:
                continue
            im = self.image(path)
            if im is None:
                continue
            where = self.rel(path)
            if im.width % T or im.height % T:
                self.report.error(where, f"{im.width}×{im.height}: un tileset deve essere una griglia di tessere {T}×{T}")
                continue
            columns, rows = im.width // T, im.height // T
            meta = {}
            if path.with_suffix(".json").exists():
                meta = load_json(path.with_suffix(".json"), self.report, self.rel(path.with_suffix(".json"))) or {}
            tiles: dict[int, dict] = {}
            for key, props in (meta.get("tessere") or {}).items():
                ids = self.tile_range(key, columns * rows, where)
                for tid in ids:
                    tile = tiles.setdefault(tid, {"id": tid})
                    for name, value in props.items():
                        if name == "comportamento":
                            if value not in BEHAVIORS:
                                self.report.warn(where, f"comportamento sconosciuto «{value}» sulla tessera {tid} (ammessi: {', '.join(sorted(BEHAVIORS - {''}))})")
                            tile.setdefault("properties", []).append({"name": "comportamento", "type": "string", "value": value})
                        elif name == "collisione":
                            tile.setdefault("properties", []).append({"name": "collisione", "type": "bool", "value": bool(value)})
                        elif name == "animazione":
                            seq = value.get("fotogrammi") or []
                            if any(not 0 <= f < columns * rows for f in seq):
                                self.report.error(where, f"animazione della tessera {tid}: fotogrammi fuori dal foglio")
                                continue
                            durations = value.get("durate") or [value.get("durata", 200)] * len(seq)
                            tile["animation"] = [{"tileid": f, "duration": int(d)} for f, d in zip(seq, durations)]
                        else:
                            tile.setdefault("properties", []).append({"name": name, "type": "string", "value": str(value)})
            name = split_size(path.stem)[0]
            self.save(im, where)
            tsj = {
                "type": "tileset", "version": "1.10", "tiledversion": "1.11.0", "name": meta.get("nome", name),
                "tilewidth": T, "tileheight": T, "tilecount": columns * rows, "columns": columns,
                "image": path.name, "imagewidth": im.width, "imageheight": im.height, "margin": 0, "spacing": 0,
                "tiles": [tiles[k] for k in sorted(tiles)],
                "properties": [{"name": "pacchetto", "type": "string", "value": self.id}],
            }
            relative = self.rel(path.with_name(f"{name}.tsj"))
            if relative in self.tileset_paths:
                self.report.error(where, f"più tileset usano il percorso {relative}")
                continue
            self.tileset_paths.add(relative)
            if not self.dry:
                (self.out / relative).write_text(json.dumps(tsj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            self.report.count("tileset")

    def tileset_images(self, tileset: dict, source: Path, target: Path) -> set[Path]:
        images: set[Path] = set()
        for owner in [tileset, *tileset.get("tiles", [])]:
            image = owner.get("image")
            if not image:
                continue
            src = (source.parent / image).resolve()
            try:
                inside = src.relative_to(self.pack.resolve()).as_posix()
            except ValueError:
                self.report.error(self.rel(source), f"{image} è fuori dal pacchetto")
                continue
            if not src.is_file():
                self.report.error(self.rel(source), f"immagine mancante {image}")
                continue
            images.add(src)
            im = self.image(src)
            if im is not None:
                self.save(im, inside)
                owner["image"] = os.path.relpath(self.out / inside, target.parent).replace(os.sep, "/")
        return images

    def tile_range(self, key: str, count: int, where: str) -> list[int]:
        ids = []
        for part in str(key).split(","):
            part = part.strip()
            if re.fullmatch(r"\d+-\d+", part):
                a, b = map(int, part.split("-"))
                ids += range(a, b + 1)
            elif part.isdigit():
                ids.append(int(part))
            else:
                self.report.error(where, f"tessere «{part}»: usa un numero o un intervallo come 16-23")
        bad = [i for i in ids if not 0 <= i < count]
        if bad:
            self.report.error(where, f"tessere fuori dal foglio: {bad[:5]}")
        return [i for i in ids if 0 <= i < count]

    # Personaggi.
    def characters(self):
        for path in self.pngs("personaggi"):
            im = self.image(path)
            if im is None:
                continue
            where = self.rel(path)
            inner = path.relative_to(self.pack / "personaggi")
            name = slug(split_size(path.stem)[0])
            if len(inner.parts) > 1:  # sottocartelle: pose libere (strisce) usate come sprite animati
                name_, info, override = self.frame_info(path, im, True)
                sid = f"{self.prefix}posa-{slug(inner.parent.as_posix())}-{slug(name_)}"
                self.new["sprite"][sid] = self.sprite_entry(self.save(im, f"personaggi/{inner.as_posix()}"), im, info, override)
                self.report.count("pose")
                continue
            if im.width == 48 and im.height % 4 == 0 and im.height // 4 in (16, 24, 32):
                sheet = im
            elif im.height in (16, 24, 32) and im.width == 9 * T:
                sheet = walk_from_strip(im)
            else:
                self.report.error(where, f"{im.width}×{im.height}: un personaggio è un foglio 3×4 (48×96 o 48×128) "
                                         "o una striscia di 9 pose (144×32); le pose libere vanno in una sottocartella")
                continue
            sid = f"{self.prefix}{name}"
            self.new["sprite"][sid] = {"immagine": self.save(sheet, f"personaggi/{name}.png"), "larghezza": 16,
                                       "altezza": sheet.height // 4, "camminata": True}
            self.report.count("personaggi")

    # Creature.
    def creatures(self):
        base = self.pack / "creature"
        if not base.exists():
            return
        types = set(self.data.get("tipi", {})) | set(self.types_add)
        moves = {**self.data.get("mosse", {}), **self.new["mosse"]}
        for folder in sorted(p for p in base.iterdir() if p.is_dir()):
            cid = slug(folder.name)
            where = self.rel(folder)
            parts = {p.stem: p for p in folder.glob("*.png")}
            for extra in set(parts) - CREATURE_PARTS:
                self.report.warn(where, f"{extra}.png ignorato (ammessi: {', '.join(sorted(CREATURE_PARTS))})")
            if "fronte" not in parts:
                self.report.error(where, "manca fronte.png")
                continue
            paths = {}
            for part in CREATURE_PARTS & set(parts):
                im = self.image(parts[part])
                if im is None:
                    continue
                if part in ("fronte", "retro") and im.width != im.height and not (im.height % im.width == 0):
                    self.report.warn(self.rel(parts[part]), f"{im.width}×{im.height}: fronte e retro dovrebbero essere quadrati")
                if part == "mappa" and (im.width > 32 or im.height % im.width):
                    self.report.warn(self.rel(parts[part]), f"{im.width}×{im.height}: l'icona da mappa è 16×16 o 32×32, "
                                                            "o una colonna di fotogrammi quadrati")
                paths[part] = self.save(im, f"creature/{cid}/{part}.png")
            if "retro" not in paths:
                back = self.image(parts["fronte"]).transpose(Image.FLIP_LEFT_RIGHT)
                paths["retro"] = self.save(back, f"creature/{cid}/retro.png")
                self.report.warn(where, "manca retro.png: uso il fronte specchiato")
            sheet = {}
            if (folder / "scheda.json").exists():
                sheet = load_json(folder / "scheda.json", self.report, f"{where}/scheda.json") or {}
            kinds = [t for t in sheet.get("tipi", ["Normale"]) if t in types] or ["Normale"]
            for t in set(sheet.get("tipi", [])) - types:
                self.report.warn(where, f"tipo sconosciuto «{t}» (tipi del progetto: {', '.join(sorted(types))})")
            learn = []
            # Il learnset del pacchetto (learnset.json) ha la precedenza sulla scheda.
            source_moves = self.learnsets.get(cid, sheet.get("mosse", []))
            for level, move in source_moves:
                if move in moves:
                    learn.append([int(level), move])
                else:
                    self.report.warn(where, f"mossa sconosciuta «{move}» tolta")
            if not learn:
                pool = sorted((m for m, v in moves.items() if v["tipo"] in kinds + ["Normale"]),
                              key=lambda m: (moves[m]["potenza"], m))
                learn = [[lvl, m] for lvl, m in zip((1, 1, 6, 11, 16, 22), pool[::max(1, len(pool) // 6)])]
            entry = {
                "nome": sheet.get("nome", folder.name.replace("-", " ").title()),
                "tipi": kinds[:2],
                "base": {**{s: 50 for s in ("ps", "att", "dif", "atsp", "difsp", "vel")}, **sheet.get("base", {})},
                "esperienza": int(sheet.get("esperienza", 64)),
                "cattura": int(sheet.get("cattura", 120)),
                "crescita": sheet.get("crescita", "medio-veloce") if sheet.get("crescita", "medio-veloce") in GROWTH else "medio-veloce",
                "mosse": learn,
                **{k: v for k, v in paths.items() if k in ("fronte", "retro", "mappa", "movimento")},
            }
            if sheet.get("descrizione"):
                entry["descrizione"] = sheet["descrizione"]
            if sheet.get("evoluzione"):
                evo = dict(sheet["evoluzione"])
                evo["in"] = f"{self.prefix}{slug(evo['in'])}" if (base / evo["in"]).exists() else evo["in"]
                entry["evoluzione"] = evo
            self.new["specie"][f"{self.prefix}{cid}"] = entry
            self.report.count("creature")

    # Oggetti.
    def items(self):
        table = {}
        if (self.pack / "oggetti" / "oggetti.json").exists():
            table = load_json(self.pack / "oggetti" / "oggetti.json", self.report, "oggetti/oggetti.json") or {}
        for path in self.pngs("oggetti"):
            im = self.image(path)
            if im is None:
                continue
            inner = path.relative_to(self.pack / "oggetti").with_suffix("").as_posix()
            oid = slug(inner)
            if max(im.size) > 32:
                self.report.warn(self.rel(path), f"{im.width}×{im.height}: le icone degli oggetti sono 24×24 (16–32)")
            sid = f"{self.prefix}ogg-{oid}"
            self.new["sprite"][sid] = {"immagine": self.save(im, f"oggetti/{inner}.png"), "larghezza": im.width, "altezza": im.height}
            spec = table.get(inner) or table.get(oid) or {}
            kind = spec.get("tipo", "chiave")
            if kind not in ITEM_TYPES:
                self.report.warn(self.rel(path), f"tipo «{kind}» sconosciuto, uso «chiave» (ammessi: {', '.join(sorted(ITEM_TYPES))})")
                kind = "chiave"
            entry = {"nome": spec.get("nome", Path(inner).name.replace("-", " ").capitalize()), "tipo": kind, "sprite": sid}
            for key in ("valore", "prezzo", "descrizione"):
                if key in spec:
                    entry[key] = spec[key]
            self.new["oggetti"][f"{self.prefix}{oid}"] = entry
            self.report.count("oggetti")

    # Decorazioni: sprite da mappa (fermi, o animati con la misura nel nome).
    def decorations(self):
        for path in self.pngs("decorazioni"):
            im = self.image(path)
            if im is None:
                continue
            inner = path.relative_to(self.pack / "decorazioni")
            name, info, override = self.frame_info(path, im, False)
            sid = f"{self.prefix}deco-{slug((inner.parent / name).as_posix())}"
            self.new["sprite"][sid] = self.sprite_entry(self.save(im, f"decorazioni/{inner.as_posix()}"), im, info, override)
            self.report.count("decorazioni")

    # Effetti: animazioni a fotogrammi; quelli in transizioni/ diventano motivi d'ingresso in lotta.
    def effects(self):
        for path in self.pngs("effetti"):
            im = self.image(path)
            if im is None:
                continue
            inner = path.relative_to(self.pack / "effetti")
            out = self.save(im, f"effetti/{inner.as_posix()}")
            if inner.parts[0] == "transizioni":
                self.transitions.append(out)
                self.report.count("transizioni")
                continue
            name, info, override = self.frame_info(path, im, True)
            fw, fh, n, _ = info or (im.width, im.height, 1, False)
            entry = {"immagine": out, "larghezza": fw, "altezza": fh, "durata": int(override.get("durata", self.durata))}
            for key in ("fotogrammi", "durate", "ciclo"):
                if key in override:
                    entry[key] = override[key]
            aid = f"{self.prefix}{slug((inner.parent / name).as_posix())}"
            self.new["animazioni"][aid] = entry
            self.report.count("effetti")

    # Immagini: scene, ritratti, interfaccia… (arene/ diventano sfondi di lotta).
    def pictures(self):
        for path in self.pngs("immagini"):
            im = self.image(path)
            if im is None:
                continue
            inner = path.relative_to(self.pack / "immagini")
            out = self.save(im, f"immagini/{inner.as_posix()}")
            if inner.parts[0] == "arene":
                self.new["sfondi"][f"{self.prefix}{slug(path.stem)}"] = arena_colors(im) | {"immagine": out}
                self.report.count("arene")
            else:
                if im.width > 240 or im.height > 160:
                    self.report.warn(self.rel(path), f"{im.width}×{im.height}: più grande dello schermo (240×160), verrà tagliata")
                self.report.count("immagini")

    # Mappe Tiled del pacchetto: vanno in tiled/<id>/ con i tileset ricollegati.
    def tiled_maps(self):
        base = self.pack / "mappe"
        if not base.exists():
            return
        existing_ids = {
            Path(rel).stem.casefold() for rel in self.data.get("mappe", [])
            if not rel.startswith(f"tiled/{self.id}/")
        }
        for path in sorted(base.rglob("*.tmj")):
            where = self.rel(path)
            map_id = path.stem.casefold()
            if map_id in existing_ids:
                self.report.error(where, f"id mappa duplicato «{path.stem}»")
                continue
            existing_ids.add(map_id)
            tmj = load_json(path, self.report, where)
            if not isinstance(tmj, dict):
                if tmj is not None:
                    self.report.error(where, "la mappa deve essere un oggetto JSON")
                continue
            target = self.maps_out / path.relative_to(base)
            for ref in tmj.get("tilesets", []):
                if not ref.get("source"):
                    self.tileset_images(ref, path, target)
                    continue
                src = (path.parent / ref["source"]).resolve()
                try:
                    inside = src.relative_to(self.pack.resolve()).as_posix()
                except ValueError:
                    self.report.error(self.rel(path), f"tileset {ref['source']} fuori dal pacchetto")
                    continue
                if inside not in self.tileset_paths:
                    self.report.error(where, f"tileset mancante {ref['source']} "
                                             "(serve un .tsj o un .png nella cartella tileset/)")
                ref["source"] = os.path.relpath(self.out / inside, target.parent).replace(os.sep, "/")
            if not self.dry:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps(tmj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            self.maps.append(target.relative_to(self.game).as_posix())
            self.report.count("mappe")

    # Definizioni globali: tipi + efficacia (tipi.json), mosse (mosse.json), regole (regole.json).
    def definitions(self):
        tipi_file = self.pack / "tipi.json"
        if tipi_file.exists():
            block = load_json(tipi_file, self.report, "tipi.json") or {}
            for name, info in (block.get("tipi") or {}).items():
                colore = (info or {}).get("colore") if isinstance(info, dict) else None
                self.types_add[name] = {"colore": colore or "#8a8f98"}
            for att, row in (block.get("efficacia") or {}).items():
                clean = {d: float(m) for d, m in row.items() if isinstance(m, (int, float))}
                if clean:
                    self.efficacia_add[att] = clean
            self.fisici_add = [t for t in (block.get("fisici") or []) if isinstance(t, str)]
            self.report.count("tipi", len(self.types_add))

        mosse_file = self.pack / "mosse.json"
        if mosse_file.exists():
            block = load_json(mosse_file, self.report, "mosse.json") or {}
            known_types = set(self.data.get("tipi", {})) | set(self.types_add)
            for mid, move in block.items():
                if not isinstance(move, dict):
                    self.report.warn("mosse.json", f"«{mid}» ignorata (non è un oggetto)")
                    continue
                entry = {
                    "nome": move.get("nome", mid),
                    "tipo": move.get("tipo", "Normale"),
                    "categoria": move.get("categoria", "danno") if move.get("categoria") in ("danno", "stato") else "danno",
                    "potenza": int(move.get("potenza", 0)),
                    "precisione": int(move.get("precisione", 100)),
                    "pp": int(move.get("pp", 10)),
                }
                for opt in ("priorita", "effetto", "descrizione", "animazione", "emerald"):
                    if move.get(opt) not in (None, "", {}):
                        entry[opt] = move[opt]
                if entry["categoria"] == "danno" and move.get("classeDanno") in ("fisica", "speciale"):
                    entry["classeDanno"] = move["classeDanno"]
                if entry["tipo"] not in known_types:
                    self.report.warn("mosse.json", f"«{mid}»: tipo sconosciuto «{entry['tipo']}»")
                self.new["mosse"][mid] = entry
            self.report.count("mosse", len(self.new["mosse"]))

        # learnset.json: moveset per livello di ogni creatura, cid → [[livello, id mossa], ...].
        # Sostituisce la lista mosse della scheda (ha la precedenza in creatures()).
        learn_file = self.pack / "learnset.json"
        if learn_file.exists():
            block = load_json(learn_file, self.report, "learnset.json") or {}
            for cid, rows in block.items():
                if isinstance(rows, list):
                    self.learnsets[cid] = [[int(lvl), mv] for lvl, mv in rows]

        regole_file = self.pack / "regole.json"
        if regole_file.exists():
            block = load_json(regole_file, self.report, "regole.json") or {}
            self.regole_add = {k: v for k, v in block.items() if isinstance(v, (int, float))}
            if self.regole_add:
                self.report.count("regole", len(self.regole_add))

    def run(self):
        unknown = [p.name for p in self.pack.iterdir() if p.is_dir() and p.name not in KINDS and not p.name.startswith((".", "_"))]
        for name in unknown:
            self.report.warn(name, f"cartella ignorata (tipi ammessi: {', '.join(KINDS)})")
        self.definitions()
        self.tilesets()
        self.characters()
        self.creatures()
        self.items()
        self.decorations()
        self.effects()
        self.pictures()
        self.tiled_maps()


def walk_from_strip(im: Image.Image) -> Image.Image:
    """Striscia di 9 pose: 0 giù, 1 su, 2 sinistra, 3-4 passi giù, 5-6 su, 7-8 sinistra → foglio 3×4."""
    h = im.height
    f = [im.crop((i * T, 0, i * T + T, h)) for i in range(9)]
    flip = lambda x: x.transpose(Image.FLIP_LEFT_RIGHT)  # noqa: E731
    grid = [[f[0], f[3], f[4]], [f[2], f[7], f[8]], [flip(f[2]), flip(f[7]), flip(f[8])], [f[1], f[5], f[6]]]
    sheet = Image.new("RGBA", (48, 4 * h), (0, 0, 0, 0))
    for r, row in enumerate(grid):
        for c, cell in enumerate(row):
            sheet.alpha_composite(cell, (c * T, r * h))
    return sheet


def arena_colors(im: Image.Image) -> dict:
    """Colori di riserva dello sfondo di lotta, presi dalle due metà dell'arena."""
    def mean(box):
        px = [p for p in im.crop(box).get_flattened_data() if p[3] > 0] or [(96, 160, 96, 255)]
        return tuple(sum(c[i] for c in px) // len(px) for i in range(3))

    def hexc(rgb, k=1.0):
        h, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb))
        r, g, b = colorsys.hls_to_rgb(h, max(0, min(1, l * k)), s)
        return "#%02x%02x%02x" % (int(r * 255), int(g * 255), int(b * 255))

    sky, ground = mean((0, 0, im.width, im.height // 2)), mean((0, im.height // 2, im.width, im.height))
    return {"cielo": [hexc(sky, 1.15), hexc(sky)], "terreno": [hexc(ground), hexc(ground, 0.8)],
            "piattaforma": [hexc(ground, 1.1), hexc(ground, 0.7)]}


# ————————————————————————————————————————————————— gioco.json

def remove_pack(data: dict, pack_id: str):
    for section in ("sprite", "animazioni", "specie", "oggetti", "sfondi", "mosse"):
        entries = data.get(section) or {}
        for key in [k for k, v in entries.items() if isinstance(v, dict) and v.get("pacchetto") == pack_id]:
            del entries[key]
    prefix = f"pacchetti/{pack_id}/"
    data["transizioni"] = [t for t in data.get("transizioni", []) if not t.startswith(prefix)]
    data["mappe"] = [m for m in data.get("mappe", []) if not m.startswith(f"tiled/{pack_id}/")]


def install(importer: Importer, data: dict):
    remove_pack(data, importer.id)
    # Asset di proprietà del pacchetto: li sostituisce (reimport pulito).
    for section, entries in importer.new.items():
        if section == "mosse":
            continue
        target = data.setdefault(section, {})
        for key, entry in entries.items():
            if key in target:
                importer.report.warn(section, f"«{key}» esiste già fuori dal pacchetto: la voce del pacchetto la sostituisce")
            target[key] = {**entry, "pacchetto": importer.id}
    data["transizioni"] = data.get("transizioni", []) + importer.transitions
    data["mappe"] = data.get("mappe", []) + importer.maps

    # Vocabolario condiviso (mosse, tipi, efficacia, fisici, regole): fusione NON distruttiva.
    # Ciò che esiste già nel progetto di destinazione resta com'è; si aggiunge solo il mancante.
    # Non porta il marcatore di pacchetto, quindi non viene tolto rimuovendo il pacchetto.
    mosse = data.setdefault("mosse", {})
    added_moves = 0
    for mid, entry in importer.new["mosse"].items():
        if mid not in mosse:
            mosse[mid] = entry
            added_moves += 1
    if added_moves != len(importer.new["mosse"]):
        importer.report.warn("mosse.json", f"{len(importer.new['mosse']) - added_moves} mosse già presenti: tenute quelle del progetto")

    tipi = data.setdefault("tipi", {})
    for name, info in importer.types_add.items():
        tipi.setdefault(name, info)
    efficacia = data.setdefault("efficacia", {})
    for att, row in importer.efficacia_add.items():
        dest = efficacia.setdefault(att, {})
        for d, mult in row.items():
            dest.setdefault(d, mult)
    fisici = data.setdefault("fisici", [])
    for t in importer.fisici_add:
        if t not in fisici:
            fisici.append(t)
    regole = data.setdefault("regole", {}) if importer.regole_add else data.get("regole")
    for k, v in importer.regole_add.items():
        regole.setdefault(k, v)
    if isinstance(data.get("regole"), dict) and not data["regole"]:
        del data["regole"]


def backup(game: Path, pack_id: str):
    stamp = time.strftime("%Y%m%d-%H%M%S")
    BACKUP.mkdir(parents=True, exist_ok=True)
    target = Path(tempfile.mkdtemp(prefix=f"pacchetto-{pack_id}-{stamp}-", dir=BACKUP))
    shutil.copyfile(game / "gioco.json", target / "gioco.json")
    for folder in (game / "pacchetti" / pack_id, game / "tiled" / pack_id):
        if folder.exists():
            shutil.copytree(folder, target / folder.relative_to(game))
    return target


def read_manifest(pack: Path, report: Report) -> dict | None:
    path = pack / "pacchetto.json"
    if not path.exists():
        report.error("pacchetto.json", "manca: è il file che descrive il pacchetto")
        return None
    manifest = load_json(path, report, "pacchetto.json")
    if manifest is None:
        return None
    for key in ("id", "nome", "autore", "licenza"):
        if not manifest.get(key):
            report.error("pacchetto.json", f"manca il campo «{key}»")
    if manifest.get("id") and not ID.match(manifest["id"]):
        report.error("pacchetto.json", f"id «{manifest['id']}»: solo minuscole, cifre e trattini")
    if manifest.get("id") in ("progetto",):
        report.error("pacchetto.json", "l'id «progetto» è riservato a quello che si crea dentro PoketRole")
    return manifest


def main():
    parser = argparse.ArgumentParser(description="Importa un pacchetto di asset in un progetto PoketRole.")
    parser.add_argument("pacchetto", nargs="?", help="cartella, .zip o .tgz del pacchetto")
    parser.add_argument("--progetto", default=str(DEFAULT_GAME))
    parser.add_argument("--prova", action="store_true", help="controlla soltanto, senza scrivere")
    parser.add_argument("--rimuovi", metavar="ID", help="toglie un pacchetto importato")
    args = parser.parse_args()
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    game = Path(args.progetto).resolve()
    data_path = game / "gioco.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))

    if args.rimuovi:
        if not ID.fullmatch(args.rimuovi):
            parser.error("l'id del pacchetto può contenere solo minuscole, cifre e trattini")
        if args.rimuovi == "progetto":
            sys.exit("Il pacchetto «progetto» contiene quello che crei in PoketRole: non si rimuove da qui.")
        owned = any(isinstance(v, dict) and v.get("pacchetto") == args.rimuovi
                    for section in ("sprite", "animazioni", "specie", "oggetti", "sfondi", "mosse")
                    for v in (data.get(section) or {}).values())
        if not owned and not (game / "pacchetti" / args.rimuovi).exists() and not (game / "tiled" / args.rimuovi).exists():
            sys.exit(f"Pacchetto «{args.rimuovi}» non trovato in {game}.")
        print(f"Copia di sicurezza in {backup(game, args.rimuovi)}")
        remove_pack(data, args.rimuovi)
        for folder in (game / "pacchetti" / args.rimuovi, game / "tiled" / args.rimuovi):
            if folder.exists():
                shutil.rmtree(folder)
        data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        problems = check(game, data)
        print(f"Pacchetto {args.rimuovi} rimosso. " + (f"{len(problems)} riferimenti rimasti scoperti:" if problems else "Nessun riferimento scoperto."))
        for line in problems[:40]:
            print("  " + line)
        sys.exit(1 if problems else 0)

    if not args.pacchetto:
        parser.error("indica il pacchetto da importare")
    pack, temp = unpack(Path(args.pacchetto).resolve())
    report = Report()
    manifest = read_manifest(pack, report)
    if manifest and not report.errors:
        importer = Importer(pack, game, manifest, data, report, dry=True)
        if any(pack.is_relative_to(folder.resolve()) for folder in (importer.out, importer.maps_out)):
            report.error("pacchetto", "usa una cartella sorgente esterna alla versione installata")
        else:
            importer.run()  # primo giro: solo controlli
        if not report.errors and not args.prova:
            saved = backup(game, manifest["id"])
            for folder in (game / "pacchetti" / manifest["id"], game / "tiled" / manifest["id"]):
                if folder.exists():
                    shutil.rmtree(folder)
            report = Report()
            importer = Importer(pack, game, manifest, data, report, dry=False)
            importer.run()
            install(importer, data)
            (importer.out).mkdir(parents=True, exist_ok=True)
            installed = {**manifest, "importato": time.strftime("%Y-%m-%d %H:%M"),
                         "voci": {k: sorted(v) for k, v in importer.new.items() if v}, "mappe": importer.maps}
            (importer.out / "pacchetto.json").write_text(json.dumps(installed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            for extra in ("LEGGIMI.md", "anteprima.png"):
                if (pack / extra).exists():
                    shutil.copyfile(pack / extra, importer.out / extra)
            data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Copia di sicurezza della versione precedente in {saved}")

    print(f"Pacchetto: {manifest.get('nome') if manifest else '?'} ({manifest.get('id') if manifest else '?'})")
    for kind, n in sorted(report.counts.items()):
        print(f"  {kind:14} {n}")
    for line in report.warnings:
        print("  avviso  " + line)
    for line in report.errors:
        print("  ERRORE  " + line)
    if temp:
        temp.cleanup()
    if report.errors:
        print("Import non eseguito: correggi gli errori e riprova." if not args.prova else "Il pacchetto ha errori.")
        sys.exit(1)
    if args.prova:
        print("Controllo superato: il pacchetto si può importare.")
        return
    problems = check(game, data)
    if problems:
        print(f"{len(problems)} problemi nel progetto dopo l'import:")
        for line in problems[:40]:
            print("  " + line)
        sys.exit(1)
    print("Import completato, progetto verificato.")


if __name__ == "__main__":
    main()
