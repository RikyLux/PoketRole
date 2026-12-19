"""Pixel art for people, creatures, props and combat effects."""
from math import cos, sin

from PIL import Image, ImageDraw, ImageOps

from terrain import GLASS, INK, MOSS, SAND, SLATE, STONE, TERRA, WALL, WATER, WOOD, canvas, rng


TYPE_RAMPS = {
    "Erba": MOSS, "Acqua": WATER, "Fuoco": TERRA, "Coleottero": MOSS,
    "Elettro": ("#654851", "#ab7950", "#e7b257", "#fff099"),
    "Ghiaccio": ("#3e5b7c", "#6398af", "#9fd4d8", "#eff8df"),
    "Psico": ("#584066", "#886383", "#c883a7", "#f7bfc6"),
    "Veleno": ("#473858", "#765283", "#a47ab0", "#e1b5d4"),
    "Spettro": ("#3e3a58", "#5a577c", "#9388b2", "#c3bbdc"),
    "Buio": ("#3c344e", "#534958", "#7d6174", "#c18d96"),
    "Roccia": STONE, "Terra": SAND, "Acciaio": SLATE, "Volante": GLASS,
    "Drago": ("#2c5060", "#547d80", "#80b1a0", "#dbdba8"),
    "Lotta": WOOD, "Normale": WALL,
}


