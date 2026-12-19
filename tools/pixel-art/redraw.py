"""Regenerate the original game art in place. Run from any directory with Pillow installed.

The project manifests provide asset paths, atlas IDs, image dimensions and frame layouts.
Tiled map layers, events and collision data are never written by this tool.
"""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw

from sprites import TYPE_RAMPS, activity, creature, effect, icon, portrait, sheet, transition, walker
from terrain import (
    CAVE, COAST, DUNE, GLASS, HALL, INK, MEADOW, MOSS, REEF, SAND, SNOW, STONE, TERRA, WALL, WATER, WOOD,
    boulder, canvas, flowers, furniture, grass, limelume_atlas, prop_value, put_tile, rng,
    room_atlas, terrain, theme_for, tuft_tree, water, world_atlas,
)


ROOT = Path(__file__).resolve().parents[2] / "assets" / "borgo-limelume"
LIMELUME = "pacchetti/limelume"
ARCIPELAGO = "pacchetti/arcipelago"


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def size_of(path):
    with Image.open(path) as image:
        return image.size


def save(path, image):
    if path.exists():
        with Image.open(path) as old:
            if old.mode == image.mode and old.size == image.size and old.tobytes() == image.tobytes():
                return
    image.save(path, optimize=True)


def animation_atlas(meta):
    image, _ = canvas((meta["imagewidth"], meta["imageheight"]))
    for tile in meta["tiles"]:
        frames = [f["tileid"] for f in tile.get("animation", [{"tileid": tile["id"]}])]
        for phase, index in enumerate(frames):
            key = tile["id"]
            if prop_value(tile, "comportamento") == "acqua":
                frame = water(phase, 1)
            else:
                art, d = canvas()
                kind = key % 6
                if kind < 2:
                    art = flowers(key, petals=("#f2af79", "#e7d488", "#f7e4ba")[phase % 3])
                elif kind == 2:
                    art = boulder(STONE, key).resize((16, 16), Image.Resampling.NEAREST)
                elif kind == 3:
                    d.rectangle((6, 8, 9, 15), fill=WOOD[0])
                    d.rounded_rectangle((4, 3, 11, 10), radius=2, fill=WOOD[0])
                    d.rectangle((5, 5, 10, 8), fill=SAND[phase % 3 + 1])
                    d.point((7, 5), fill=WALL[3])
                elif kind == 4:
                    art = terrain(STONE, "pavers", key)
                    ImageDraw.Draw(art).line((3, 12, 12, 12), fill=GLASS[phase % 3 + 1])
                else:
                    d.ellipse((2, 6, 13, 14), fill=WOOD[0], outline=INK)
                    d.ellipse((4, 7, 11, 11), fill=GLASS[0])
                    d.line((5 + phase % 3, 9, 7 + phase % 3, 9), fill=GLASS[2])
                frame = art
            put_tile(image, frame, index, meta["columns"])
    return image


