"""Original 16 px environment art for the Limelume Tiled project."""
from dataclasses import dataclass
from hashlib import blake2b
from random import Random

from PIL import Image, ImageColor, ImageDraw, ImageOps


def rng(key):
    return Random(int.from_bytes(blake2b(str(key).encode(), digest_size=8).digest()))


INK = "#263746"
WOOD = ("#63433c", "#a3674d", "#cd9362", "#efbd84")
STONE = ("#455064", "#657384", "#8e9ba3", "#c5cbc1")
GLASS = ("#294b64", "#39778c", "#70b4b8", "#d4eee0")
TERRA = ("#663d46", "#a45146", "#d67452", "#f7ab70")
SLATE = ("#343f63", "#4c5c8b", "#6f8ab0", "#acbcd1")
MOSS = ("#34563a", "#547a43", "#80a954", "#b1ce72")
WATER = ("#245c78", "#367e9c", "#56a8b7", "#9bdccc")
SAND = ("#a57450", "#c99b66", "#dfb980", "#f7ddab")
WALL = ("#83665b", "#b49276", "#ddbb90", "#f6dfb4")


@dataclass(frozen=True)
class Theme:
    ground: tuple
    path: tuple
    roof: tuple
    wall: tuple
    plants: tuple
    land: str
    paving: str


MEADOW = Theme(MOSS, SAND, TERRA, WALL, MOSS, "grass", "dirt")
WOODS = Theme(("#304c43", "#4b7353", "#709859", "#a4bf66"), SAND, SLATE, WALL, MOSS, "grass", "dirt")
COAST = Theme(("#416762", "#629880", "#88b587", "#b9d199"), SAND, SLATE, WALL, MOSS, "grass", "dirt")
DUNE = Theme(SAND, ("#97674f", "#ae7c58", "#cf9c64", "#e7bb82"), TERRA, WALL, MOSS, "dirt", "dirt")
CAVE = Theme(("#403b55", "#58536c", "#777487", "#a39caa"), ("#3f4157", "#55576c", "#6a7287", "#a5aabe"), SLATE, STONE, MOSS, "rock", "pavers")
SNOW = Theme(("#668499", "#98afb9", "#c5d6d2", "#f0eee3"), STONE, SLATE, WALL, WOODS.ground, "dirt", "pavers")
ASH = Theme(("#523f4c", "#7d5b59", "#9c7064", "#c18872"), SAND, TERRA, WALL, MOSS, "rock", "dirt")
TOWN = Theme(COAST.ground, ("#6e746e", "#8a9185", "#aeb4a1", "#d9d7bb"), TERRA, WALL, MOSS, "grass", "pavers")
REEF = Theme(("#2c4f6c", "#3b6b87", "#558da0", "#8fbea9"), ("#456980", "#547f92", "#76a6aa", "#a6c8af"), SLATE, STONE, MOSS, "reef", "dirt")
ROOM = Theme(WALL, WOOD, TERRA, WALL, MOSS, "wall", "wood")
HALL = Theme(("#626a80", "#777e96", "#a2aab5", "#dedbd1"), ("#687c8b", "#8298a1", "#acb8b2", "#d5d9c9"), SLATE, WALL, MOSS, "wall", "pavers")


def theme_for(name, indoor=False):
    if indoor:
        return HALL if any(s in name for s in ("laboratorio", "palestra", "sala", "cupola", "aula", "infermeria", "torre")) else ROOM
    for theme, words in (
        (REEF, ("fondale", "sottacqua")), (SNOW, ("neve",)), (DUNE, ("sabbia", "miraggio", "piramide")),
        (ASH, ("cenere", "cratere", "pietra-rossa", "sorgenti")), (CAVE, ("buia", "galleria", "grotta", "tavolato")),
        (COAST, ("costiera", "acqua", "on-de", "onde", "riva", "banchina", "porto", "scoglio", "zattere")),
        (WOODS, ("muschi", "cedri", "carsiche", "vivaio", "sospeso")),
        (TOWN, ("citta", "ville", "distretto", "piazzale", "osservatorio")),
    ):
        if any(word in name for word in words):
            return theme
    return MEADOW


