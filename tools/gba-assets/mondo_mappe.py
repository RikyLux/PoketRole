"""Storia ed eventi speciali dell'Arcipelago dei Lumi (usato da mondo.py).

- un varco collega il Sentiero dei Lumi ai Prati Comuni, prima zona della griglia;
- nove palestre con capopalestra e distintivi, poi il Palazzo della Lega;
- la compagna di viaggio Stella sfida il giocatore quattro volte;
- le bande della Lava e delle Onde, con i loro capi;
- negozi, infermiere, laboratorio, officina, gallerie d'immagini, rifugi segreti e il fondale marino.
"""

from __future__ import annotations

import json

from mondo import GAME, GRID, GYM_HOSTS, HOSTS, RIFUGI, T, Atlas, World, files, seeded, use
from mondo_dati import DOPO, INTERNI, LUOGHI, PALESTRE, SCONFITTE

RIVALE = "STELLA"


def build(world: World):
    distance = world.distance
    gym_hosts = sorted(GYM_HOSTS, key=lambda s: (distance[s], s))
    gyms = {host: (i + 1, PALESTRE[i]) for i, host in enumerate(gym_hosts)}
    interiors = {slug: [] for row in GRID for slug in row}
    for interior, host in HOSTS.items():
        interiors[host].append(interior)
    for host, (_, gym) in gyms.items():
        interiors[host].append(gym[0])
    extras = {slug: [] for slug in interiors}

    # Servizi in ogni città: infermiera e venditrice all'aperto.
    for slug in interiors:
        if LUOGHI[slug][1] == "citta":
            extras[slug].append(lambda m, anchors, s=slug: town_services(world, m, anchors, s))
    extras["esterni-comuni"].append(lambda m, anchors: arrival(world, m, anchors))
    for (base, host) in RIFUGI:
        extras[host].append(lambda m, anchors, b=base: hideout_entrance(world, m, anchors, b))
    extras["porto-dell-isola"].append(lambda m, anchors: dive_spot(world, m, anchors))
    extras["ville-rocce-bianche"].append(lambda m, anchors: league_gate(world, m, anchors))
    extras["vivaio"].append(lambda m, anchors: companion_pose(world, m, anchors, "posa-compagna-annaffia",
                                                               "Stella annaffia le piante. «Crescono meglio se canti per loro!»"))
    extras["arena-erba"].append(lambda m, anchors: companion_pose(world, m, anchors, "posa-compagna-corre",
                                                                   "Stella fa riscaldamento. «Una corsetta prima di ogni lotta!»"))
    extras["banchina-insulare"].append(lambda m, anchors: companion_pose(world, m, anchors, "posa-compagna-pesca",
                                                                          "Stella pesca dal molo. «Shh, sta abboccando qualcosa!»"))
    extras["arena-onde"].append(lambda m, anchors: companion_pose(world, m, anchors, "posa-compagna-naviga",
                                                                   "Stella si allena a nuotare tra le onde."))
    extras["citta-reticolare"].append(lambda m, anchors: companion_pose(world, m, anchors, "posa-compagna-interagisce",
                                                                         "Stella sta aggiustando un congegno. «Ci vuole pazienza.»"))
    extras["distretto-competizioni"].append(lambda m, anchors: guests(world, m, anchors))
    extras["scoglio-remoto"].append(lambda m, anchors: sea_champion(world, m, anchors))
    # Sfide della compagna a distanze crescenti.
    rival_maps = ["arena-erba", "citta-reticolare", "arena-riva", "borgo-della-cenere", "arena-sabbia"]
    for n, slug in enumerate(rival_maps, 1):
        extras[slug].append(lambda m, anchors, n=n, s=slug: rival(world, m, anchors, n, s))
    # Bande rivali.
    for slug, band in [("citta-nel-cratere", "lava"), ("borgo-della-cenere", "lava"), ("sorgenti-calde", "lava"),
                       ("arena-tavolato", "lava"), ("porto-dell-isola", "onde"), ("banchina-insulare", "onde"),
                       ("arena-onde", "onde"), ("arena-sottacqua", "onde")]:
        extras[slug].append(lambda m, anchors, s=slug, b=band: grunts(world, m, anchors, s, b))

    for gy, row in enumerate(GRID):
        for gx, slug in enumerate(row):
            print(f"  {slug}")
            world.outdoor(slug, gx, gy, interiors[slug], extras[slug])
    # Il fondale ha creature acquatiche.
    world.tables["fondale"] = sorted(s for s in world.species if "Acqua" in world.species[s]["tipi"])[:14]
    world.distance["fondale"] = 6
    world.outdoor("fondale", None, None, [], [lambda m, anchors: surface_spot(world, m, anchors)])

    for host, slugs in interiors.items():
        for slug in slugs:
            if slug in BUILDERS:
                BUILDERS[slug](world, slug, host)
            elif any(slug == g[0] for g in PALESTRE):
                index, gym = next(v for h, v in gyms.items() if v[1][0] == slug)
                gym_map(world, slug, host, index, gym)
            else:
                world.save_interior(world.generic_interior(slug, host, distance[host]), slug)
    for base, host in RIFUGI:
        hideout(world, base, host)
    link_limelume()


# ————————————————————————————————————————————————— eventi all'aperto

def place(world, m, anchors, **kw):
    return m.safe_spot(anchors, **kw) or m.spot(**kw)