def backdrop(name, size=(240, 112)):
    w, h = size
    r = rng(name)
    theme = theme_for(name, name == "arena-interna")
    ground = theme.path if theme in (COAST, DUNE, HALL) else theme.ground
    scene, d = canvas(size, ground[2])
    horizon = max(4, round(h * .42))
    if theme == HALL:
        d.rectangle((0, 0, w - 1, horizon), fill=HALL.ground[1])
        for x in range(0, w, max(8, w // 7)):
            d.rectangle((x, 0, x + max(3, w // 16), horizon - 3), fill=HALL.ground[0])
            d.line((x + 1, 0, x + 1, horizon), fill=HALL.ground[2])
        d.line((0, horizon, w - 1, horizon), fill=STONE[0], width=2)
    elif theme in (CAVE, REEF):
        d.rectangle((0, 0, w - 1, horizon), fill=theme.ground[0])
        for x in range(-10, w, max(7, w // 12)):
            y = r.randrange(2, max(3, horizon // 2))
            d.polygon([(x - 6, horizon), (x, y + 3), (x + 10, y), (x + 17, y + 5), (x + 23, horizon)], fill=theme.ground[1])
            d.line((x, y + 4, x + 10, y + 1), fill=theme.ground[2])
    else:
        sky = "#b8d5ca" if theme == MEADOW else "#bbd0d5"
        d.rectangle((0, 0, w - 1, horizon), fill=sky)
        for x in range(w // 10, w, max(1, w // 3)):
            y = r.randrange(0, max(1, horizon // 4))
            d.rectangle((x, y + 3, x + w // 7, y + 5), fill="#e2e8d5")
            d.rectangle((x + 3, y + 1, x + max(3, w // 10), y + 3), fill="#e2e8d5")
        for layer in range(2):
            pts = [(x, horizon - r.randrange(0, max(1, horizon // (2 + layer))) + layer * 3)
                   for x in range(-2, w + 20, max(6, w // 16))]
            pts.extend([(w, horizon), (0, horizon)])
            d.polygon(pts, fill=(theme.ground[3], theme.ground[1])[layer])
        if theme in (MEADOW, COAST, SNOW) or theme.land == "grass":
            for x in range(-5, w, max(7, w // 12)):
                tree = tuft_tree(theme.plants, x, "pine" if theme == SNOW else "oak")
                s = max(6, min(22, w // 10))
                tree = tree.resize((s, s), Image.Resampling.NEAREST)
                scene.paste(tree, (x, horizon - s + r.randrange(2, 6)), tree)
    for y in range(horizon + 2, h, 5):
        for x in range(r.randrange(6), w, max(6, w // 16)):
            offset = r.randrange(5)
            tone = r.choice((ground[1], ground[3], ground[2]))
            d.line((x + offset, y, x + offset + 1 + (y - horizon) // 25, y), fill=tone)
    return scene


def decor(key, size, index=0):
    if "segnale" in key or "ingresso" in key:
        image, d = canvas(size)
        w, h = size
        x, y = w // 2, h // 2
        d.rectangle((x - 1, y - 1, x + 1, h - 2), fill=WOOD[0])
        d.rounded_rectangle((w // 5, y - h // 5, w - w // 5 - 1, y + 1), radius=2, fill=WOOD[2], outline=WOOD[0])
        d.line((w // 4, y - 1, w - w // 4, y - 1), fill=WOOD[3])
        return image
    if "pianta" in key:
        return furniture("plant", WOOD, (key, index)).resize(size, Image.Resampling.NEAREST)
    if any(v in key for v in ("impronta", "traccia")):
        image, d = canvas(size)
        x, y = size[0] // 2, size[1] // 2
        d.ellipse((x - 3, y - 1, x + 3, y + 3), fill=STONE[0])
        for i in (-4, -1, 2):
            d.ellipse((x + i, y - 4, x + i + 2, y - 2), fill=STONE[0])
        return image
    if "tappeto" in key:
        image, d = canvas(size)
        w, h = size
        d.rounded_rectangle((1, 1, w - 2, h - 2), radius=2, fill=TERRA[1], outline=TERRA[0])
        d.rectangle((3, 3, w - 4, h - 4), outline=SAND[3])
        d.line((w // 3, h // 2, 2 * w // 3, h // 2), fill=SAND[2])
        return image
    kind = rng(key).choice(("cabinet", "plant", "books", "seat", "machine"))
    return furniture(kind, WOOD, (key, index)).resize(size, Image.Resampling.NEAREST)


def lettering(path):
    with Image.open(path) as source:
        image = source.convert("RGBA")
    image.putdata([(0, 0, 0, 0) if not a else (38, 55, 70, a) if r < 100 else (145, 173, 166, a)
                   for r, _, _, a in image.get_flattened_data()])
    return image


def previews(maps, game, output):
    map_path = ROOT / "tiled" / "borgo-limelume.tmj"
    data = maps[map_path]
    preview, _ = canvas((data["width"] * 16, data["height"] * 16), data["backgroundcolor"])
    references = []
    for ref in data["tilesets"]:
        meta_path = (map_path.parent / ref["source"]).resolve()
        references.append((ref["firstgid"], meta_path.parent, load(meta_path)))
    for layer in data["layers"]:
        if layer["type"] == "tilelayer" and layer.get("visible", True) and layer["name"] != "Collisioni":
            for index, gid in enumerate(layer["data"]):
                if not gid:
                    continue
                first, folder, tileset = max((ref for ref in references if ref[0] <= gid), key=lambda ref: ref[0])
                if "image" not in tileset:
                    continue
                local = gid - first
                x, y = (local % tileset["columns"]) * 16, (local // tileset["columns"]) * 16
                tile = output[folder / tileset["image"]].crop((x, y, x + 16, y + 16))
                preview.alpha_composite(tile, ((index % data["width"]) * 16, (index // data["width"]) * 16))
        elif layer["type"] == "objectgroup":
            for obj in layer.get("objects", ()):
                gid = obj.get("gid")
                if not gid:
                    continue
                first, _, resource = max((ref for ref in references if ref[0] <= gid), key=lambda ref: ref[0])
                tile = next((t for t in resource.get("tiles", ()) if t["id"] == gid - first), None)
                key = prop_value(tile, "ID") if tile else None
                info = game["sprite"].get(key)
                if info and info.get("camminata"):
                    graphic = output[ROOT / info["immagine"]].crop((0, 0, info["larghezza"], info["altezza"]))
                    preview.alpha_composite(graphic, (round(obj["x"]), round(obj["y"]) - graphic.height))
    save(ROOT / "anteprima-mappa.png", preview.resize((preview.width * 2, preview.height * 2), Image.Resampling.NEAREST))

    gallery, d = canvas((340, 168), "#d6dfcd")
    for index, key in enumerate(("riva", "nereo", "alba", "mamma", "guardiana")):
        person = game["sprite"][key]["immagine"]
        gallery.alpha_composite(output[ROOT / person], (12 + index * 64, 20))
    d.line((10, 120, 329, 120), fill="#a7b9a2")
    for index, key in enumerate(("muscorno", "selvorno", "lanternide", "lumanide", "sassorno", "brinide")):
        picture = output[ROOT / game["specie"][key]["fronte"]]
        gallery.alpha_composite(picture, (7 + index * 55, 117))
    save(ROOT / "anteprima-sprite.png", gallery.resize((680, 336), Image.Resampling.NEAREST))


def main(archipelago_only=False):
    game_file = ROOT / "gioco.json"
    game = load(game_file)
    manifest_changed = False
    output = {}
    counts = Counter()

    def included(path):
        return not archipelago_only or path.is_relative_to(ROOT / ARCIPELAGO)

    def register(path, category, image):
        if included(path) and path not in output:
            output[path] = image
            counts[category] += 1

    def job(relative, category, draw):
        path = ROOT / relative
        if included(path) and path not in output:
            if not path.is_file():
                raise FileNotFoundError(path)
            register(path, category, draw(size_of(path)))

    maps = {ROOT / path: load(ROOT / path) for path in game["mappe"]}
    outdoors = {path.stem for path, data in maps.items() if prop_value(data, "connessioni") is not None}
    tilesets = {path for folder in ("tiled", "pacchetti") for path in (ROOT / folder).rglob("*.tsj")}
    for path in sorted(tilesets):
        if not included(path):
            continue
        meta = load(path)
        name = path.stem
        if name == "sprite":
            for tile in meta["tiles"]:
                key = prop_value(tile, "ID")
                if tile["image"].endswith("-fermo.png"):
                    target = (path.parent / tile["image"]).resolve()
                    register(target, "personaggi", walker(key, size_of(target)))
            continue
        if not meta.get("image"):
            continue
        if name == "limelume":
            image = limelume_atlas(meta)
        elif name == "interni":
            image = room_atlas(meta)
        elif name == "gba-animazioni":
            image = animation_atlas(meta)
        elif name == "gba-impronte":
            image, _ = canvas((meta["imagewidth"], meta["imageheight"]))
            for index in range(meta["tilecount"]):
                print_image = Image.new("RGBA", (16, 16))
                d = ImageDraw.Draw(print_image)
                r = rng(index)
                w, h = r.randint(3, 5), r.randint(2, 4)
                d.ellipse((8 - w, 9 - h, 8 + w, 9 + h), fill=STONE[0])
                for i in range(r.randint(2, 4)):
                    x = 4 + i * 2
                    d.rectangle((x, 3, x + 1, 4), fill=STONE[1])
                put_tile(image, print_image, index, meta["columns"])
        else:
            image = world_atlas(meta, name not in outdoors and not name.startswith("arena-"))
        register(path.parent / meta["image"], "atlanti Tiled", image)

    # Evolution lines share a silhouette. Their own type and key still influence color and anatomy.
    parents = {v["evoluzione"]["in"]: key for key, v in game["specie"].items() if isinstance(v.get("evoluzione"), dict) and v["evoluzione"].get("in")}
    for key, species in game["specie"].items():
        family = key
        visited = set()
        while family in parents and family not in visited:
            visited.add(family)
            family = parents[family]
        if key in ("selvorno", "lumanide"):
            family = key
        primary, *other = species["tipi"]
        secondary = other[0] if other else "Normale"

        def creature_sheet(size, view):
            if view in ("mappa", "movimento") and size[1] >= 2 * size[0]:
                return sheet(size, (size[0], size[0]), lambda c, row, i: creature(family, primary, secondary, (size[0], size[0]), pose=i))
            return creature(family, primary, secondary, size, back=view == "retro")

        for view in ("fronte", "retro", "mappa", "movimento"):
            relative = species.get(view)
            if relative:
                job(relative, "creature", lambda size: creature_sheet(size, view))
        if not archipelago_only and key in ("muscorno", "selvorno", "lanternide", "lumanide", "sassorno", "brinide"):
            relative = f"{LIMELUME}/creature/{key}/movimento.png"
            if not species.get("movimento"):
                species["movimento"] = relative
                manifest_changed = True
            if species["movimento"] == relative and ROOT / relative not in output:
                w, _ = size_of(ROOT / species["fronte"])
                register(ROOT / relative, "creature", creature_sheet((w, w * 4), "movimento"))

    for name, info in game["sprite"].items():
        path = info["immagine"]
        parts = path.split("/")
        identity = ("protagonista" if "protagonista" in name else
                    "compagna" if "compagna" in name or "stella" in name else name.removeprefix("gba-"))
        if info.get("camminata"):
            frame = (info["larghezza"], info["altezza"])
            job(path, "personaggi", lambda size: sheet(size, frame, lambda col, row, _: walker(identity, frame, row % 4, col, "corsa" in name)))
        elif "personaggi" in parts and any(p in parts for p in ("protagonista", "compagna")):
            frame = (info["larghezza"], info["altezza"])
            job(path, "personaggi", lambda size: sheet(size, frame, lambda col, row, i: activity(identity, frame, name, i)))
        elif "personaggi" in parts and "biciclette" not in parts:
            frame = (info.get("larghezza", 16), info.get("altezza", 32))
            job(path, "personaggi", lambda size: sheet(size, frame, lambda col, row, i: walker(identity, frame, blink=i % 4 == 2)))
        elif name.startswith("ogg-") or "oggetti" in parts:
            job(path, "oggetti", lambda size: icon(name, size))
        else:
            job(path, "decorazioni", lambda size: sheet(size, (info.get("larghezza", size[0]), info.get("altezza", size[1])),
                                                        lambda col, row, i: decor(name, (info.get("larghezza", size[0]), info.get("altezza", size[1])), i)))

    battle_pose = game["giocatore"].get("lotta")
    if battle_pose and included(ROOT / battle_pose):
        target = ROOT / battle_pose
        size = size_of(target)
        square = (size[0], size[0])
        output[target] = sheet(size, square, lambda c, row, i: portrait("protagonista", square, 3, i % 3))

    backgrounds = game.setdefault("sfondi", {})
    for key in ("prato", "erba", "interno", "acqua"):
        relative = f"{LIMELUME}/immagini/arene/{key}.png"
        if not archipelago_only and backgrounds.get(key, {}).get("immagine") != relative:
            backgrounds.setdefault(key, {})["immagine"] = relative
            manifest_changed = True
    for key, background in backgrounds.items():
        if not background.get("immagine") or not included(ROOT / background["immagine"]):
            continue
        name = {"interno": "arena-interna", "acqua": "arena-onde", "erba": "arena-muschi"}.get(key, key)
        image = backdrop(name)
        theme = theme_for(name, name == "arena-interna")
        style = {"quadro": True, "cielo": ["#b8d5ca"], "terreno": list(theme.ground), "piattaforma": list(theme.path if theme in (COAST, DUNE, HALL) else theme.ground)}
        rel = background["immagine"]
        if any(background.get(k) != v for k, v in style.items()):
            background.update(style)
            manifest_changed = True
        register(ROOT / background["immagine"], "arene", image)

    move_types = {v.get("animazione"): v["tipo"] for v in game["mosse"].values()}
    original_effects = {"colpo": "Normale", "aura": "Psico", "onda": "Acqua", "polvere": "Veleno",
                        "foglie": "Erba", "lampo": "Elettro", "roccia": "Roccia", "fiamma": "Fuoco"}
    for key, kind in original_effects.items():
        relative = f"{LIMELUME}/effetti/{key}.png"
        if not included(ROOT / relative):
            continue
        graphic = sheet((192, 32), (32, 32), lambda c, row, i: effect((32, 32), kind, i, 6, key))
        register(ROOT / relative, "effetti", graphic)
        definition = {"immagine": relative, "larghezza": 32, "altezza": 32, "durata": 60,
                      "durate": [45, 50, 85, 65, 50, 45], "ciclo": False}
        if key not in game["animazioni"]:
            game["animazioni"][key] = definition
            manifest_changed = True

    for key, definition in game.get("animazioni", {}).items():
        frame = (definition["larghezza"], definition["altezza"])
        kind = move_types.get(key, rng(key).choice(tuple(TYPE_RAMPS)))
        job(definition["immagine"], "effetti",
            lambda size: sheet(size, frame, lambda c, row, i: effect(frame, kind, i, (size[0] // frame[0]) * (size[1] // frame[1]), key)))

    for path in game.get("transizioni", ()):
        job(path, "transizioni", lambda size: transition(size, path))

    for data in maps.values():
        for path in re.findall(r"(?:pacchetti|gba|sprites)/[^\s\"\\]+\.png", json.dumps(data, ensure_ascii=False)):
            if (ROOT / path).is_file():
                if "/caratteri/" in path and "freccia" not in path:
                    job(path, "tipografia", lambda _: lettering(ROOT / path))
                elif "/ritratti/" in path:
                    job(path, "ritratti", lambda size: portrait(path, size))
                elif "/frutti/" in path:
                    job(path, "oggetti", lambda size: icon(path, size))
                elif any(folder in path for folder in ("/scenari/", "/immagini/", "/interfaccia/")):
                    job(path, "scenari", lambda size: backdrop(path, size))
                else:
                    job(path, "effetti", lambda size: transition(size, path))

    for path, image in output.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        save(path, image)
    if not archipelago_only:
        previews(maps, game, output)
    if manifest_changed:
        game_file.write_text(json.dumps(game, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(", ".join(f"{n} {category}" for category, n in counts.items()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arcipelago", action="store_true", help="Aggiorna solo la grafica del pacchetto Arcipelago.")
    main(parser.parse_args().arcipelago)