def canvas(size=(16, 16), color=None):
    image = Image.new("RGBA", size, color if color else (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def terrain(palette, kind, seed):
    shade, mid, light, shine = palette
    image, d = canvas(color=light)
    r = rng((seed, kind))
    if kind == "wall":
        d.rectangle((0, 0, 15, 2), fill=shine)
        d.line((0, 3, 15, 3), fill=mid)
        d.rectangle((0, 12, 15, 15), fill=shade)
        d.line((0, 12, 15, 12), fill=shine)
        d.line((0, 14, 15, 14), fill=mid)
        for x in range(1, 16, 4):
            d.line((x, 5, x, 11), fill=mid)
    elif kind == "wood":
        for y in range(0, 16, 4):
            d.line((0, y, 15, y), fill=mid)
            d.line((0, y + 1, 15, y + 1), fill=shine)
            x = (y * 3 + 4) % 16
            d.line((x, y + 1, x, y + 3), fill=mid)
            d.line((r.randrange(7), y + 2, r.randrange(8, 15), y + 2), fill=light)
    elif kind == "pavers":
        for y in (0, 8):
            d.line((0, y, 15, y), fill=mid)
            d.line((0, y + 1, 15, y + 1), fill=shine)
            for x in range(y // 2, 16, 8):
                d.line((x, y + 1, x, y + 7), fill=mid)
            for x in (4, 12):
                d.point(((x + y // 2) % 16, y + 5), fill=mid)
    else:
        count = {"grass": 5, "dirt": 7, "rock": 9, "reef": 9}[kind]
        for _ in range(count):
            x, y = r.randrange(1, 14), r.randrange(1, 15)
            if kind == "grass":
                d.line((x, y, x + 1, y + 1, x + 2, y), fill=mid)
                d.point((x, y - 1), fill=shine)
            else:
                d.line((x, y, x + r.randrange(1, 3), y), fill=r.choice((mid, shine, light)))
    return image


def grass(palette, seed, size=32):
    image, d = canvas((size, size))
    r = rng(seed)
    shade, mid, light, shine = palette
    for y in range(3, size, 4):
        for x in range(0, size, 4):
            a = min(size - 2, x + r.randrange(3))
            b = min(size - 1, y + r.randrange(3))
            d.line((a - 2, b - 2, a, b, a + 2, b - 3), fill=shade)
            d.line((a, b - 4, a + 1, b - 1), fill=mid)
            d.point((a, b - 4), fill=shine)
            d.point((a + 2, b - 4), fill=light)
    return image


def water(frame, seed=0, palette=WATER, size=(16, 16)):
    shade, mid, light, shine = palette
    image, d = canvas(size, mid)
    w, h = size
    r = rng(seed)
    for y, start, length in ((3, 1, 5), (8, 9, 6), (12, 4, 4), (15, 13, 3)):
        if y >= h:
            break
        start += r.randrange(2) + frame
        for i in range(length):
            d.point(((start + i) % w, y), fill=light if 0 < i < length - 1 else shade)
        if y == 8:
            d.point(((start + 2) % w, y), fill=shine)
        if y + 1 < h:
            d.point(((start + length + 2) % w, y + 1), fill=shade)
    return image


def tuft_tree(palette, seed, style="oak"):
    image, d = canvas((32, 32))
    shade, mid, light, shine = palette
    r = rng(seed)
    d.ellipse((6, 25, 30, 30), fill=(31, 56, 55, 75))
    d.polygon([(12, 26), (13, 19), (20, 19), (20, 25), (22, 28), (10, 28)], fill=WOOD[0])
    d.polygon([(15, 20), (17, 20), (17, 26), (13, 27)], fill=WOOD[2])
    if style == "pine":
        for x, y, reach in ((16, 12, 13), (16, 5, 10), (16, 0, 7)):
            pts = [(x, y), (x + reach, y + 12), (x + 5, y + 14), (x - 3, y + 15), (x - reach, y + 12)]
            d.polygon(pts, fill=shade, outline="#293e3d")
            d.polygon([(x, y + 2), (x + 4, y + 10), (x, y + 13), (x - reach + 2, y + 11)], fill=mid)
            d.line((x - reach + 3, y + 10, x, y + 3), fill=light)
        return image
    for x, y, w, h in ((10, 13, 9, 8), (20, 15, 10, 8), (12, 8, 8, 7), (21, 7, 8, 6), (9, 11, 6, 6), (17, 11, 8, 7)):
        d.ellipse((x - w, y - h, x + w, y + h), fill=shade)
        d.ellipse((x - w + 1, y - h + 1, x + w - 1, y + h - 2), fill=mid)
        d.ellipse((x - w + 2, y - h + 1, x + w - 4, y + h - 5), fill=light)
        d.line((x - 3, y - h + 2, x + 1, y - h + 2), fill=shine)
        d.point((x - 4, y - h + 3), fill=shine)
        if style == "orchard" and r.random() < .7:
            d.rectangle((x, y, x + 2, y + 2), fill="#cf984d")
            d.point((x, y), fill="#ffe1a0")
    return image


def boulder(palette, seed):
    image, d = canvas((32, 32))
    r = rng(seed)
    shade, mid, light, shine = palette
    x = r.randrange(0, 4)
    d.ellipse((2, 22, 31, 29), fill=(33, 39, 51, 65))
    d.polygon([(2, 22), (5, 14), (9 + x, 8), (22, 7), (28, 12), (30, 22), (26, 27), (8, 28)], fill=shade, outline=INK)
    d.polygon([(4, 21), (8, 14), (13, 10), (22, 9), (27, 14), (24, 19), (15, 20), (11, 26), (7, 25)], fill=mid)
    d.polygon([(8, 15), (12, 10), (21, 9), (24, 13), (17, 16), (12, 15), (7, 21)], fill=light)
    d.line((10, 13, 14, 11, 20, 11), fill=shine)
    d.line((23, 18, 19, 20, 19, 23), fill=shade)
    d.line((20, 23, 24, 21), fill=mid)
    return image


def flowers(seed, size=16, petals="#f29886"):
    image, d = canvas((size, size))
    r = rng(seed)
    for _ in range(size // 3):
        x, y = r.randrange(2, size - 2), r.randrange(4, size - 4)
        d.line((x - 2, y + 2, x, y + 4, x + 1, y - 1), fill=MOSS[0])
        d.line((x + 1, y + 2, x + 3, y), fill=MOSS[2])
        d.line((x - 1, y, x + 2, y), fill=petals)
        d.line((x, y - 1, x, y + 1), fill=petals)
        d.point((x, y), fill="#fff1ad")
    return image


def furniture(kind, palette=WOOD, seed=0):
    image, d = canvas((32, 32))
    shade, mid, light, shine = palette
    d.ellipse((3, 23, 30, 29), fill=(32, 37, 45, 70))
    if kind == "plant":
        tree = tuft_tree(MOSS, seed, "orchard").resize((22, 21), Image.Resampling.NEAREST)
        d.polygon([(9, 21), (23, 21), (21, 29), (11, 29)], fill=TERRA[1], outline=TERRA[0])
        d.rectangle((9, 20, 23, 22), fill=TERRA[2], outline=TERRA[0])
        image.alpha_composite(tree.crop((0, 0, 22, 16)), (5, 5))
    elif kind == "seat":
        d.rectangle((5, 13, 26, 26), fill=shade, outline=INK)
        d.rectangle((6, 12, 25, 18), fill=light, outline=shade)
        d.rectangle((4, 19, 27, 23), fill=mid, outline=shade)
        d.line((5, 19, 26, 19), fill=shine)
        d.line((8, 25, 8, 27), fill=INK)
        d.line((23, 25, 23, 27), fill=INK)
    elif kind == "bed":
        d.rounded_rectangle((5, 4, 26, 29), radius=3, fill=shade, outline=INK)
        d.rectangle((7, 6, 24, 14), fill=light)
        d.rounded_rectangle((8, 8, 23, 13), radius=2, fill=WALL[3])
        d.rectangle((7, 14, 24, 25), fill=GLASS[1])
        d.rectangle((8, 14, 23, 22), fill=GLASS[2])
        d.line((8, 15, 23, 15), fill=GLASS[3])
    else:
        d.rectangle((4, 9, 27, 28), fill=shade, outline=INK)
        d.rectangle((5, 10, 26, 26), fill=mid)
        d.rectangle((5, 8, 26, 13), fill=light, outline=shade)
        d.line((6, 9, 25, 9), fill=shine)
        d.line((6, 26, 25, 26), fill=shade)
        if kind == "books":
            for y in (15, 21):
                for i, x in enumerate(range(7, 24, 3)):
                    d.rectangle((x, y, x + 1, y + 3), fill=(TERRA[2], GLASS[2], SAND[2])[i % 3])
                d.line((5, y + 4, 26, y + 4), fill=shade)
        elif kind == "machine":
            d.rectangle((8, 13, 23, 23), fill=INK)
            d.rectangle((9, 14, 22, 21), fill=GLASS[1])
            d.line((10, 19, 14, 19, 17, 16, 19, 19, 21, 17), fill=GLASS[3])
            d.point((24, 25), fill="#efb471")
        else:
            d.rectangle((7, 15, 24, 23), outline=shade)
            d.line((14, 19, 17, 19), fill=shine)
    return image


def roof_part(palette, side=0, eave=False):
    shade, mid, light, shine = palette
    image, d = canvas(color=light)
    for y in (0, 4, 8, 12):
        d.line((0, y, 15, y), fill=mid)
        for x in range((y % 8) // 2, 16, 4):
            d.line((x, y + 1, x, y + 3), fill=mid)
            d.point((x + 1, y + 1), fill=shine)
    if eave:
        d.rectangle((0, 8, 15, 15), fill=shade)
        d.line((0, 8, 15, 8), fill=shine)
        d.line((0, 10, 15, 10), fill=mid)
        d.line((0, 14, 15, 14), fill=INK)
    else:
        d.rectangle((0, 0, 15, 1), fill=shade)
        d.line((0, 2, 15, 2), fill=shine)
    if side:
        x = 0 if side < 0 else 15
        d.line((x, 0, x, 15), fill=shade)
        d.line((x - side, 2, x - side, 7 if eave else 15), fill=shine if side < 0 else mid)
    return image


def facade(palette, side=0, fixture=None):
    shade, mid, light, shine = palette
    image, d = canvas(color=light)
    d.rectangle((0, 0, 15, 2), fill=mid)
    d.line((0, 3, 15, 3), fill=shine)
    for y in (7, 12):
        d.line((0, y, 15, y), fill=mid)
        for x in range((y % 2) * 4, 16, 8):
            d.line((x, y - 3, x, y), fill=mid)
    d.rectangle((0, 14, 15, 15), fill=shade)
    if side:
        edge = 0 if side < 0 else 15
        d.line((edge, 0, edge, 15), fill=shade)
    if fixture == "window":
        d.rectangle((3, 4, 12, 12), fill=shade, outline=INK)
        d.rectangle((4, 5, 11, 10), fill=GLASS[1])
        d.line((4, 7, 11, 7), fill=GLASS[2])
        d.line((7, 5, 7, 10), fill=GLASS[3])
        d.line((2, 12, 13, 12), fill=shine)
    if fixture == "door":
        d.rounded_rectangle((3, 2, 12, 16), radius=3, fill=shade, outline=INK)
        d.rectangle((5, 6, 10, 14), fill=GLASS[0])
        d.line((6, 6, 6, 13), fill=GLASS[1])
        d.point((9, 11), fill=SAND[3])
    return image


def put_tile(image, tile, idx, columns):
    image.paste(tile, ((idx % columns) * 16, (idx // columns) * 16))


def prop_value(obj, name):
    return next((p["value"] for p in obj.get("properties", ()) if p["name"] == name), None)


def world_atlas(meta, indoor):
    name = meta["name"]
    theme = theme_for(name, indoor)
    image, _ = canvas((meta["imagewidth"], meta["imageheight"]))
    by_id = {entry["id"]: entry for entry in meta.get("tiles", ())}
    for idx in range(8):
        put_tile(image, terrain(theme.ground, theme.land, (name, idx)), idx, 8)
        put_tile(image, terrain(theme.path, theme.paving, (name, idx)), idx + 8, 8)
    for idx in range(6):
        put_tile(image, roof_part(theme.roof, (idx % 3) - 1, idx >= 3), 16 + idx, 8)
    for idx in range(5):
        put_tile(image, facade(theme.wall, idx - 1 if idx < 3 else 0, ("window", "door")[idx - 3] if idx >= 3 else None), 24 + idx, 8)
    for idx in (22, 23, 29, 30, 31):
        put_tile(image, terrain(theme.path if idx in (22, 23) else theme.ground, theme.paving if idx in (22, 23) else theme.land, (name, idx)), idx, 8)
    for row in range(4, image.height // 16, 2):
        for col in range(0, 8, 2):
            idx = row * 8 + col
            tile = by_id.get(idx, {})
            seed = (name, idx)
            variant = idx // 2 + row
            if row * 16 + 32 > image.height:
                part = furniture("cabinet", WOOD, seed).crop((0, 10, 32, 26))
            elif prop_value(tile, "comportamento") == "erba-alta":
                palette = theme.ground
                part, _ = canvas((32, 32), palette[2])
                for n in range(4):
                    put_tile(part, terrain(palette, theme.land, (seed, n)), n, 2)
                part.alpha_composite(grass(palette, seed))
            elif prop_value(tile, "collisione"):
                if indoor:
                    kinds = ("plant", "books", "bed", "cabinet", "seat", "machine") if theme == ROOM else ("machine", "plant", "cabinet", "seat", "machine", "books")
                    part = furniture(kinds[(variant + row // 2) % len(kinds)], WOOD if theme == ROOM else STONE, seed)
                elif theme in (ASH, CAVE, DUNE, REEF) or variant % 4 == 2:
                    part = boulder(theme.ground if theme in (ASH, CAVE) else STONE, seed)
                else:
                    part = tuft_tree(theme.plants, seed, "pine" if theme == SNOW or name == "borgo-dei-cedri" else "orchard" if variant % 3 == 0 else "oak")
            else:
                part = canvas((32, 32))[0]
                for n in range(4):
                    mat = theme.path if indoor else theme.ground
                    kind = theme.paving if indoor else theme.land
                    put_tile(part, terrain(mat, kind, (seed, n)), n, 2)
                if not indoor:
                    part.alpha_composite(flowers(seed, 32, "#efbf66" if variant % 2 else "#f2948c"))
            image.paste(part, (col * 16, row * 16))
    return image

def cottage(palette, width, door, seed):
    image, d = canvas((width, 64))
    shade, mid, light, shine = palette
    right = width - 3
    d.ellipse((2, 54, width - 1, 63), fill=(37, 61, 58, 60))
    d.polygon([(7, 29), (right - 6, 26), (right - 2, 34), (right - 2, 58), (7, 58)], fill=WALL[2], outline=INK)
    d.rectangle((right - 14, 33, right - 3, 57), fill=WALL[1])
    d.rectangle((8, 36, right - 3, 40), fill=WALL[1])
    d.rectangle((8, 55, right - 3, 57), fill=WALL[0])
    d.line((8, 54, right - 3, 54), fill=WALL[3])
    for x in (11, door + 15):
        if x + 8 >= right - 5:
            continue
        d.rectangle((x, 43, x + 8, 51), fill=GLASS[0], outline=WALL[0])
        d.line((x + 1, 45, x + 7, 45), fill=GLASS[2])
        d.line((x + 4, 44, x + 4, 50), fill=GLASS[3])
        d.line((x - 1, 51, x + 9, 51), fill=WALL[3])
    d.rounded_rectangle((door - 5, 43, door + 5, 58), radius=3, fill=WOOD[0], outline=INK)
    d.rectangle((door - 3, 47, door + 3, 57), fill=GLASS[0])
    d.line((door - 2, 47, door - 2, 56), fill=GLASS[1])
    d.point((door + 2, 53), fill=SAND[3])
    d.line((door - 7, 59, door + 7, 59), fill=STONE[3])
    points = [(1, 34), (18, 8), (width - 22, 6), (right, 32), (right, 37), (5, 38)]
    d.polygon(points, fill=shade, outline=INK)
    mask = Image.new("L", image.size)
    ImageDraw.Draw(mask).polygon([(4, 32), (20, 10), (width - 23, 8), (right - 3, 31)], fill=255)
    shingles, sd = canvas(image.size, light)
    for y in range(8, 33, 4):
        sd.line((0, y + 3, width - 1, y + 3), fill=mid)
        for x in range((y % 8) // 2, width, 6):
            sd.line((x, y + 1, x, y + 2), fill=mid)
            sd.line((x + 1, y, x + 3, y), fill=shine)
    image.paste(shingles, (0, 0), mask)
    d.polygon([(width - 22, 9), (right, 32), (right, 36), (right - 7, 35), (width - 27, 15)], fill=mid)
    d.line((5, 34, right - 1, 33), fill=shine)
    d.line((5, 37, right - 1, 36), fill=INK)
    x = width - 23
    d.rectangle((x, 2, x + 8, 15), fill=WALL[0], outline=INK)
    d.rectangle((x + 1, 4, x + 4, 13), fill=WALL[2])
    d.rectangle((x - 1, 1, x + 9, 4), fill=WALL[3], outline=WALL[0])
    d.line((x + 1, 8, x + 5, 8), fill=WALL[1])
    return image


def bridge():
    image, d = canvas((112, 32))
    d.rectangle((0, 4, 111, 28), fill=WOOD[0])
    d.rectangle((1, 5, 110, 23), fill=WOOD[2])
    for x in range(2, 112, 4):
        d.line((x, 5, x, 22), fill=WOOD[1])
        d.line((x + 1, 6, x + 1, 22), fill=WOOD[3])
        d.point((x + 2, 8 + x % 9), fill=WOOD[1])
    for y in (4, 22):
        d.rectangle((0, y, 111, y + 3), fill=WOOD[1], outline=WOOD[0])
        d.line((1, y + 1, 110, y + 1), fill=WOOD[3])
    for x in range(3, 112, 16):
        for y in (1, 20):
            d.rectangle((x, y, x + 3, y + 8), fill=WOOD[1], outline=WOOD[0])
            d.point((x + 1, y + 1), fill=WOOD[3])
        d.rectangle((x - 1, 29, x + 5, 30), fill=STONE[0])
    return image


def edged_terrain(flags, river=False, phase=0, raised=False):
    base = water(phase, 1) if river else terrain(SAND, "dirt", flags)
    output = terrain(MEADOW.ground, "grass", flags)
    mask = Image.new("L", base.size)
    d = ImageDraw.Draw(mask)
    left, top, right, bottom = (0 if "W" in flags else 3, 0 if "N" in flags else 3,
                                15 if "E" in flags else 12, 15 if "S" in flags else 12)
    d.rectangle((left, top, right, bottom), fill=255)
    for name, a, b, rect in (
        ("NW", "N", "W", (0, 0, 2, 2)), ("NE", "N", "E", (13, 0, 15, 2)),
        ("SW", "S", "W", (0, 13, 2, 15)), ("SE", "S", "E", (13, 13, 15, 15)),
    ):
        if a in flags and b in flags and name not in flags:
            d.rectangle(rect, fill=0)
    # Highlight only edges adjacent to land, including concave corners.
    for y in range(16):
        for x in range(16):
            if not mask.getpixel((x, y)):
                continue
            if any(not mask.getpixel((xx, yy)) for xx, yy in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)) if 0 <= xx < 16 and 0 <= yy < 16):
                base.putpixel((x, y), ImageColor.getcolor((WATER if river else SAND)[3 if (x + y + phase) % 4 else 2], "RGBA"))
    output.paste(base, (0, 0), mask)
    if raised:
        ImageDraw.Draw(output).line((0, 15, 15, 15), fill=MOSS[1])
    return output


def limelume_atlas(meta):
    image, _ = canvas((meta["imagewidth"], meta["imageheight"]))
    pieces = {"casa-terracotta": cottage(TERRA, 80, 39, 20), "casa-ardesia": cottage(SLATE, 64, 34, 30), "ponte": bridge()}
    pieces.update({f"albero-{i}": tuft_tree(MOSS if i != 2 else WOODS.ground, i, "orchard" if i == 3 else "oak") for i in range(1, 4)})
    named = {}
    for entry in meta["tiles"]:
        idx = entry["id"]
        name = prop_value(entry, "Elemento")
        tile, d = canvas()
        if name.startswith("prato"):
            tile = terrain(MOSS, "grass", name)
            if name.endswith("rialzato"):
                ImageDraw.Draw(tile).line((0, 15, 15, 15), fill=MOSS[1])
        elif name.startswith("erba-alta"):
            tile = terrain(MOSS, "grass", name)
            tile.alpha_composite(grass(MOSS, name, 16))
        elif name.startswith(("fiume", "sentiero")):
            tile = edged_terrain(name.split("-"), name.startswith("fiume"), int(name.endswith("riflesso")), name.endswith("rialzato"))
        elif name in ("fiori-corallo", "fiori-gialli"):
            tile = flowers(name, petals="#f69587" if name.endswith("corallo") else "#f9cc79")
        elif name == "roccia":
            tile = boulder(STONE, name).resize((16, 16), Image.Resampling.NEAREST)
        elif name.startswith("cespuglio"):
            tile = tuft_tree(MOSS, name, "orchard" if name.endswith("bacche") else "oak").crop((0, 0, 32, 24)).resize((16, 13), Image.Resampling.NEAREST)
            tile = ImageOps.expand(tile, border=(0, 3, 0, 0))
        elif name.startswith("staccionata"):
            d.rectangle((0, 6, 15, 8), fill=WOOD[0])
            d.rectangle((0, 10, 15, 12), fill=WOOD[0])
            d.line((0, 6, 15, 6), fill=WOOD[3])
            d.line((0, 10, 15, 10), fill=WOOD[2])
            for x in ([2] if name.endswith("start") else [13] if name.endswith("end") else [7]):
                d.rectangle((x - 1, 3, x + 1, 14), fill=WOOD[1], outline=WOOD[0])
                d.point((x, 3), fill=WOOD[3])
            if name.endswith("start"):
                d.rectangle((0, 0, 0, 15), fill=(0, 0, 0, 0))
            if name.endswith("end"):
                d.rectangle((15, 0, 15, 15), fill=(0, 0, 0, 0))
        elif name in ("cartello", "cassa"):
            d.rectangle((6, 7, 9, 14), fill=WOOD[0])
            d.rectangle((1, 3, 14, 12 if name == "cassa" else 9), fill=WOOD[2], outline=WOOD[0])
            d.line((3, 5, 12, 5), fill=WOOD[3])
            d.line((4, 7, 11, 7), fill=WOOD[1])
        elif name.startswith("terrapieno") or name == "scala-pietra":
            tile = terrain(STONE, "pavers", name)
            d = ImageDraw.Draw(tile)
            d.rectangle((0, 0, 15, 2), fill=MOSS[1] if name != "scala-pietra" else STONE[2])
            for y in (3, 7, 11) if name == "scala-pietra" else (3, 11):
                d.line((0, y, 15, y), fill=STONE[3])
                d.line((0, y + 1, 15, y + 1), fill=STONE[0])
        elif name == "collisione":
            d.rectangle((2, 2, 13, 13), outline="#d04a69")
            d.line((3, 3, 12, 12), fill="#d04a69")
        else:
            prefix, x, y = name.rsplit("-", 2)
            if prefix in pieces:
                x, y = (int(x) - 1) * 16, (int(y) - 1) * 16
                tile = pieces[prefix].crop((x, y, x + 16, y + 16))
            else:
                for key in sorted(named, key=len, reverse=True):
                    if name.startswith(key + "-") and name[len(key) + 1:] in named:
                        tile = named[key].copy()
                        tile.alpha_composite(named[name[len(key) + 1:]])
                        break
        named[name] = tile
        put_tile(image, tile, idx, meta["columns"])
    return image


def room_atlas(meta):
    image, _ = canvas((meta["imagewidth"], meta["imageheight"]))
    put = lambda idx, graphic: put_tile(image, graphic, idx, 8)
    for i in (0, 1):
        put(i, terrain(WOOD, "wood", i))
    put(2, terrain(WALL, "wall", 2))
    put(3, facade(WALL))
    put(4, facade(WALL, fixture="window"))
    put(5, facade(WALL, fixture="window"))
    rug, d = canvas((48, 48))
    d.rounded_rectangle((1, 1, 46, 46), radius=4, fill=TERRA[1], outline=TERRA[0])
    d.rounded_rectangle((3, 3, 44, 44), radius=3, outline=SAND[3])
    d.rectangle((6, 6, 41, 41), outline=TERRA[2])
    for x, y in ((12, 12), (35, 12), (23, 23), (12, 35), (35, 35)):
        d.polygon([(x, y - 3), (x + 3, y), (x, y + 3), (x - 3, y)], fill=SAND[2])
    for i in range(9):
        x, y = (i % 3) * 16, (i // 3) * 16
        put(i + 6, rug.crop((x, y, x + 16, y + 16)))
    put(15, rug.crop((0, 0, 16, 16)))
    table, d = canvas((32, 32))
    d.ellipse((1, 23, 31, 29), fill=(32, 37, 45, 70))
    for x in (4, 25):
        d.rectangle((x, 16, x + 3, 27), fill=WOOD[1], outline=WOOD[0])
    d.rounded_rectangle((1, 7, 30, 21), radius=3, fill=WOOD[2], outline=WOOD[0])
    d.line((4, 8, 27, 8), fill=WOOD[3])
    d.line((3, 19, 28, 19), fill=WOOD[1], width=2)
    d.ellipse((12, 10, 19, 15), fill=WALL[3], outline=WOOD[1])
    d.point((15, 12), fill=MOSS[2])
    for i in range(4):
        x, y = (i % 2) * 16, (i // 2) * 16
        put(16 + i, table.crop((x, y, x + 16, y + 16)))
    for i, name in ((20, "seat"), (32, "plant"), (33, "bed"), (31, "machine"), (28, "cabinet")):
        put(i, furniture(name).resize((16, 16), Image.Resampling.NEAREST))
    for k, kind in ((21, "plant"), (23, "bed"), (25, "books"), (27, "machine")):
        column = furniture(kind).resize((16, 32), Image.Resampling.NEAREST)
        put(k, column.crop((0, 0, 16, 16)))
        if k != 27:
            put(k + 1, column.crop((0, 16, 16, 32)))
    put(30, facade(WALL, fixture="window"))
    put(34, terrain(WOOD, "wood", 34))
    put(36, terrain(STONE, "wall", 36))
    return image