def town_services(world: World, m, anchors, slug):
    rng = seeded("servizi", slug)
    cell = place(world, m, anchors, near_path=True)
    if cell:
        m.event("infermiera", "npc", *cell, sprite="gba-infermiera", movimento="fermo", script=world.nurse())
    cell = place(world, m, anchors, near_path=True)
    if cell:
        m.event("venditrice", "npc", *cell, sprite="gba-venditrice", movimento="fermo",
                script=f"ritratto {world.portrait()}\ndici Merce fresca per viaggiatori!\nnegozio {world.shop(rng, world.distance[slug])}")


def arrival(world: World, m, anchors):
    m.event("varco-limelume", "warp", 0, 10, mappa="sentiero-dei-lumi", arrivo="dal-varco")
    m.event("dal-limelume", "spawn", 2, 10, direzione="destra")
    cell = place(world, m, anchors, area=(2, 6, 8, 14), near_path=True)
    if cell:
        m.event("guida", "npc", *cell, sprite="gba-viaggiatrice-ospite", movimento="gira", script="\n".join([
            f"ritratto {world.portrait()}",
            "se !benvenuto-arcipelago",
            "  dici Benvenuta nell'Arcipelago dei Lumi, {GIOCATORE}!",
            "  dici Da qui partono sentieri verso nove palestre, città, grotte e isole.",
            "  dici Ogni zona ha creature diverse: più ti allontani, più diventano forti.",
            "  dici Prendi queste, ti serviranno.",
            "  dai_oggetto tonico 5",
            "  dai_oggetto capsula-perla 5",
            "  flag benvenuto-arcipelago",
            "altrimenti",
            "  dici Il laboratorio del professore è qui vicino. Passa a salutarlo!",
            "fine",
        ]))


def hideout_entrance(world: World, m, anchors, base):
    cell = m.spot()
    if not cell:
        return
    holes = [a for a in world.anim.of("decoro", False)] or world.anim.anims
    m.set("detail", *cell, m.g(holes[len(base) % len(holes)]["first"], "anim"))
    m.event(f"porta-rifugio-{base}", "warp", *cell, mappa=f"rifugio-{base}", arrivo="ingresso")
    below = (cell[0], cell[1] + 1)
    m.event(f"fuori-rifugio-{base}", "spawn", *(below if m.inside(*below) and m.walkable(*below) else cell), direzione="giu")


def dive_spot(world: World, m, anchors):
    cell = place(world, m, anchors, near_path=True)
    if not cell:
        return
    m.event("tuffo", "npc", *cell, sprite="posa-compagna-s-immerge", movimento="fisso", script="\n".join([
        f"ritratto {world.portrait()}",
        f"dici {RIVALE}: Sotto il porto c'è un fondale pieno di creature!",
        "chiedi Vuoi immergerti con me?",
        "se risposta",
        "  togli_immagine",
        "  teletrasporta fondale dal-porto",
        "fine",
    ]))
    m.event("dal-fondale", "spawn", cell[0], cell[1] + 1 if m.inside(cell[0], cell[1] + 1) else cell[1], direzione="giu")


def surface_spot(world: World, m, anchors):
    m.event("dal-porto", "spawn", 14, 10, direzione="giu")
    cell = place(world, m, anchors, near_path=True)
    if cell:
        m.event("risalita", "npc", *cell, sprite="posa-compagna-naviga", movimento="fisso", script="\n".join([
            f"dici {RIVALE}: Hai visto che colori quaggiù?",
            "chiedi Torniamo in superficie?",
            "se risposta",
            "  teletrasporta porto-dell-isola dal-fondale",
            "fine",
        ]))


def league_gate(world: World, m, anchors):
    door = next(e for e in m.events if e["name"] == "porta-palazzo")
    door.setdefault("properties", []).append({"name": "condizione", "type": "string", "value": "lega-aperta"})
    x, y = door["x"] // T, door["y"] // T
    m.event("porta-chiusa", "trigger", x, y + 1, condizione="!lega-aperta",
            script="dici Il portone del Palazzo della Lega è chiuso.\nmuovi_giocatore giu 1")
    badges = " && ".join(f"medaglia-{i}" for i in range(1, len(PALESTRE) + 1))
    cell = (x + 1, y + 1) if m.walkable(x + 1, y + 1) else place(world, m, anchors, near_path=True)
    if cell:
        m.event("guardia-lega", "npc", *cell, sprite="gba-gentiluomo", movimento="fermo", script="\n".join([
            f"ritratto {world.portrait()}",
            "se lega-aperta",
            "  dici Il Palazzo ti aspetta. Che vinca il migliore!",
            "altrimenti",
            f"  se {badges}",
            "    dici Nove distintivi! Sei degno di sfidare la Lega.",
            "    flag lega-aperta",
            "    suono item",
            "    dici Il portone ora è aperto.",
            "  altrimenti",
            "    dici Solo chi possiede i nove distintivi delle palestre può entrare nel Palazzo della Lega.",
            "  fine",
            "fine",
        ]))


def companion_pose(world: World, m, anchors, sprite, text):
    cell = place(world, m, anchors, near_path=True)
    if cell:
        m.event("stella-in-posa", "npc", *cell, sprite=sprite, movimento="fisso",
                script=f"ritratto {world.portrait()}\ndici {text}")


def rival(world: World, m, anchors, n, slug):
    cell = place(world, m, anchors, near_path=True)
    if not cell:
        return
    rng = seeded("rivale", n)
    m.event(f"rivale-{n}", "allenatore", *cell, sprite="gba-compagna", nome=RIVALE, direzione="giu", vista=4,
            squadra=world.team(rng, slug, min(6, n + 1), 3),
            sfida=f"{{GIOCATORE}}! Ti stavo aspettando. Vediamo chi è migliorato di più!",
            sconfitta="Accidenti… Sei diventata fortissima!", dopo="La prossima volta vinco io, promesso!",
            ricompensa=300 * n)


