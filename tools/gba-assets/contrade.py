"""Genera le 84 mappe originali delle Contrade di Vetra nel mondo Test.

Le misure, i temi e i banchi sono in contrade.json; la disposizione di ogni località è
nella sua pianta di classi (piante-contrade/<id>.json, vedi docs/PIANTE-EM.md), compilata
in metatile Emerald da pianta.py. Usa --write per salvare questo progetto Tiled.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import unicodedata
from collections import defaultdict, deque
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from classi import passable  # noqa: E402
from pianta import Atlas as EmAtlas, compile_plan, to_tmj  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TEST = ROOT / "assets/test"
BANKS = TEST / "pacchetti/emerald/tileset/pokeemerald"
OUT = BANKS / "contrade"
TILED = TEST / "tiled/emerald/contrade"
SPECS = Path(__file__).with_suffix(".json")
PLANS = Path(__file__).with_name("piante-contrade")
TILE = 16
DIRS = [(0, -1), (1, 0), (0, 1), (-1, 0)]
FACING = ("giu", "sinistra", "su", "destra")
SOIL = ((280, 281, 282), (288, 289, 290), (296, 297, 298))
SHORE = ((200, 201, 202), (208, 209, 210), (216, 217, 218))
GRASS_COLORS = {(115, 197, 164), (164, 213, 197), (65, 180, 131)}
WATER_COLOR = (115, 189, 246)
SECONDARY = {
    # Metatile EM per suolo, parete e dettaglio locale.
    "battle_frontier": (596, 556, 645), "battle_frontier_outside_west": (518, 632, 650),
    "bike_shop": (594, 605, 527), "cave": (513, 594, 526), "dewford": (513, 562, 554),
    "ever_grande": (556, 541, 544), "facility": (514, 552, 517), "fallarbor": (723, 592, 534),
    "fortree": (570, 519, 638), "inside_ship": (514, 533, 523), "lavaridge": (518, 616, 539),
    "lilycove": (648, 672, 629), "mauville": (516, 590, 520), "meteor_falls": (513, 569, 526),
    "mirage_tower": (513, 561, 528), "mossdeep": (519, 514, 786), "pacifidlog": (532, 530, 568),
    "petalburg": (513, 524, 514), "rustboro": (517, 518, 790), "rusturf_tunnel": (519, 562, 514),
    "slateport": (656, 652, 648), "sootopolis": (556, 585, 657),
}
CAVE = {"grotta", "carsico", "lava", "torre"}
INDOOR = {"interno", "nave", "impianto", "torre"}
CITY = {"borgo", "citta", "porto", "sospeso", "galleggiante", "cratere"}
OCEAN = {"mare", "correnti", "galleggiante", "isola"}
DISTRICTS = {
    "valle": ("Valle dei Germogli", "borgo-del-ginepro", 3),
    "alture": ("Alture di Vetra", "citta-dei-contrafforti", 9),
    "costa": ("Costa della Salicornia", "porto-del-sale", 8),
    "selva": ("Selva delle Carrucole", "borgo-delle-carrucole", 12),
    "fuoco": ("Altopiano delle Fumarole", "borgo-delle-fumarole", 14),
    "dune": ("Terre dell'Ocra", "dune-dell-ocra", 16),
    "rada": ("Rada dei Tritoni", "citta-degli-astrolabi", 18),
    "isole": ("Isole della Foschia", "borgo-dei-galleggianti", 21),
}
POOLS = {
    "campagna": "zigzagoon poochyena wurmple taillow shroomish surskit ralts",
    "bosco": "shroomish wurmple seedot nincada slakoth taillow oddish",
    "riserva": "girafarig natu doduo pikachu phanpy gulpin skitty",
    "grotta": "zubat whismur geodude makuhita aron sableye mawile",
    "carsico": "zubat barboach lotad meditite spheal nosepass",
    "montagna": "machop spoink geodude numel skarmory swablu",
    "deserto": "trapinch sandshrew cacnea baltoy aron vibrava",
    "cenere": "skarmory spinda numel slugma sandshrew",
    "lava": "slugma numel torkoal geodude camerupt",
    "vulcano": "slugma spoink torkoal numel skarmory",
    "spiaggia": "wingull pelipper zigzagoon skitty gulpin",
    "fiume": "lotad surskit marill poochyena roselia shroomish",
    "isola": "wingull marill electrike natu tropius swablu",
    "mare": "tentacool wingull wailmer pelipper staryu chinchou",
    "correnti": "carvanha remoraid tentacool wailmer clamperl sharpedo",
    "lago": "lotad goldeen surskit marill magikarp barboach",
    "impianto": "magnemite voltorb electrike koffing plusle minun",
    "torre": "duskull shuppet baltoy sableye ralts",
    "nave": "shuppet wingull tentacool duskull spheal",
}
FISH = "magikarp goldeen barboach corphish wailmer carvanha chinchou"
ITEMS = {
    "costa": "emerald-shoal-shell emerald-net-ball emerald-pearl emerald-fresh-water",
    "valle": "emerald-oran-berry emerald-pecha-berry pozione lumisfera",
    "alture": "emerald-ether emerald-hard-stone emerald-escape-rope superpozione",
    "fuoco": "emerald-lava-cookie emerald-charcoal emerald-rawst-berry emerald-fire-stone",
    "dune": "emerald-soft-sand emerald-stardust emerald-lemonade emerald-repeat-ball",
    "selva": "emerald-miracle-seed emerald-tiny-mushroom emerald-sitrus-berry granlumisfera",
    "rada": "emerald-deep-sea-scale emerald-big-pearl emerald-dive-ball emerald-water-stone",
    "isole": "emerald-sea-incense emerald-shell-bell emerald-heart-scale emerald-timer-ball",
}
TITLES = {
    "valle": "Ricercatore dei germogli", "alture": "Guida delle alture", "costa": "Custode del porto",
    "selva": "Guardaboschi", "fuoco": "Geologa delle sorgenti", "dune": "Guida delle dune",
    "rada": "Ricercatrice di marea", "isole": "Cartografo delle isole",
}
WALKERS = {
    "valle": ("boy-2", "picnicker", "bug-catcher"), "alture": ("hiker", "expert-m", "black-belt"),
    "costa": ("sailor", "fisherman", "girl-3"), "selva": ("camper", "lass", "ninja-boy"),
    "fuoco": ("scientist-2", "hiker", "man-3"), "dune": ("maniac", "psychic-m", "hex-maniac"),
    "rada": ("scientist-1", "fisherman", "sailor"), "isole": ("sailor", "beauty", "gentleman"),
}
FIELD_ITEMS = {
    "tavola-di-marea": ("Tavola di marea", "Permette di navigare nelle zone contrassegnate.", "emerald-ogg-ss-ticket"),
    "canna-di-vetra": ("Canna di Vetra", "Premi E davanti all'acqua per pescare nelle zone adatte.", "emerald-ogg-good-rod"),
    "maschera-di-fondale": ("Maschera da fondale", "Permette di passare dai varchi sommersi.", "emerald-ogg-go-goggles"),
}
SPECIAL = {
    "camera-dei-sigilli": ("claydol", 27), "grotta-dei-frammenti": ("mawile", 20),
    "antro-del-substrato": ("camerupt", 25), "antro-della-risacca": ("huntail", 26),
    "scoglio-delle-sentinelle": ("skarmory", 25), "isola-del-vento-tondo": ("tropius", 24),
    "isola-dei-lentischi": ("absol", 26), "isola-della-calma": ("altaria", 24),
}
PORTAL = "borgo-del-ginepro"
GATE = "sentiero-dei-lumi"


def slug(text):
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def props(values):
    return [{"name": k, "type": "bool" if isinstance(v, bool) else "int" if isinstance(v, int) else "string", "value": v}
            for k, v in values.items() if v is not None]


def adjacent(cell):
    x, y = cell
    return ((x-1, y), (x+1, y), (x, y-1), (x, y+1))


def distance(a, b):
    return abs(a[0]-b[0])+abs(a[1]-b[1])


def pixels(image):
    flattened = getattr(image, "get_flattened_data", None)
    return flattened() if flattened else image.getdata()


class PlanZone:
    """Una località costruita dalla sua pianta (piante-contrade/<id>.json), compilata con pianta.py."""

    def __init__(self, spec, index, plan):
        self.spec = spec
        self.plan = plan
        self.id = slug(spec["nome"])
        self.kind = spec["ambiente"]
        self.group = spec["distretto"]
        self.rng = random.Random(1709+index*1229)
        self.compiled = compile_plan(plan, seed=index)
        self.width, self.height = self.compiled.size
        assert (self.width, self.height) == (spec["larghezza"], spec["altezza"]), (self.id, "misure diverse da contrade.json")
        chars = self.compiled.chars
        self.cells = {(x, y) for y in range(self.height) for x in range(self.width)}
        at = lambda members: {(x, y) for (x, y) in self.cells if chars[y][x] in members}
        self.water = at("~")
        self.lava = at("L")
        self.bridges = set()
        self.roads = at(":p=")
        self.field = at(",c")
        self.blocked = {(x, y) for (x, y) in self.cells if not passable(chars[y][x]) and chars[y][x] != "~"}
        self.detail = {}
        self.reserved = {tuple(d["fuori"]) for d in self.compiled.doors} | {(d["x"], d["y"]) for d in self.compiled.doors}
        self.events = []
        self.gates = {}
        self.entries = {}
        walk = self.cells-self.blocked-self.water-self.lava
        middle = (self.width//2, self.height//2)
        self.center = min(walk, key=lambda p: (distance(p, middle), p)) if walk else middle
        self.level = DISTRICTS[self.group][2]+index % 5

    def inside(self, c):
        return 1 <= c[0] < self.width-1 and 1 <= c[1] < self.height-1

    def point(self, x, y):
        return max(2, min(self.width-3, round(x*(self.width-1)))), max(2, min(self.height-3, round(y*(self.height-1))))

    def event(self, name, kind, c, **attributes):
        assert c in self.cells, (self.id, name, c)
        entry = dict(id=len(self.events)+1, name=name, type=kind, x=c[0]*TILE, y=c[1]*TILE,
                     width=TILE, height=TILE, rotation=0, visible=True, properties=props(attributes))
        self.events.append(entry)
        self.reserved.add(c)
        return entry

    def place_gates(self, links):
        """Varchi dalla pianta: ogni uscita indica la mappa vicina e la cella di bordo."""
        exits = {u["verso"]: u for u in self.plan.get("uscite", []) if "verso" in u}
        missing = [o for o in links if o not in exits]
        assert not missing, (self.id, "uscite mancanti nella pianta", missing)
        for other in links:
            u = exits[other]
            gate = (u["x"], u["y"])
            x, y = gate
            if y == 0:
                step, facing = (0, 1), "giu"
            elif y == self.height-1:
                step, facing = (0, -1), "su"
            elif x == 0:
                step, facing = (1, 0), "destra"
            elif x == self.width-1:
                step, facing = (-1, 0), "sinistra"
            else:
                step, facing = (0, 1), "giu"
            entry = (x+step[0], y+step[1])
            self.gates[other] = gate
            self.entries[other] = (entry, facing)
            self.reserved |= {gate, entry}
            self.blocked -= {gate, entry}

    def sign(self, p):
        self.detail[p] = ("cartello", 27)

    def reachable(self, start, boat, occupied=()):
        safe = self.cells-self.blocked-self.lava-set(occupied)
        if not boat:
            safe -= self.water-self.bridges
        seen = {start}
        todo = deque([start])
        while todo:
            for p in adjacent(todo.popleft()):
                if p in safe and p not in seen:
                    todo.append(p)
                    seen.add(p)
        return seen

    def feature_cell(self, near, goal, scenic=False):
        candidates = sorted(p for p in near if self.inside(p) and p not in self.detail
                            and p not in self.water | self.lava | self.reserved | self.blocked
                            and (scenic or p not in self.roads))
        if candidates:
            return min(candidates, key=lambda p: distance(p, goal)+self.rng.random()*5)

    def encode(self, atlas, encounters, weather, navigable):
        inside = self.kind in CAVE | INDOOR
        props_ = {
            "nome": self.spec["nome"], "contrada": DISTRICTS[self.group][0], "ambiente": self.kind,
            "musica": "casa" if self.kind in INDOOR else "borgo" if self.kind in CITY else "percorso",
            "sfondo_lotta": "interno" if inside else "acqua" if self.kind in OCEAN else "erba",
            "meteo": weather, "navigabile": navigable,
            "incontri": json.dumps(encounters, ensure_ascii=False, separators=(",", ":")) if encounters else None,
        }
        detail = {p: atlas.overlay(mid) for p, (_, mid) in self.detail.items()}
        m = to_tmj(self.compiled, atlas, f"../../../pacchetti/emerald/tileset/pokeemerald/contrade/{atlas.name}.tsj",
                   props(props_), self.events, detail)
        if inside:
            m["properties"] = [p for p in m["properties"] if p["name"] != "bordo"]
            m["backgroundcolor"] = "#191920"
        return m


DIVES = {
    frozenset(("atollo-della-conchiglia", "fenditura-dei-tritoni")),
    frozenset(("rotta-delle-balene", "antro-della-risacca")),
}
EXTRA_LINKS = [
    ("giardini-della-sfida", "sala-del-duello"), ("borgo-del-fanale", "stiva-della-corrente-lenta"),
    ("dune-dell-ocra", "torre-della-meridiana"), ("caldera-dei-venti", "pozzi-della-brace"),
    ("atollo-della-conchiglia", "fenditura-dei-tritoni"), ("rotta-delle-balene", "antro-della-risacca"),
]


def graph(zones):
    by_district = defaultdict(list)
    for key, zone in zones.items():
        by_district[zone.group].append(key)
    links = defaultdict(list)

    def connect(a, b):
        if b not in links[a]:
            links[a].append(b)
            links[b].append(a)

    connect(PORTAL, GATE)
    for group, (_, hub, _) in DISTRICTS.items():
        tail = sorted(set(by_district[group])-{hub})
        random.Random(f"vetra-{group}").shuffle(tail)
        route = [hub, *tail]
        for a, b in zip(route, route[1:]):
            connect(a, b)
        if len(route) > 6:
            connect(route[2], route[5])
        if len(route) > 9:
            connect(route[6], route[-1])
    for a, b in (
        (PORTAL, "porto-del-sale"), (PORTAL, "borgo-delle-carrucole"),
        ("porto-del-sale", "citta-dei-contrafforti"), ("porto-del-sale", "citta-degli-astrolabi"),
        ("borgo-delle-carrucole", "borgo-delle-fumarole"),
        ("borgo-delle-fumarole", "dune-dell-ocra"),
        ("citta-degli-astrolabi", "borgo-dei-galleggianti"),
        ("citta-dei-contrafforti", "rampa-delle-sorgenti"),
        ("pista-delle-cicale", "guado-dei-platani"),
    ):
        connect(a, b)
    for a, b in EXTRA_LINKS:
        if len(links[a]) < 4 and len(links[b]) < 4:
            connect(a, b)
    assert all(1 <= len(links[id]) <= 4 for id in zones), [(k, v) for k, v in links.items() if len(v) > 4]
    assert all(b in links[a] for a, b in (tuple(dive) for dive in DIVES)), "Serve un varco per ogni immersione"
    return links


def species(pool):
    return ["emerald-"+key for key in pool.split()]


def encounters(zone):
    result = {"tasso": 18+zone.level//3}
    biome = zone.kind
    level = zone.level

    def slots(pool, min_level, count):
        chosen = zone.rng.sample(species(pool), count)
        return [{"specie": key, "min": min_level+i % 2, "max": min_level+2+i % 2, "peso": weight}
                for i, (key, weight) in enumerate(zip(chosen, (42, 30, 18, 10)))]
    if biome in CAVE | {"deserto", "cenere", "impianto"}:
        result["grotta"] = slots(POOLS.get(biome, POOLS["grotta"]), level, 4)
    if zone.field and biome not in CAVE | INDOOR | {"deserto", "cenere"}:
        result["erba"] = slots(POOLS.get(biome, POOLS["campagna"]), level, 4)
    if len(zone.water) > len(zone.bridges)+10:
        pool = POOLS.get(biome, POOLS["lago"] if biome in {"fiume", "cratere"} else POOLS["mare"])
        result["acqua"] = slots(pool, level, 4)
        result["pesca"] = slots(FISH, max(3, level-1), 3)
    return result if len(result) > 1 else {}


def populate(zone, names, index):
    z = zone
    start = next(iter(z.entries.values()))[0]
    walking = z.reachable(start, False)
    reachable = z.reachable(start, True)
    for other, gate in z.gates.items():
        entry, facing = z.entries[other]
        z.event(f"da-{other}", "spawn", entry, direzione=facing)
        diving = frozenset((z.id, other)) in DIVES
        z.event(f"verso-{other}", "warp", gate, mappa=other, arrivo="dal-varco" if other == GATE else f"da-{z.id}",
                attivazione="interagisci" if diving else None, condizione="oggetto:maschera-di-fondale" if diving else None)
        candidates = sorted(p for p in adjacent(entry) if p not in z.reserved or (
            z.inside(p) and p not in z.gates.values()))
        sign = next((p for p in candidates if p in reachable and p not in z.water and p not in z.gates.values()
                     and all(p != c for c, _ in z.entries.values()) and not any(e["x"] == p[0]*16 and e["y"] == p[1]*16 for e in z.events)), None)
        if sign:
            z.sign(sign)
            text = f"{names[other]}|Premi E davanti al varco con la maschera da fondale." if diving else f"Passaggio per {names[other]}"
            z.event(f"indicazione-{other}", "cartello", sign, testo=text)
    item_pool = ITEMS[z.group].split()
    if z.id == PORTAL:
        place = z.feature_cell(walking, z.center, True)
        z.event("caporiva", "npc", place, sprite="emerald-sailor", direzione="giu",
                script="""se !kit-vetra
  dici Benvenuta nelle Contrade di Vetra! Ti lascio l'attrezzatura per esplorare i porti.
  dai_oggetto tavola-di-marea
  dai_oggetto canna-di-vetra
  flag kit-vetra