def in_frame(art, size, max_width=None, bottom=0):
    w, h = size
    result, _ = canvas(size)
    art.thumbnail((min(max_width or w, w), max(1, h - bottom)), Image.Resampling.NEAREST)
    result.alpha_composite(art, ((w - art.width) // 2, h - art.height - bottom))
    return result


def sheet(size, frame, draw):
    result, _ = canvas(size)
    w, h = frame
    for row in range(size[1] // h):
        for col in range(size[0] // w):
            result.paste(draw(col, row, row * (size[0] // w) + col), (col * w, row * h))
    return result


def person_style(key):
    r = rng(key)
    coat = r.choice((TERRA, WATER, MOSS, SLATE, SAND, TYPE_RAMPS["Psico"]))
    skin = r.choice((("#80564c", "#bc8a68", "#e0b48d"), ("#684a47", "#a46e54", "#cf9c74"), ("#976553", "#d49772", "#f2cd9e")))
    hair = r.choice((WOOD, TERRA, ("#253348", "#454355", "#72617a", "#a08e9b"), WALL))
    hat = r.randrange(5)
    if key in ("riva", "protagonista"):
        return GLASS, skin, ("#563644", "#774855", "#a35f59", "#dc9270"), 1
    if key in ("stella", "compagna"):
        return TERRA, skin, SLATE, 3
    if "infermiera" in key:
        return TYPE_RAMPS["Psico"], skin, WOOD, 2
    return coat, skin, hair, hat


def walker(key, size, direction=0, step=0, run=False, blink=False):
    coat, skin, hair, hat = person_style(key)
    image, d = canvas((16, 24))
    step = (0, -1, 1)[step % 3]
    side = direction in (1, 2)
    back = direction == 3
    bob = int(run and step != 0)
    d.ellipse((2, 20, 13, 23), fill=(35, 44, 58, 65))
    for x, lift in ((4, int(step < 0)), (9, int(step > 0))):
        shift = step * (2 if side else 0) * (1 if x == 4 else -1)
        d.rounded_rectangle((x + shift, 17 - bob, x + shift + 3, 22 - lift), radius=1, fill=SLATE[1], outline=INK)
        d.line((x + shift, 22 - lift, x + shift + 2, 22 - lift), fill=INK)
        d.point((x + shift + 1, 21 - lift), fill=SAND[2])
    d.polygon([(5, 11 - bob), (10, 11 - bob), (12, 14 - bob), (12, 18 - bob), (3, 18 - bob), (3, 14 - bob)], fill=coat[1], outline=INK)
    d.rectangle((5, 13 - bob, 9, 15 - bob), fill=coat[2])
    d.line((5, 17 - bob, 10, 17 - bob), fill=coat[0])
    arm = 1 if side else 2
    d.line((arm + max(0, step), 15 - bob, arm + max(0, step), 17 - bob), fill=coat[0])
    d.point((arm + max(0, step), 18 - bob), fill=skin[1])
    if not side:
        d.line((13, 15 - bob, 13, 17 - bob), fill=coat[0])
        d.point((13, 18 - bob), fill=skin[0])
    if back:
        d.rounded_rectangle((5, 13 - bob, 10, 17 - bob), radius=1, fill=WOOD[2], outline=WOOD[0])
        d.line((6, 14 - bob, 9, 14 - bob), fill=WOOD[3])
    else:
        d.line((6, 12 - bob, 9, 12 - bob), fill=SAND[3])
        d.point((8, 15 - bob), fill=coat[3])
    d.rounded_rectangle((3, 2 - bob, 12, 12 - bob), radius=3, fill=hair[1], outline=INK)
    d.line((5, 3 - bob, 10, 3 - bob), fill=hair[2])
    if not back:
        d.rounded_rectangle((3 if side else 4, 6 - bob, 9 if side else 11, 12 - bob), radius=2, fill=skin[1])
        d.line((4, 7 - bob, 8, 7 - bob), fill=skin[2])
        d.point((5 if side else 6, 9 - bob), fill=INK)
        if not side:
            d.point((10, 9 - bob), fill=INK)
        if blink:
            d.line((5, 9 - bob, 6, 9 - bob), fill=skin[0])
            if not side:
                d.line((9, 9 - bob, 10, 9 - bob), fill=skin[0])
        d.point((4, 10 - bob), fill=skin[0])
    if hat in (1, 2):
        d.rounded_rectangle((3, 1 - bob, 12, 6 - bob), radius=2, fill=coat[2], outline=coat[0])
        d.line((5, 2 - bob, 9, 2 - bob), fill=coat[3])
        d.line((1 if side and not back else 3, 6 - bob, 11 if side else 13, 6 - bob), fill=coat[0])
        if not back:
            d.point((7, 4 - bob), fill=SAND[3])
    if hat == 3:
        d.line((10, 4 - bob, 12, 6 - bob), fill=SAND[2])
        d.ellipse((11, 6 - bob, 14, 13 - bob), fill=hair[1], outline=hair[0])
    if direction == 2:
        image = ImageOps.mirror(image)
    return in_frame(image, size)


def portrait(key, size, direction=0, step=0):
    base = walker(key, (16, 24), direction, step)
    w, h = size
    factor = max(1, min(w // 16, h // 22))
    if factor > 1:
        base = base.resize((16 * factor, 24 * factor), Image.Resampling.NEAREST)
    return in_frame(base, size)


def activity(key, size, name, pose):
    if "corr" in name:
        return walker(key, size, (0, 1, 3)[pose // 3 % 3], pose % 3, run=True)
    if size[0] < 24 or size[1] > 44:
        return portrait(key, size, 3 if "retro" in name else 0, pose % 3)
    image = portrait(key, size, 2 if "pesca" in name or "annaffia" in name else 0)
    d = ImageDraw.Draw(image)
    x, y = size[0] // 2, size[1] - 8
    phase = (0, 1, 2, 1)[pose % 4]
    if "pesca" in name:
        tip = (min(size[0] - 2, x + 12), y - 10 + phase)
        d.line((x + 4, y - 1, *tip), fill=WOOD[0], width=2)
        d.line((tip[0], tip[1], tip[0], y + 3 + phase), fill=GLASS[3])
        d.point((tip[0], y + 4 + phase), fill=TERRA[2])
    elif "annaffia" in name:
        d.rectangle((x + 4, y - 3, x + 8, y + 1), fill=GLASS[2], outline=GLASS[0])
        d.line((x + 8, y - 2, x + 11, y - 4 + phase), fill=GLASS[0])
        for i in range(3):
            d.point((x + 10 + i, y + (i + phase) % 4), fill=WATER[3])
    elif "naviga" in name or "immerge" in name:
        d.arc((2 + phase, y + 2, size[0] - 3, y + 7), 25, 155, fill=WATER[2])
        d.arc((6, y + 3, size[0] - 7 + phase, y + 6), 30, 145, fill=WATER[3])
    elif "interagisce" in name:
        d.rectangle((x + 3, y - 5, x + 9, y + 1), fill=STONE[1], outline=INK)
        d.point((x + 5, y - 3), fill=GLASS[3] if phase == 1 else GLASS[1])
    return image


def plate(d, points, palette):
    shade, mid, light, shine = palette
    d.polygon(points, fill=mid, outline=shade)
    d.line(points[:3], fill=light, width=2)
    d.point(points[1], fill=shine)


def creature(key, primary, secondary, size, back=False, pose=0):
    palette = TYPE_RAMPS.get(primary, MOSS)
    accent = TYPE_RAMPS.get(secondary, SAND)
    if key == "lanternide":
        palette, accent = WOOD, TYPE_RAMPS["Elettro"]
    if key == "lumanide":
        palette, accent = TYPE_RAMPS["Psico"], TERRA
    shade, mid, light, shine = palette
    r = rng(key)
    family = ("quad", "wing", "fish", "shell", "wisp", "bird", "hopper")[r.randrange(7)]
    if primary == "Acqua":
        family = r.choice(("fish", "shell", "quad"))
    if primary == "Volante" or secondary == "Volante":
        family = r.choice(("bird", "wing"))
    if primary == "Spettro":
        family = "wisp"
    if key in ("muscorno", "selvorno"):
        family = "quad"
    if key in ("lanternide", "lumanide"):
        family = "wing"
    if key == "sassorno":
        family = "shell"
    if key == "brinide":
        family = "bird"
    height = r.randrange(0, 7)
    body = r.randrange(10, 15)
    eye = r.choice(("#ffe2a1", "#def4dc", "#fcb38a", "#c0e8ed"))
    size_gain = 4 if key in ("selvorno", "lumanide") else 0
    y = 44 - height - size_gain
    dy = (0, -1, -2, -1)[pose % 4]
    image, d = canvas((64, 64))
    if family in ("wing", "bird"):
        for flip in (False, True):
            wing = [(30, y), (13, y - 11 + dy * 3), (4, y - 18 + dy * 4), (5, y - 5), (11, y + 5), (23, y + 6)]
            if flip:
                wing = [(64 - x, yy) for x, yy in wing]
            plate(d, wing, accent)
            d.line((wing[1][0], wing[1][1] + 4, wing[4][0], wing[4][1] - 3), fill=accent[2], width=2)
            d.point((wing[4][0], wing[4][1] - 5), fill=accent[3])
            if key in ("lanternide", "lumanide"):
                wx, wy = wing[3][0], wing[3][1]
                wx += -5 if flip else 5
                d.ellipse((wx - 2, wy - 4, wx + 3, wy + 2), fill=accent[1], outline=accent[0])
                d.ellipse((wx - 1, wy - 3, wx + 2, wy), fill=accent[3])
    elif family == "fish":
        plate(d, [(42, y), (51, y - 6 - dy), (59, y - 14 - dy), (57, y + 1), (60, y + 10), (51, y + 7), (42, y + 4)], accent)
    elif family in ("quad", "hopper", "shell"):
        plate(d, [(39, y + 3), (47, y - 4), (54, y - 14 + dy), (57, y - 11 + dy), (53, y + 1), (45, y + 8)], accent)
        for x, lift in ((20, 0), (28, 4), (39, 3), (47, 1)):
            d.rounded_rectangle((x - 3, y + 3, x + 3, 58 - lift), radius=3, fill=shade, outline=INK)
            d.line((x - 1, 55 - lift, x + 2, 56 - lift), fill=light)
    if family == "wisp":
        plate(d, [(13, y + 2), (16, y - 12), (25, y - 16), (39, y - 17), (50, y - 6), (50, y + 3),
                  (55, y + 10), (47, y + 9), (42, y + 15), (33, y + 11), (20, y + 14)], palette)
    else:
        d.ellipse((32 - body - 5, y - 12 + dy, 34 + body, y + 12), fill=shade, outline=INK)
        d.ellipse((31 - body - 3, y - 12 + dy, 32 + body, y + 7), fill=mid)
        d.ellipse((31 - body, y - 11 + dy, 31 + body - 5, y + 1), fill=light)
        d.arc((31 - body + 1, y - 10 + dy, 31 + body - 7, y + 2), 190, 286, fill=shine, width=2)
    if family in ("shell", "quad", "hopper"):
        for i in range(2 + size_gain // 2):
            x = 33 + i * 4
            top = y - r.randrange(13, 20) + dy
            plate(d, [(x - 4, y - 7), (x, top), (x + 3, top + 2), (x + 5, y - 8), (x + 1, y - 4)], accent)
        if key == "muscorno":
            for x, yy in ((27, y - 7), (34, y - 3), (43, y - 6)):
                d.ellipse((x - 3, yy - 3, x + 3, yy + 2), fill=MOSS[1])
                d.arc((x - 2, yy - 2, x + 2, yy + 1), 160, 320, fill=MOSS[3])
    x = 31 if family in ("wing", "wisp", "bird") else 20
    if back and family not in ("wing", "wisp", "bird"):
        x = 35
    top = y - (18 if family in ("wing", "bird", "hopper") else 12) + dy
    if family in ("wing", "quad", "hopper", "bird"):
        for xx in (x - 6, x + 6):
            plate(d, [(xx - 3, top + 7), (xx - 4, top - r.randrange(4, 10)), (xx, top - 4), (xx + 3, top + 6)], accent)
    d.ellipse((x - 9, top + 1, x + 9, top + 16), fill=shade, outline=INK)
    d.ellipse((x - 8, top + 2, x + 7, top + 13), fill=light)
    d.line((x - 5, top + 3, x + 1, top + 3), fill=shine, width=2)
    if back:
        d.arc((x - 6, top + 4, x + 7, top + 15), 10, 155, fill=mid, width=2)
    else:
        for xx in (x - 5, x + 4):
            d.rectangle((xx, top + 7, xx + 2, top + (8 if pose == 3 else 10)), fill=INK)
            if pose != 3:
                d.point((xx, top + 7), fill=eye)
        d.line((x - 2, top + 12, x + 1, top + 12), fill=shade)
    if family in ("bird", "fish") and not back:
        plate(d, [(x - 5, top + 11), (x - 10, top + 11), (x - 12, top + 13), (x - 6, top + 15)], accent)
    if family in ("wing", "bird", "fish", "wisp"):
        d.line((x + 9, y + 4, x + 15, y + 2), fill=shine)
        d.point((x + 13, y + 6), fill=mid)
    # A common ground line prevents the frame bounds from moving between poses.
    return in_frame(image.crop((1, 3, 63, 60)), size, bottom=max(1, size[1] // 16))


def icon(key, size):
    r = rng(key)
    palette = r.choice((TERRA, GLASS, SAND, MOSS, SLATE))
    image, d = canvas((24, 24))
    p = lambda points: plate(d, points, palette)
    if "capsul" in key or "lumisfer" in key:
        d.ellipse((4, 5, 19, 20), fill=GLASS[0], outline=INK)
        d.pieslice((4, 5, 19, 20), 180, 360, fill=GLASS[2], outline=INK)
        d.arc((7, 7, 16, 14), 200, 300, fill=GLASS[3], width=2)
        d.line((5, 13, 18, 13), fill=SAND[2], width=2)
        d.rectangle((10, 11, 13, 15), fill=SAND[3], outline=WOOD[0])
    elif any(word in key for word in ("frutt", "bacc", "lime", "seme", "semi", "corallo")):
        d.ellipse((5, 9, 19, 20), fill=palette[1], outline=palette[0])
        d.arc((6, 10, 16, 18), 180, 300, fill=palette[3], width=2)
        d.polygon([(12, 10), (12, 5), (18, 3), (17, 7)], fill=MOSS[2], outline=MOSS[0])
    elif any(word in key for word in ("tonic", "pozion", "cura", "essenza", "rimedio")):
        p([(7, 9), (10, 6), (14, 6), (17, 9), (18, 19), (16, 21), (8, 21), (6, 19)])
        d.rectangle((9, 3, 14, 6), fill=WOOD[2], outline=WOOD[0])
        d.rectangle((8, 12, 16, 16), fill=WALL[3])
        d.line((10, 14, 14, 14), fill=palette[0])
    else:
        p([(4, 11), (10, 5), (16, 5), (21, 11), (16, 18), (10, 20), (5, 16)])
        d.polygon([(7, 11), (11, 7), (17, 9), (17, 13), (12, 16)], fill=palette[2], outline=palette[0])
        d.line((9, 10, 13, 9, 15, 11), fill=palette[3])
    return in_frame(image, size)


def effect(size, kind, i, count, seed):
    palette = TYPE_RAMPS.get(kind, SAND)
    shade, mid, light, shine = palette
    image, d = canvas(size)
    w, h = size
    x, y = (w - 1) / 2, (h - 1) / 2
    t = i / max(1, count - 1)
    r = rng(seed)
    radius = min(w, h) * (.13 + t * .34)
    if kind == "Elettro":
        pts = [(x - radius, y - radius), (x - radius * .2, y - radius * .3),
               (x - radius * .49, y + radius * .02), (x + radius * .45, y - radius * .13),
               (x + radius - 1, y + radius)]
        d.line(pts, fill=shade, width=max(2, w // 13))
        d.line(pts, fill=shine, width=max(1, w // 26))
    elif kind in ("Acqua", "Psico", "Spettro", "Ghiaccio"):
        for j in range(2):
            rx = radius + j * 2
            ry = radius * (.5 if kind == "Acqua" else .85) + j
            d.arc((x - rx, y - ry, x + rx, y + ry), 40 * i + j * 170, 40 * i + 210 + j * 170, fill=(light, mid)[j], width=1 + w // 31)
    for n in range(5 + (i % 3)):
        angle = n * 2.4 + t * .7 + r.random()
        a = round(x + radius * cos(angle))
        b = round(y + radius * sin(angle))
        z = max(1, round(min(w, h) / (11 if t < .65 else 23)))
        if kind in ("Fuoco", "Erba", "Coleottero"):
            d.polygon([(a - z, b + z), (a - z, b), (a + z, b - 2 * z), (a + z, b), (a, b + z)], fill=mid, outline=shade)
            d.line((a - z, b + z, a + z, b - z), fill=light)
        else:
            d.polygon([(a - z, b), (a, b - z), (a + z, b), (a, b + z)], fill=light)
        d.point((a, b), fill=shine)
    return image


def transition(size, seed):
    image, d = canvas(size)
    w, h = size
    r = rng(seed)
    for index in range(4):
        x, y = r.randrange(w), r.randrange(h)
        size = max(2, min(w, h) // 3)
        d.polygon([(x - size, y), (x, y - size), (x + size, y), (x, y + size)], fill=(GLASS[0], GLASS[1], GLASS[2], SAND[2])[index])
    return image