def grunts(world: World, m, anchors, slug, band):
    rng = seeded("banda", slug)
    for k in range(2):
        cell = place(world, m, anchors, near_path=True)
        if not cell:
            return
        m.event(f"banda-{band}-{k}", "allenatore", *cell, sprite=f"gba-banda-{band}-{'mf'[k]}",
                nome=f"Recluta {'della Lava' if band == 'lava' else 'delle Onde'}", direzione=rng.choice(["giu", "sinistra", "destra"]), vista=4,
                squadra=world.team(rng, slug, 2, 2, "Fuoco" if band == "lava" else "Acqua"),
                sfida="Questa zona è nostra! Sparisci!" if band == "lava" else "La banda delle Onde reclama questo mare!",
                sconfitta="Il capo non sarà contento…", dopo="Lo dirò al capo, vedrai!", ricompensa=world.level(slug) * 50)


def guests(world: World, m, anchors):
    for k, sprite in enumerate(["gba-viaggiatore-ospite", "gba-viaggiatrice-ospite"]):
        cell = place(world, m, anchors, near_path=True)
        if cell:
            rng = seeded("ospite", k)
            m.event(f"ospite-{k}", "allenatore", *cell, sprite=sprite, nome="Viaggiatore lontano" if k == 0 else "Viaggiatrice lontana",
                    direzione="giu", vista=1, squadra=world.team(rng, "distretto-competizioni", 4, 6),
                    sfida="Vengo da una regione molto lontana. Ti va una lotta tra viaggiatori?",
                    sconfitta="Che talento! Racconterò di te a casa.", dopo="Ogni regione ha le sue creature: è questo il bello.",
                    ricompensa=1500)


def sea_champion(world: World, m, anchors):
    cell = place(world, m, anchors, near_path=True)
    if not cell:
        return
    rng = seeded("campione-acque")
    m.event("campione-acque", "npc", *cell, sprite="gba-campione-acque", movimento="gira", nome="Maestro delle Acque",
            squadra=world.team(rng, "scoglio-remoto", 6, 12, "Acqua"), ricompensa=6000,
            sconfitta="Lo scoglio ha un nuovo maestro.", script="\n".join([
                f"ritratto {world.portrait()}",
                "se battuto-maestro-acque",
                "  dici Torna quando vuoi: il mare è sempre qui.",
                "altrimenti",
                "  dici Pochi arrivano fin qui. Mostrami cosa sai fare!",
                "  togli_immagine",
                "  allenatore",
                "  se esito=vinto",
                "    flag battuto-maestro-acque",
                "    dai_oggetto capsula-zenit 1",
                "  fine",
                "fine",
            ]))


# ————————————————————————————————————————————————— interni speciali

def depth(world, host):
    return world.distance.get(host, 3)