fine
dici Entra in acqua dalle rive libere. Premi E rivolto verso l'acqua per lanciare la lenza.
dici La maschera per le grotte sommerse si ritira dagli studiosi della Rada.""")
    if z.id == "citta-degli-astrolabi":
        place = z.feature_cell(walking, z.center, True)
        z.event("studiosa-dei-fondali", "npc", place, sprite="emerald-scientist-1", direzione="giu",
                script="""se !maschera-vetra
  dici Stiamo segnando i passaggi tra le grotte marine. Ti serve questa maschera.
  dai_oggetto maschera-di-fondale
  flag maschera-vetra
fine
dici Leggi i cartelli alla Fenditura dei Tritoni e lungo la Rotta delle Balene. Premi E sulla soglia per scendere.""")
    if z.kind in CITY or z.id in {"dune-dell-ocra", "galleria-dell-ardesia", "caldera-dei-venti"}:
        service = z.feature_cell(walking, z.center, True)
        if service:
            sprite = "emerald-woman-1" if index % 2 else "emerald-man-2"
            stock = "lumisfera pozione superpozione" if index % 2 else "lumisfera pozione granlumisfera"
            z.event("presidio", "npc", service, sprite=sprite, direzione="giu", script=(
                f"dici Presidio di {z.spec['nome']}. Vuoi riposare?\n"
                "chiedi Riposare qui?\nse risposta\n  cura\n  punto_cura\n"
                "  dici La squadra è in forma. Buon viaggio!\naltrimenti\n"
                f"  negozio {stock}\nfine"))
    if z.id not in {PORTAL, "citta-degli-astrolabi"}:
        point = z.feature_cell(walking, z.center, True)
        if point:
            direction = "giu" if index % 2 else "destra"
            if z.kind in CITY or index % 3 == 0:
                z.event("guida", "npc", point, sprite="emerald-"+WALKERS[z.group][index % 3], direzione=direction,
                        script=f"dici {DISTRICTS[z.group][0]}. Da queste parti trovi {z.spec['motivo']}.")
            else:
                pool = POOLS.get(z.kind, POOLS["mare"] if z.kind in OCEAN else POOLS["campagna"])
                one, two = z.rng.sample(species(pool), 2)
                z.event("sfida-locale", "allenatore", point, nome=TITLES[z.group],
                        sprite="emerald-"+WALKERS[z.group][index % 3], direzione=direction, vista=0,
                        squadra=f"{one}:{z.level+1},{two}:{z.level+2}",
                        sfida=f"Esplori {z.spec['nome']}? Facciamo una lotta prima di riprendere il cammino.",
                        sconfitta="Ottimo incontro. Tieni aperti gli occhi lungo il tragitto!",
                        dopo=f"Qui puoi esplorare {z.spec['motivo']}.", ricompensa=60+z.level*12)
    if z.id == "camera-dei-sigilli":
        for side, fraction in (("occidente", .25), ("oriente", .75)):
            panel = z.feature_cell(reachable, z.point(fraction, .42), True)
            assert panel, (z.id, side)
            z.sign(panel)
            z.event(f"lastra-{side}", "cartello", panel, script=(
                f"flag lastra-{side}\n"
                "se lastra-occidente && lastra-oriente\n"
                "  dici Le due lastre risuonano. Qualcosa si muove in fondo alla camera.\n"
                "altrimenti\n"
                "  dici La pietra vibra. Il segno gemello è dall'altra parte della camera.\n"
                "fine"))
    if z.id == "officina-delle-bobine":
        console = z.feature_cell(walking, z.point(.32, .45), True)
        assert console, z.id
        z.sign(console)
        z.event("interruttore-di-linea", "cartello", console, script=(
            "se !bobine-attive\n"
            "  flag bobine-attive\n"
            "  dici La corrente torna a scorrere. Si apre il cassetto dei ricambi.\n"
            "altrimenti\n"
            "  dici Il circuito è alimentato.\n"
            "fine"))
    stash = z.feature_cell(reachable, z.point(.76, .68), True)
    if stash:
        controlled = z.id == "officina-delle-bobine"
        item = "emerald-magnet" if controlled else item_pool[index % len(item_pool)]
        z.event("ritrovamento", "oggetto", stash, oggetto=item, sprite="emerald-ogg-poke-ball",
                condizione="bobine-attive" if controlled else None)
    stash = z.feature_cell(reachable, z.point(.25, .78))
    if stash:
        z.event("scorta-nascosta", "nascosto", stash, oggetto=item_pool[(index+1) % len(item_pool)])
    if z.id in SPECIAL:
        rare = z.feature_cell(reachable, z.point(.75, .35), True)
        if rare:
            specie, level = SPECIAL[z.id]
            z.event("incontro-di-zona", "creatura", rare, specie="emerald-"+specie, livello=level,
                    condizione="lastra-occidente && lastra-oriente" if z.id == "camera-dei-sigilli" else None)
    if z.id == "porto-del-sale":
        dock = next((p for p in sorted(walking, key=lambda c: (distance(c, z.center), c))
                     if p not in z.reserved and p not in z.water and any(n in z.water-z.bridges for n in adjacent(p))), None)
        if dock:
            z.event("punto-di-pesca", "cartello", dock,
                    testo="Acque del porto|Per pescare, mettiti sulla riva e premi E rivolto verso l'acqua.")
    return encounters(z)


def text(data):
    return json.dumps(data, ensure_ascii=False, indent=2)+"\n"


def map_text(m):
    # Una riga di JSON per ogni riga di tile resta leggibile anche nei percorsi lunghi.
    markers = {}
    for layer in m["layers"]:
        if "data" not in layer:
            continue
        key = f"@griglia {layer['id']}@"
        width = m["width"]
        flat = layer["data"]
        groups = (", ".join(map(str, flat[i:i+width])) for i in range(0, len(flat), width))
        markers[key] = "[\n        "+",\n        ".join(groups)+"\n      ]"
        layer["data"] = key
    result = text(m)
    for key, value in markers.items():
        result = result.replace(json.dumps(key), value)
    json.loads(result)
    return result


def map_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def update_base(game):
    for id, (name, description, sprite) in FIELD_ITEMS.items():
        game["oggetti"][id] = {"nome": name, "tipo": "chiave", "sprite": sprite, "descrizione": description}
    game["esplorazione"] = {"navigazione": "tavola-di-marea", "pesca": "canna-di-vetra"}
    gate_path = TEST/f"tiled/{GATE}.tmj"
    gate = map_json(gate_path)
    events = next(layer["objects"] for layer in gate["layers"] if layer["type"] == "objectgroup")
    passage = next(event for event in events if event["name"] == "varco-arcipelago")
    passage.update(type="warp", properties=props({"mappa": PORTAL, "arrivo": f"da-{GATE}", "condizione": "starter"}))
    sign = next(event for event in events if event["name"] == "cartello-varco")
    sign["properties"] = props(
        {"testo": "STRADE PER VETRA|Oltre il varco trovi le Contrade. Parti dopo aver scelto un compagno."})
    collision = next(layer for layer in gate["layers"] if layer["name"] == "Collisioni")
    index = passage["y"]//TILE*gate["width"]+passage["x"]//TILE
    collision["data"][index] = 0
    return gate_path, gate


def validate_zones(zones, links, maps, game, atlases):
    assert len(zones) == 84 and len(maps) == 84
    accessible = {GATE}
    pending = [GATE]
    while pending:
        for next_map in links[pending.pop()]:
            if next_map not in accessible:
                pending.append(next_map)
                accessible.add(next_map)
    assert accessible == set(zones) | {GATE}
    for id, z in zones.items():
        map_doc = maps[id][0]
        registered = len(atlases[z.spec["primario"], z.spec["secondario"]].images)
        used = {gid for layer in map_doc["layers"] for gid in layer.get("data", []) if gid}
        assert all(1 <= gid <= registered for gid in used), (id, "tile non definita")
        assert all(g not in z.blocked for g in z.gates.values()), id
        spawns = [p for p, _ in z.entries.values()]
        actors = {(e["x"]//TILE, e["y"]//TILE)
                  for e in z.events if e["type"] in ("npc", "allenatore", "creatura", "oggetto")}
        accessible = z.reachable(spawns[0], True, actors)
        assert all(p in accessible for p in spawns), (id, "uscita isolata", spawns)
        assert all(p in accessible for p in z.gates.values()), (id, "varco irraggiungibile")
        assert all(any(n in accessible for n in adjacent(p)) for p in actors), (id, "attore isolato")
        for table in maps[id][1].values():
            if isinstance(table, list):
                assert all(slot["specie"] in game["specie"] for slot in table), (id, table)
        local_ids = {e["id"] for e in z.events}
        assert len(local_ids) == len(z.events)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Scrive mappe e atlanti nel mondo Test")
    args = parser.parse_args()
    game = map_json(TEST/"gioco.json")
    zones = {}
    atlases = {}
    for index, spec in enumerate(map_json(SPECS)):
        pair = spec["primario"], spec["secondario"]
        if pair not in atlases:
            atlases[pair] = EmAtlas(*pair, lazy=True)
        plan_path = PLANS/f"{slug(spec['nome'])}.json"
        z = PlanZone(spec, index, map_json(plan_path))
        assert z.id not in zones
        zones[z.id] = z
        print(f"{z.id}: raccordi {z.compiled.report['qualita_raccordi']}, problemi {z.compiled.report['problemi']}")
    links = graph(zones)
    names = {id: z.spec["nome"] for id, z in zones.items()}
    names[GATE] = "Sentiero dei Lumi"
    maps = {}
    gate_path, gate = update_base(game)
    relative = TILED.relative_to(TEST).as_posix()
    existing_paths = [p for p in game["mappe"] if not p.startswith(relative+"/")]
    assert not ({Path(p).stem for p in existing_paths} & set(zones))
    for index, z in enumerate(zones.values()):
        z.place_gates(links[z.id])
        table = populate(z, names, index)
        weather = {"deserto": "sabbia", "cenere": "sole", "vulcano": "sole", "lava": "sole"}.get(z.kind)
        atlas = atlases[z.spec["primario"], z.spec["secondario"]]
        maps[z.id] = (z.encode(atlas, table, weather, bool(z.water-z.bridges)), table)
    validate_zones(zones, links, maps, game, atlases)
    print(f"{len(maps)} mappe raggiungibili, {len(atlases)} coppie di banchi EM, {sum(len(z.events) for z in zones.values())} eventi.")
    if not args.write:
        return
    OUT.mkdir(exist_ok=True)
    TILED.mkdir(parents=True, exist_ok=True)
    for atlas in atlases.values():
        atlas.save()
    for id, (m, _) in maps.items():
        (TILED/f"{id}.tmj").write_text(map_text(m), encoding="utf-8")
    gate_path.write_text(map_text(gate), encoding="utf-8")
    game["mappe"] = [*existing_paths, *(f"{relative}/{id}.tmj" for id in maps)]
    (TEST/"gioco.json").write_text(text(game), encoding="utf-8")
    sys.path.insert(0, str(ROOT/"tools/pacchetti"))
    from verifica import check
    problems = check(TEST, strict_maps=set(zones))
    if problems:
        raise SystemExit("\n".join(problems))
    print("Riferimenti di mappe, eventi, oggetti e risorse verificati nel mondo Test.")


if __name__ == "__main__":
    main()