def laboratorio(world: World, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    world.furnish(m, m.atlas, rng, anchors, 2)
    starters = [s for s in sorted(world.species) if world.species[s]["tipi"][0] in ("Erba", "Fuoco", "Acqua")]
    picks = [next(s for s in starters if world.species[s]["tipi"][0] == t) for t in ("Erba", "Fuoco", "Acqua")]
    cell = (m.w // 2, 5)
    m.event("professore", "npc", *cell, sprite="gba-professore", movimento="gira", script="\n".join([
        f"ritratto {world.portrait()}",
        "se !dono-professore",
        "  dici Ah, tu devi essere {GIOCATORE}! Studio le creature dell'arcipelago.",
        "  dici Queste tre sono nate qui in laboratorio. Scegline una!",
        "  togli_immagine",
        f"  scegli_creatura 8 {' '.join(picks)}",
        "  flag dono-professore",
        "  dici Trattala bene! E annota tutto nel DEX.",
        "altrimenti",
        "  dici Nell'arcipelago vivono centinaia di creature. Le hai già viste tutte?",
        "fine",
    ]))
    world.screens_on_furniture(m, rng, world.screens, 4, "monitor", ["Sul monitor compaiono schemi di ricerca.",
                                                                    "Un grafico dei dati raccolti.", "Una scheda di studio."])
    world.people(m, rng, anchors, 2, ["gba-scienziato-1", "gba-scienziato-2"],
                 ["Stiamo catalogando le impronte di ogni specie.", "Il professore non dorme mai."])
    world.save_interior(m, slug)


def infermeria(world: World, slug, host):
    m, rng, anchors = world.interior(slug, host)
    m.event("infermiera", "npc", m.w // 2, 4, sprite="gba-infermiera", movimento="fermo", script=world.nurse())
    for k, sprite in enumerate(["deco-segnale-infermeria-acceso", "deco-segnale-infermeria-attesa",
                                "deco-segnale-infermeria-risveglio", "deco-segnale-infermeria-ritorno",
                                "deco-capsule-pronte", "deco-striscia-di-capsule", "deco-disco-con-sigillo", "deco-capsula-di-transizione"]):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if cell:
            m.event(f"macchina-{k}", "npc", *cell, sprite=sprite, movimento="fisso",
                    script="cartello Un macchinario dell'infermeria lampeggia tranquillo.")
    world.people(m, rng, anchors, 2)
    world.save_interior(m, slug)


def shop_interior(world: World, slug, host, clerk="gba-commesso", fruits=False):
    m, rng, anchors = world.interior(slug, host)
    world.furnish(m, m.atlas, rng, anchors, 2)
    stock = " ".join(rng.sample(world.fruits, 6)) if fruits else world.shop(rng, depth(world, host))
    m.event("commesso", "npc", m.w // 2, 4, sprite=clerk, movimento="fermo",
            script=f"ritratto {world.portrait()}\ndici Benvenuto! Dai un'occhiata.\nnegozio {stock}")
    cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
    if cell:
        m.event("commesso-2", "npc", *cell, sprite="gba-commesso", movimento="fermo",
                script=f"dici Abbiamo anche le capsule rare!\nnegozio {world.shop(rng, depth(world, host) + 3)}")
    world.people(m, rng, anchors, 2)
    world.save_interior(m, slug)


def gallery(world: World, slug, host, pool, captions, people=(), w=20, h=12, prefix="quadro"):
    m, rng, anchors = world.interior(slug, host, w=w, h=h, furnish=False)
    for x in range(1, w - 1):
        picture = world.next(prefix, pool)
        m.event(f"{prefix}-{x}", "cartello", x, 1, script=f"immagine {picture}\ndici {rng.choice(captions)}\ntogli_immagine")
    # Vetrine al centro con altre immagini su entrambi i lati.
    objects = m.atlas.cells_of("O")
    if objects:
        for x in range(3, w - 4, 4):
            m.put_cell(x, 5, rng.choice(objects))
            for cx, cy in ((x, 5), (x + 1, 6)):
                picture = world.next(prefix, pool)
                m.event(f"vetrina-{cx}-{cy}", "cartello", cx, cy, script=f"immagine {picture}\ndici {rng.choice(captions)}\ntogli_immagine")
    world.rug(m, rng, anchors)
    for k, sprite in enumerate(people):
        cell = m.safe_spot(anchors, area=(1, 3, w - 2, h - 2))
        if cell:
            m.event(f"visitatore-{k}", "npc", *cell, sprite=sprite, movimento="vaga", raggio=2, script=world.talk(rng, [
                rng.choice(["Che meraviglia!", "Ogni opera racconta un luogo della regione.", "Torno qui ogni settimana.",
                            "L'artista ha usato solo sedici colori. Incredibile, no?"])]))
    world.save_interior(m, slug)


def pinacoteca(world, slug, host):
    gallery(world, slug, host, world.scenes, ["Un dipinto della regione.", "Un paesaggio ricco di dettagli.",
                                               "Il cartellino dice: «Ricordo di viaggio».", "Un'opera di un artista locale."],
            ["gba-artista", "gba-signora-elegante", "gba-gentiluomo", "gba-collezionista"], w=22)


def museo(world, slug, host):
    gallery(world, slug, host, world.scenes, ["Un reperto della storia marinara.", "Una veduta antica del porto.",
                                               "Una mappa delle correnti.", "Il diario di bordo di un vecchio capitano."],
            ["gba-marinaio", "gba-anziano-1", "gba-giornalista", "gba-operatore"], w=20)


def cupola(world, slug, host):
    gallery(world, slug, host, world.big_pictures + world.scenes, ["Una proiezione del cielo notturno.", "Costellazioni lontane.",
                                                                    "Un'animazione delle stagioni."],
            ["gba-osservatore", "gba-scolaro", "gba-sensitivo"], w=18, prefix="proiezione")


def torre_vigilata(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    world.furnish(m, m.atlas, rng, anchors, 2)
    for k, sprite in enumerate(sorted(s for s in world.data["sprite"] if s.startswith("posa-protagonista"))):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if cell:
            m.event(f"ricordo-{k}", "npc", *cell, sprite=sprite, movimento="fisso",
                    script="cartello Un'olografia di un viaggiatore… Ti somiglia moltissimo!")
    world.screens_on_furniture(m, rng, world.scenes, 5, "vista", ["Dalla torre si vede tutto l'arcipelago."])
    world.save_interior(m, slug)


def aula(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    fonts = [use(r) for r in files("caratteri")]
    for x in range(1, m.w - 1):
        if not m.detail[m.i(x, 2)]:
            m.event(f"lavagna-{x}", "cartello", x, 1, script=f"immagine {world.next('font', fonts)}\ndici Sulla lavagna ci sono esercizi di scrittura.\ntogli_immagine")
    world.furnish(m, m.atlas, rng, anchors, 3)
    world.people(m, rng, anchors, 4, ["gba-scolaro", "gba-ragazzina", "gba-ragazzino", "gba-esperta"],
                 ["Oggi si studiano i tipi delle creature!", "Il tipo Acqua batte il tipo Fuoco, lo sanno tutti.",
                  "Io da grande faccio il professore.", "Silenzio, ragazzi! Si comincia la lezione."])
    world.save_interior(m, slug)


def officina(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    world.furnish(m, m.atlas, rng, anchors, 2)
    m.event("meccanico", "npc", m.w // 2, 4, sprite="gba-uomo-robusto", movimento="fermo", script="\n".join([
        f"ritratto {world.portrait()}",
        "se !bici-ricevute",
        "  dici Benvenuto all'Officina dei Cicli! Sei a piedi?",
        "  dici Tieni, ho tre modelli in prova. Raccontami come vanno!",
        "  dai_oggetto bici-agile",
        "  dai_oggetto bici-strada",
        "  dai_oggetto bici-ripiegabile",
        "  flag bici-ricevute",
        "altrimenti",
        "  dici Le biciclette vanno oliate ogni tanto, ricordatelo.",
        "fine",
    ]))
    bikes = sorted(s for s in world.data["sprite"] if s.startswith(("deco-ciclista", "deco-bicicletta")))
    for k, sprite in enumerate(bikes):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if cell:
            m.event(f"bici-{k}", "npc", *cell, sprite=sprite, movimento="fisso",
                    script=f"cartello {rng.choice(['Un modello da esposizione.', 'Qualcuno prova le acrobazie in bici!', 'Un telaio nuovo fiammante.'])}")
    world.save_interior(m, slug)


def sala_sfide(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    masters = sorted(s for s in world.walkers if "maestro-sfide" in s)
    for k, sprite in enumerate(masters):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if not cell:
            break
        lv_rng = seeded("maestro", k)
        m.event(f"maestro-{k}", "allenatore", *cell, sprite=sprite, nome=f"Maestro delle Sfide {k + 1}", direzione="giu", vista=1,
                squadra=world.team(lv_rng, host, 3, 8 + k * 2), sfida="Le sfide qui sono serie. Sei pronto?",
                sconfitta="Hai la stoffa del campione.", dopo="Allenati e torna: le sfide non finiscono mai.", ricompensa=2000 + k * 300)
    world.screens_on_furniture(m, rng, world.screens, 4, "tabellone", ["Il tabellone mostra i risultati delle sfide."])
    world.save_interior(m, slug)


def sala_collegamenti(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=11, extra=["bancone"])
    counter = world.atlases["bancone"]
    for k, pair in enumerate(counter.counter_tiles[:3]):
        x = 3 + k * 4
        for dx in (0, 1):
            m.set("detail", x + dx, 5, m.g(pair[dx], "extra0"))
            m.block[m.i(x + dx, 5)] = True
    m.event("addetta", "npc", 4, 4, sprite="gba-addetta-collegamenti", movimento="fermo",
            script=world.talk(rng, ["Benvenuto alla Sala dei Collegamenti!", "Da qui i viaggiatori si scambiano notizie da tutta la regione."]))
    m.event("addetto", "npc", 12, 4, sprite="gba-addetto-sala", movimento="fermo",
            script=world.talk(rng, ["La sala d'incontro è aperta a tutti.", "Prova a parlare con chi passa: ognuno ha una storia."]))
    world.screens_on_furniture(m, rng, world.screens, 6, "terminale", ["Un terminale per i collegamenti.", "Lo schermo mostra un menu colorato."])
    world.people(m, rng, anchors, 3)
    world.save_interior(m, slug)


def palco(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=18, h=12)
    m.event("giudice", "npc", m.w // 2, 4, sprite="gba-giudice-gare", movimento="fermo", script="\n".join([
        f"ritratto {world.portrait()}",
        "dici Benvenuto al Palco delle Gare!",
        "chiedi Vuoi vedere l'esibizione di oggi?",
        "se risposta",
        f"  immagine {world.scene()}",
        "  dici Le creature danzano sotto le luci del palco…",
        f"  immagine {world.scene()}",
        "  dici …e il pubblico esplode in un applauso!",
        "  togli_immagine",
        "  dici Complimenti per la pazienza. Ecco un piccolo premio.",
        "  dai_oggetto frutto-stella-rosata 1",
        "fine",
    ]))
    for k, sprite in enumerate(sorted(s for s in world.data["sprite"] if s.startswith("deco-") and s.endswith("-movimento"))[:6]):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if cell:
            m.event(f"esibizione-{k}", "npc", *cell, sprite=sprite, movimento="fisso", script="cartello Una creatura prova la sua coreografia.")
    world.people(m, rng, anchors, 3, ["gba-appassionata", "gba-appassionato", "gba-giornalista-2"])
    world.save_interior(m, slug)


def boss_room(world, slug, host, band):
    m, rng, anchors = world.interior(slug, host, w=16, h=14)
    world.furnish(m, m.atlas, rng, anchors, 4)
    word = "della Lava" if band == "lava" else "delle Onde"
    kind = "Fuoco" if band == "lava" else "Acqua"
    for k in range(3):
        cell = m.safe_spot(anchors, area=(1, 5, m.w - 2, m.h - 3))
        if cell:
            r = seeded(slug, k)
            m.event(f"recluta-{k}", "allenatore", *cell, sprite=f"gba-banda-{band}-{'mfm'[k]}", nome=f"Recluta {word}",
                    direzione=r.choice(["giu", "sinistra", "destra"]), vista=3, squadra=world.team(r, host, 2, 3, kind),
                    sfida="Il capo non vuole visite!", sconfitta="Capo, perdonami…", dopo="Non ho visto niente.", ricompensa=900)
    flag = f"sconfitto-capo-{band}"
    m.event("capo", "npc", m.w // 2, 3, sprite=f"gba-capo-banda-{band}", movimento="fermo", nome=f"Capo {word}",
            squadra=world.team(seeded("capo", band), host, 4, 8, kind), ricompensa=4000,
            sconfitta="Questa volta hai vinto tu…", script="\n".join([
                f"ritratto {world.portrait()}",
                f"se {flag}",
                "  dici La banda si scioglie. Forse è ora di cambiare vita.",
                "altrimenti",
                f"  dici Così sei tu che disturbi la banda {word}!",
                "  dici Ti mostrerò perché tutti ci temono!",
                "  togli_immagine",
                "  allenatore",
                "  se esito=vinto",
                f"    flag {flag}",
                f"    immagine {world.scene()}",
                "    dici La banda abbandona il suo covo. La regione tira un sospiro di sollievo.",
                "    togli_immagine",
                "    dai_oggetto capsula-ossidiana 2",
                "  fine",
                "fine",
            ]))
    world.save_interior(m, slug)


def maze(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=18, h=14, furnish=False)
    world.furnish(m, m.atlas, rng, anchors, 9)
    for k in range(3):
        cell = m.safe_spot(anchors, area=(1, 3, m.w - 2, m.h - 3))
        if cell:
            r = seeded(slug, k)
            sprite = world.next("walker", world.walkers)
            m.event(f"esploratore-{k}", "allenatore", *cell, sprite=sprite, nome="Esploratore", direzione=r.choice(["giu", "su", "sinistra", "destra"]),
                    vista=3, squadra=world.team(r, host, 2, 2), sfida="Ti sei perso anche tu?", sconfitta=r.choice(SCONFITTE),
                    dopo=r.choice(DOPO), ricompensa=world.level(host) * 40)
    for k in range(2):
        cell = m.safe_spot(anchors, area=(1, 3, m.w - 2, m.h - 3))
        if cell:
            item = rng.choice(world.useful)
            m.event(f"tesoro-{k}", "oggetto", *cell, oggetto=item, sprite=world.data["oggetti"][item].get("sprite"))
    world.save_interior(m, slug)


def palazzo(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=12, h=26, furnish=False)
    objects = m.atlas.cells_of("O")
    for y in range(4, m.h - 3, 5):  # colonnato
        for x in (1, m.w - 3):
            if objects:
                m.put_cell(x, y, rng.choice(objects))
    custodians = ["gba-custode-1", "gba-custode-2", "gba-custode-3", "gba-custode-4"]
    kinds = ["Buio", "Spettro", "Ghiaccio", "Drago"]
    for k, (sprite, kind) in enumerate(zip(custodians, kinds)):
        y = m.h - 5 - k * 5
        r = seeded("custode", k)
        m.event(f"custode-{k + 1}", "allenatore", m.w // 2, y, sprite=sprite, nome=f"Custode della Lega {k + 1}",
                direzione="giu", vista=2, squadra=world.team(r, "ville-rocce-bianche", 4 + (k > 1), 10 + k * 2, kind),
                sfida=f"Sono il custode numero {k + 1}. Il tipo {kind} non perdona!",
                sconfitta="Puoi proseguire. Il prossimo custode ti aspetta.", dopo="Vai avanti, non voltarti.", ricompensa=5000)
    finale = [f"immagine {world.next('prologo', [use(r) for r in files('scenari/prologo') if min(size_of(r)) >= 32])}" for _ in range(4)]
    m.event("campione", "npc", m.w // 2, 2, sprite="gba-campione", movimento="fermo", nome="Campione della Lega",
            squadra=world.team(seeded("campione"), "ville-rocce-bianche", 6, 16), ricompensa=10000,
            sconfitta="Sei tu il nuovo campione.", script="\n".join([
                f"ritratto {world.portrait()}",
                "se campione-arcipelago",
                "  dici Il titolo è tuo. Ma un vero campione non smette mai di viaggiare.",
                "altrimenti",
                "  dici Sei arrivato fino a me. Il viaggio ti ha reso forte, lo vedo.",
                "  dici Ultima lotta: mostra all'arcipelago chi sei!",
                "  togli_immagine",
                "  allenatore",
                "  se esito=vinto",
                "    flag campione-arcipelago",
                finale[0], "    dici Le campane di tutto l'arcipelago suonano a festa.",
                finale[1], "    dici Nei borghi si racconta già la storia di {GIOCATORE}.",
                finale[2], "    dici Le creature dei prati, dei mari e delle grotte festeggiano con te.",
                finale[3], "    dici Ma il mondo è grande… e altre avventure ti aspettano!",
                "    togli_immagine",
                "    dai_oggetto capsula-zenit 3",
                "  fine",
                "fine",
            ]))
    world.save_interior(m, slug, music="lotta")


def size_of(rel):
    from mondo import size
    return size(rel)


def nave(world, slug, host):
    boss_room(world, slug, host, "onde")


def serra(world, slug, host):
    shop_interior(world, slug, host, clerk="gba-venditrice", fruits=True)


def giardino(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    for k in range(10):
        cell = m.safe_spot(anchors, area=(1, 4, m.w - 2, m.h - 3))
        if not cell:
            break
        plant = world.next("pianta", world.plants)
        fruit = world.next("frutto", world.fruits)
        flag = f"raccolto:{slug}:{k}"
        portrait = world.data["oggetti"][fruit].get("ritratto")
        m.event(f"pianta-{k}", "npc", *cell, sprite=plant, movimento="fisso", script="\n".join([
            f"se !{flag}",
            f"  immagine {portrait}" if portrait else "  # frutto",
            "  dici Questa pianta è curata con amore.",
            f"  dai_oggetto {fruit}",
            f"  flag {flag}",
            "altrimenti",
            "  dici Le foglie si muovono piano.",
            "fine",
        ]))
    world.people(m, rng, anchors, 2, ["gba-anziana", "gba-gitante"], ["Il giardino è il mio orgoglio.", "Ogni pianta dà un frutto diverso."])
    world.save_interior(m, slug)


def furgone(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=10, h=7)
    m.event("traslocatore", "npc", 3, 4, sprite="gba-fattorino", movimento="fermo",
            script=world.talk(rng, ["Scatoloni, scatoloni ovunque!", "Mi aiuti a portare questo? No? Va bene…"]))
    world.save_interior(m, slug)


def sala_giochi(world, slug, host):
    m, rng, anchors = world.interior(slug, host, w=16, h=12)
    world.furnish(m, m.atlas, rng, anchors, 3)
    world.screens_on_furniture(m, rng, world.screens, 6, "gioco", ["Un videogioco lampeggia sullo schermo.", "Il record è di un certo «ZZZ»."])
    m.event("premi", "npc", m.w // 2, 4, sprite="gba-ragazzo-videogioco", movimento="fermo", script="\n".join([
        f"ritratto {world.portrait()}",
        "chiedi Una partita costa 100 $. Giochi?",
        "se risposta",
        "  se soldi>=100",
        "    soldi -100",
        f"    immagine {world.scene()}",
        "    dici Le luci girano, girano…",
        "    togli_immagine",
        "    dici Hai vinto un premio!",
        f"    dai_oggetto {rng.choice(world.collect)}",
        "  altrimenti",
        "    dici Non hai abbastanza soldi.",
        "  fine",
        "fine",
    ]))
    world.people(m, rng, anchors, 3)
    world.save_interior(m, slug)


def gym_map(world: World, slug, host, index, gym):
    _, kind, leader, badge = gym
    m, rng, anchors = world.interior(slug, host, w=16, h=18, furnish=False)
    atlas: Atlas = m.atlas
    objects = atlas.cells_of("O")
    counters = atlas.counter_tiles
    waters = world.anim.of("acqua", True)
    # Muri a zig-zag con un varco alternato.
    for n, y in enumerate((13, 9, 5)):
        gap = 2 if n % 2 == 0 else m.w - 4
        x = 1
        while x < m.w - 2:
            if gap <= x <= gap + 1:
                x += 2
                continue
            if objects:
                m.put_cell(x, y, rng.choice(objects))
            elif counters:
                pair = rng.choice(counters)
                for dx in (0, 1):
                    m.set("detail", x + dx, y, m.g(pair[dx]))
                    m.block[m.i(x + dx, y)] = True
            elif waters:
                for dx in (0, 1):
                    m.set("detail", x + dx, y, m.g(waters[index % len(waters)]["first"], "anim"))
                    m.water[m.i(x + dx, y)] = True
            x += 2
    lv = 8 + index * 5
    for n, (x, y) in enumerate([(m.w - 4, 11), (4, 7), (m.w - 5, 3)]):
        if m.walkable(x, y):
            r = seeded(slug, n)
            m.event(f"allievo-{n}", "allenatore", x, y, sprite=world.next("walker", world.walkers), nome=f"Allievo di {leader}",
                    direzione="sinistra" if x > m.w // 2 else "destra", vista=4,
                    squadra=", ".join(f"{s}:{lv - 2}" for s in r.sample(typed(world, kind), 2)),
                    sfida=f"Per arrivare da {leader} devi passare da me!", sconfitta=r.choice(SCONFITTE), dopo=r.choice(DOPO),
                    ricompensa=lv * 60)
    team = ", ".join(f"{s}:{lv + (i == 2)}" for i, s in enumerate(typed(world, kind)[-3:]))
    flag = f"medaglia-{index}"
    m.event("capopalestra", "npc", m.w // 2, 2, sprite=f"gba-capopalestra-{index}", movimento="fermo", nome=f"Capopalestra {leader}",
            squadra=team, ricompensa=lv * 120, sconfitta=f"Il {badge} è tuo, te lo sei meritato.", script="\n".join([
                f"ritratto {world.portrait()}",
                f"se {flag}",
                f"  dici Il tipo {kind} ha ancora tanto da insegnarti. Torna quando vuoi.",
                "altrimenti",
                f"  dici Sono {leader}, capopalestra di tipo {kind}!",
                "  dici Vediamo se meriti il mio distintivo.",
                "  togli_immagine",
                "  allenatore",
                "  se esito=vinto",
                f"    flag {flag}",
                f"    dai_oggetto distintivo-{index}",
                "    dici Con questo distintivo ti avvicini alla Lega. Ne servono nove!",
                "  fine",
                "fine",
            ]))
    world.rug(m, rng, anchors)
    world.save_interior(m, slug, music="lotta")


def typed(world: World, kind):
    out = sorted((s for s in world.species if kind in world.species[s]["tipi"]), key=lambda s: sum(world.species[s]["base"].values()))
    return out if len(out) >= 3 else sorted(world.species)[:3]


def hideout(world: World, base, host):
    slug = f"rifugio-{base}"
    name = "Rifugio " + base.replace("-", " ").replace("fra i", "fra i").title().replace("Di ", "di ").replace("Nel ", "nel ").replace("Fra I", "fra i")
    m, rng, anchors = world.interior(slug, f"{host}", w=12, h=10, furnish=False, atlas_slug=base, name=name,
                                     extra=[f"{base}-alternativa", "arredi", "complementi"])
    m.events[0]["properties"] = [p if p["name"] != "arrivo" else {**p, "value": f"fuori-rifugio-{base}"} for p in m.events[0]["properties"]]
    # Pavimento alternato con il foglio "alternativa".
    for y in range(2, m.h - 1):
        for x in range(1, m.w - 1):
            if (x + y) % 2 == 0:
                m.set("ground", x, y, m.g(Atlas.B(rng.randrange(8)), "extra0"))
    for k, which in enumerate(("main", "extra0", "extra1", "extra2")):
        atlas = m.atlas if which == "main" else m.extra[int(which[-1])]
        cells = atlas.cells_of("O")
        if not cells:
            continue
        for _ in range(2):
            x = rng.randrange(1, m.w - 3)
            y = rng.choice([2, 2, 5])
            area = [(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)]
            if any(m.block[m.i(*c)] or m.taken[m.i(*c)] for c in area):
                continue
            m.put_cell(x, y, rng.choice(cells), which)
            if not world.room_ok(m, anchors[0]):
                for c in area:
                    m.block[m.i(*c)] = False
                    m.set("detail", *c, 0)
    keep = sorted(s for s in world.data["sprite"] if s.startswith(("deco-figurina", "deco-tessuto", "deco-baule", "deco-tavoletta")))
    for k in range(6):
        cell = m.safe_spot(anchors, area=(1, 2, m.w - 2, m.h - 2))
        if not cell:
            break
        sprite = world.next("rifugio", keep)
        label = sprite.replace("deco-", "").replace("-", " ")
        m.event(f"arredo-{k}", "npc", *cell, sprite=sprite, movimento="fisso", script=f"cartello Nel rifugio c'è: {label}.")
    if base == "capanna-fra-i-rami":
        cell = m.safe_spot(anchors, area=(1, 2, m.w - 2, m.h - 2))
        if cell:
            m.event("stella-arreda", "npc", *cell, sprite="posa-compagna-arreda", movimento="fisso",
                    script=f"dici {RIVALE}: Sto sistemando il mio rifugio segreto. Non dirlo a nessuno!")
    item = rng.choice(world.collect)
    cell = m.safe_spot(anchors, area=(1, 2, m.w - 2, m.h - 2))
    if cell:
        m.event("tesoro", "oggetto", *cell, oggetto=item, sprite=world.data["oggetti"][item].get("sprite"))
    world.save_interior(m, slug)


BUILDERS = {
    "laboratorio": laboratorio, "infermeria": infermeria, "emporio": shop_interior, "serra-commercio": serra,
    "pinacoteca": pinacoteca, "museo-marittimo": museo, "cupola": cupola, "torre-vigilata": torre_vigilata, "aula": aula,
    "officina-cicli": officina, "sala-sfide": sala_sfide, "laboratorio-sfide": sala_sfide, "sala-collegamenti": sala_collegamenti,
    "palco-gare": palco, "nave-interni": nave, "labirinto-interno": lambda w, s, h: boss_room(w, s, h, "lava"),
    "galleria": maze, "corridoio-tortuoso": maze, "palazzo": palazzo, "stanza-del-giardino": giardino, "furgone": furgone,
    "sala-giochi": sala_giochi, "sala-giochi-isolana": sala_giochi,
}


# ————————————————————————————————————————————————— collegamento con il Sentiero dei Lumi

def link_limelume():
    path = GAME / "tiled" / "sentiero-dei-lumi.tmj"
    data = json.loads(path.read_text(encoding="utf-8"))
    w, h = data["width"], data["height"]
    layers = {layer["name"]: layer for layer in data["layers"]}
    coll = layers["Collisioni"]["data"]
    detail = layers["Dettagli"]["data"]
    events = layers["Personaggi ed eventi"]["objects"]
    events[:] = [e for e in events if e["name"] not in ("varco-arcipelago", "dal-varco", "cartello-varco")]
    used = {(int(e["x"] // T), int((e["y"] - (T if e.get("gid") else 0)) // T)) for e in events}
    # Tessere che bloccano, lette dai tileset citati dalla mappa (ovunque si trovino).
    blocking = set()
    for ref in data["tilesets"]:
        if not ref.get("source"):
            continue
        tileset = json.loads((path.parent / ref["source"]).resolve().read_text(encoding="utf-8"))
        blocking |= {t["id"] + ref["firstgid"] for t in tileset.get("tiles", []) for p in t.get("properties", [])
                     if (p["name"] == "collisione" and p["value"]) or (p["name"] == "Elemento" and str(p["value"]).startswith(("fiume", "acqua")))}

    def free(x, y):
        k = y * w + x
        return 0 <= x < w and 0 <= y < h and not coll[k] and detail[k] not in blocking and \
            layers["Terreno"]["data"][k] not in blocking and (x, y) not in used

    candidates = sorted(((x, y) for y in range(1, h - 2) for x in range(1, w - 1) if free(x, y) and free(x, y + 1)),
                        key=lambda c: (abs(c[0] - 2) + abs(c[1] - 12), c))
    x, y = candidates[0]
    next_id = data.get("nextobjectid", 100)

    def obj(name, kind, cx, cy, props):
        nonlocal next_id
        next_id += 1
        return {"id": next_id, "name": name, "type": kind, "x": cx * T, "y": cy * T, "width": T, "height": T, "rotation": 0,
                "visible": True, "properties": [{"name": k, "type": "string", "value": v} for k, v in props.items()]}

    events.append(obj("varco-arcipelago", "warp", x, y, {"mappa": "esterni-comuni", "arrivo": "dal-limelume", "condizione": "starter"}))
    events.append(obj("dal-varco", "spawn", x, y + 1, {"direzione": "giu"}))
    sign = next(((sx, sy) for sx, sy in ((x + 1, y), (x - 1, y), (x + 1, y + 1)) if free(sx, sy)), None)
    if sign:
        events.append(obj("cartello-varco", "cartello", *sign, {
            "testo": "VARCO DELL'ARCIPELAGO|Oltre il varco: l'Arcipelago dei Lumi.|Serve una creatura per attraversarlo."}))
    data["nextobjectid"] = next_id + 1
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"  varco nel Sentiero dei Lumi in ({x}, {y})")
