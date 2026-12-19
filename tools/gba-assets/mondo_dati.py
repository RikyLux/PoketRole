"""Dati testuali per mondo.py: nomi, tipi, oggetti e frasi dei personaggi.

Tutti i nomi sono originali e in italiano. I nomi dei file in gba-source/oggetti/strumenti
sono rimasti quelli del catalogo; qui ricevono un nome di gioco neutro.
"""

# Parola che compone il nome di una creatura → tipo.
TIPO_PAROLA = {
    "arco": "Psico", "aria": "Volante", "aurora": "Psico", "bora": "Volante", "bosco": "Erba",
    "brio": "Normale", "bruma": "Ghiaccio", "calma": "Normale", "cavo": "Acciaio", "corteccia": "Coleottero",
    "cresta": "Drago", "drusa": "Roccia", "edera": "Erba", "falda": "Terra", "filo": "Coleottero",
    "folgore": "Elettro", "fronda": "Erba", "ghianda": "Coleottero", "giravento": "Volante", "gorgo": "Acqua",
    "lago": "Acqua", "lume": "Fuoco", "luna": "Spettro", "marea": "Acqua", "muschio": "Erba",
    "neve": "Ghiaccio", "nuvola": "Volante", "onda": "Acqua", "piana": "Terra", "piuma": "Volante",
    "prisma": "Psico", "quarzo": "Roccia", "radura": "Erba", "ramo": "Coleottero", "riva": "Acqua",
    "rugiada": "Veleno", "sabbia": "Terra", "sali": "Acciaio", "sasso": "Roccia", "scintilla": "Elettro",
    "scisto": "Buio", "sorgo": "Lotta", "spora": "Veleno", "tufo": "Fuoco", "vela": "Drago",
    "velia": "Buio", "vello": "Lotta", "ventre": "Normale",
}

DESCRIZIONE_PAROLA = {
    "arco": "piega la luce in archi colorati", "aria": "si lascia portare dalle correnti d'aria",
    "aurora": "si sveglia solo alle prime luci", "bora": "sfreccia nelle raffiche gelide",
    "bosco": "si nasconde tra i tronchi", "brio": "non sta fermo un secondo", "bruma": "si avvolge nella nebbia",
    "calma": "respira lento e non si agita mai", "cavo": "vive nelle cavità metalliche",
    "corteccia": "ha una scorza dura come il legno", "cresta": "sfoggia una cresta fiammante",
    "drusa": "colleziona cristalli nel guscio", "edera": "si arrampica su ogni muro",
    "falda": "scava fino alle acque sotterranee", "filo": "tesse fili sottilissimi",
    "folgore": "accumula scariche nel pelo", "fronda": "agita fronde come ventagli",
    "ghianda": "nasconde provviste ovunque", "giravento": "ruota su se stesso come una girandola",
    "gorgo": "crea piccoli mulinelli", "lago": "riposa sulle acque ferme", "lume": "brilla come una lanterna",
    "luna": "compare nelle notti di luna", "marea": "segue il ritmo delle maree", "muschio": "si copre di muschio soffice",
    "neve": "lascia una scia di brina", "nuvola": "fluttua leggero come una nuvola", "onda": "cavalca le onde",
    "piana": "corre nelle pianure aperte", "piuma": "perde piume luminose", "prisma": "scompone la luce",
    "quarzo": "risuona come un cristallo", "radura": "ama le radure soleggiate", "ramo": "si mimetizza tra i rami",
    "riva": "pattuglia le rive", "rugiada": "beve la rugiada del mattino", "sabbia": "si sotterra nella sabbia",
    "sali": "si nutre di sali minerali", "sasso": "sembra un sasso qualunque", "scintilla": "sprizza scintille",
    "scisto": "si sfalda in lamine scure", "sorgo": "ha muscoli forti come steli di sorgo",
    "spora": "sparge spore pungenti", "tufo": "ribolle come roccia vulcanica", "vela": "spiega le pinne come vele",
    "velia": "si muove senza fare rumore", "vello": "ha un vello folto e ruvido", "ventre": "ha un appetito infinito",
}

# Radici e modificatori per i nomi delle mosse generate.
RADICI_MOSSE = {
    "Normale": ["Spinta", "Carica", "Urto", "Morso", "Schianto", "Rimbalzo", "Graffio", "Zuccata"],
    "Fuoco": ["Vampa", "Brace", "Falò", "Fiammata", "Rogo", "Tizzone", "Fornace", "Scottata"],
    "Acqua": ["Spruzzo", "Getto", "Cascata", "Risacca", "Zampillo", "Ondata", "Mareggiata", "Gorgo"],
    "Elettro": ["Scossa", "Saetta", "Lampo", "Arco Voltaico", "Tuono", "Corrente", "Fulmine", "Scarica"],
    "Erba": ["Germoglio", "Liana", "Polline", "Spina", "Radice", "Frusta", "Fogliame", "Seme"],
    "Ghiaccio": ["Brina", "Gelata", "Ghiacciolo", "Grandine", "Bufera", "Cristallo", "Galaverna", "Neviera"],
    "Lotta": ["Pugno", "Calcio", "Presa", "Gomitata", "Ginocchiata", "Leva", "Sgambetto", "Montante"],
    "Veleno": ["Aculeo", "Miasmi", "Fango", "Puntura", "Linfa", "Nube", "Tossina", "Bava"],
    "Terra": ["Zolla", "Scavo", "Frana", "Sisma", "Polverone", "Argilla", "Crepa", "Smottamento"],
    "Volante": ["Folata", "Picchiata", "Planata", "Turbine", "Becco", "Ala", "Corrente", "Raffica"],
    "Psico": ["Visione", "Pensiero", "Onda Mentale", "Riflesso", "Eco", "Miraggio", "Presagio", "Sogno"],
    "Coleottero": ["Ronzio", "Chela", "Bozzolo", "Pungiglione", "Sciame", "Antenna", "Elitra", "Tela"],
    "Roccia": ["Sasso", "Macigno", "Scheggia", "Ciottolo", "Valanga", "Pietrisco", "Masso", "Lastra"],
    "Spettro": ["Ombra", "Sussurro", "Brivido", "Spirito", "Fuoco Fatuo", "Lamento", "Velo", "Eclissi"],
    "Drago": ["Artiglio", "Ruggito", "Coda", "Squama", "Furia", "Zanna", "Soffio", "Cometa"],
    "Buio": ["Agguato", "Inganno", "Tenebra", "Morsa", "Scippo", "Notte", "Beffa", "Raggiro"],
    "Acciaio": ["Lama", "Bullone", "Corazza", "Ingranaggio", "Rivetto", "Maglio", "Lamiera", "Pistone"],
}
MODIFICATORI = ["", "Rapida", "Doppia", "Furiosa", "Lunga", "Sottile", "Gemella", "Antica", "Nascosta", "Lucente"]

STATO_PER_TIPO = {"Fuoco": "sco", "Elettro": "par", "Veleno": "vel", "Ghiaccio": "gel", "Psico": "son", "Erba": "son"}

# Oggetti da gba-source/oggetti/strumenti: file → (id, nome, tipo, valore, prezzo, descrizione).
STRUMENTI = {
    "potion": ("tonico", "Tonico", "cura", 20, 200, "Una bevanda d'erbe che ripristina 20 PS."),
    "large-potion": ("gran-tonico", "Gran tonico", "cura", 60, 700, "Un tonico concentrato: ripristina 60 PS."),
    "berry-juice": ("succo-di-bacche", "Succo di bacche", "cura", 30, 300, "Succo appena spremuto: ripristina 30 PS."),
    "fresh-water": ("acqua-fresca", "Acqua fresca", "cura", 40, 350, "Acqua di sorgente: ripristina 40 PS."),
    "soda-pop": ("gassosa", "Gassosa", "cura", 50, 450, "Frizzante e dolce: ripristina 50 PS."),
    "lemonade": ("limonata", "Limonata", "cura", 70, 600, "Aspra e rinfrescante: ripristina 70 PS."),
    "moomoo-milk": ("latte-di-malga", "Latte di malga", "cura", 100, 900, "Latte cremoso di montagna: ripristina 100 PS."),
    "lava-cookie": ("biscotto-vulcanico", "Biscotto vulcanico", "stato", None, 250, "Un biscotto croccante che cura ogni stato alterato."),
    "energy-root": ("radice-tonica", "Radice tonica", "cura", 120, 800, "Una radice amarissima ma potente: ripristina 120 PS."),
    "tea": ("tisana", "Tisana", "cura", 25, 200, "Una tisana calda: ripristina 25 PS."),
    "antidote": ("antitossico", "Antitossico", "stato", None, 100, "Cura gli stati alterati."),
    "full-heal": ("cura-totale", "Cura totale", "stato", None, 600, "Cura qualsiasi stato alterato."),
    "status-heal": ("balsamo", "Balsamo", "stato", None, 300, "Un balsamo che cura gli stati alterati."),
    "in-battle-herb": ("erba-sveglia", "Erba sveglia", "stato", None, 200, "Un'erba pungente che rimette in sesto."),
    "revive": ("ravviva", "Ravviva", "rianima", None, 1500, "Rianima una creatura esausta con metà dei PS."),
    "max-revive": ("gran-ravviva", "Gran ravviva", "rianima", None, 3000, "Rianima una creatura esausta."),
    "revival-herb": ("erba-rinascita", "Erba rinascita", "rianima", None, 2000, "Un'erba rara che rianima una creatura esausta."),
    "sacred-ash": ("cenere-sacra", "Cenere sacra", "rianima", None, 4000, "Cenere tiepida dalle virtù misteriose."),
    "ether": ("essenza", "Essenza", "cura", 35, 400, "Un'essenza profumata: ripristina 35 PS."),
    "pp-up": ("essenza-forte", "Essenza forte", "cura", 80, 800, "Essenza distillata: ripristina 80 PS."),
    "pp-max": ("essenza-pura", "Essenza pura", "cura", 150, 1500, "Essenza purissima: ripristina 150 PS."),
    "hp-up": ("vitalina", "Vitalina", "cura", 90, 1000, "Integratore vitale: ripristina 90 PS."),
    "vitamin": ("ricostituente", "Ricostituente", "cura", 45, 500, "Ricostituente in gocce: ripristina 45 PS."),
    "rare-candy": ("caramella-d-oro", "Caramella d'oro", "cura", 200, 4800, "Una caramella preziosa: ripristina 200 PS."),
    "leftovers": ("avanzi", "Avanzi", "cura", 15, 100, "Avanzi di un pranzo al sacco: ripristinano 15 PS."),
    "big-mushroom": ("fungo-grande", "Fungo grande", "cura", 50, 500, "Un fungo enorme e nutriente."),
    "tiny-mushroom": ("funghetto", "Funghetto", "cura", 15, 150, "Un funghetto saporito."),
    "repel": ("spray-quiete", "Spray quiete", "chiave", None, 350, "Un profumo che le creature selvatiche non amano."),
    "escape-rope": ("corda-di-risalita", "Corda di risalita", "chiave", None, 550, "Una corda robusta per le grotte."),
    "smoke-ball": ("fumogeno", "Fumogeno", "chiave", None, 300, "Una pallina che sprigiona fumo."),
}
# Gli altri strumenti diventano oggetti da collezione (non usabili in lotta), con nomi originali.
COLLEZIONE = {
    "amulet-coin": "Moneta portafortuna", "aurora-ticket": "Biglietto dell'aurora", "basement-key": "Chiave della cantina",
    "battle-stat-item": "Amuleto da lotta", "bead-mail": "Lettera di perline", "berry-pouch": "Borsello per frutti",
    "big-pearl": "Perla grande", "bike-voucher": "Buono bicicletta", "black-belt": "Cintura scura",
    "black-glasses": "Occhiali scuri", "bright-powder": "Polvere lucente", "card-key": "Tessera magnetica",
    "charcoal": "Carbonella", "choice-band": "Fascia della scelta", "claw-fossil": "Fossile artiglio",
    "cleanse-tag": "Talismano puro", "coin-case": "Portagettoni", "contest-pass": "Pass delle gare",
    "deep-sea-scale": "Scaglia abissale", "deep-sea-tooth": "Dente abissale", "devon-goods": "Pacco d'officina",
    "devon-scope": "Cannocchiale d'officina", "dome-fossil": "Fossile a cupola", "dragon-fang": "Zanna ancestrale",
    "dragon-scale": "Squama ancestrale", "dream-mail": "Lettera dei sogni", "eon-ticket": "Biglietto dell'eone",
    "everstone": "Pietra immutabile", "exp-share": "Condividi-esperienza", "fab-mail": "Lettera elegante",
    "fame-checker": "Taccuino dei famosi", "fire-stone": "Pietra di brace", "fluffy-tail": "Coda soffice",
    "flute": "Flauto", "focus-band": "Fascia della concentrazione", "gem": "Gemma", "glitter-mail": "Lettera scintillante",
    "go-goggles": "Occhialoni", "gold-teeth": "Dentiera d'oro", "good-rod": "Canna buona", "harbor-mail": "Lettera del porto",
    "hard-stone": "Pietra dura", "heart-scale": "Scaglia a cuore", "helix-fossil": "Fossile a spirale",
    "hm": "Disco dei sentieri", "itemfinder": "Cercaoggetti", "kings-rock": "Roccia regale", "lax-incense": "Incenso pigro",
    "leaf-stone": "Pietra di foglia", "letter": "Lettera", "lift-key": "Chiave dell'ascensore", "light-ball": "Sfera di luce",
    "lucky-egg": "Uovo fortunato", "lucky-punch": "Guantone fortunato", "macho-brace": "Cavigliera pesante",
    "magma-emblem": "Emblema della lava", "magnet": "Calamita", "mech-mail": "Lettera meccanica",
    "metal-coat": "Rivestimento metallico", "metal-powder": "Polvere metallica", "meteorite": "Meteorite",
    "miracle-seed": "Seme prodigioso", "moon-stone": "Pietra di luna", "mystic-ticket": "Biglietto mistico",
    "mystic-water": "Acqua mistica", "never-melt-ice": "Ghiaccio perenne", "nugget": "Pepita",
    "oaks-parcel": "Pacco del professore", "old-amber": "Ambra antica", "old-rod": "Canna vecchia",
    "old-sea-map": "Vecchia carta nautica", "orange-mail": "Lettera arancio", "orb": "Sfera antica", "pearl": "Perla",
    "poison-barb": "Spina velenosa", "poke-doll": "Pupazzo", "poke-flute": "Flauto del risveglio",
    "pokeblock-case": "Scatola delle merende", "powder-jar": "Barattolo di polveri", "powder": "Polvere",
    "question-mark": "Oggetto misterioso", "quick-claw": "Artiglio rapido", "rainbow-pass": "Pass arcobaleno",
    "retro-mail": "Lettera d'epoca", "return-to-field-arrow": "Freccia di ritorno", "room1-key": "Chiave cabina 1",
    "room2-key": "Chiave cabina 2", "room4-key": "Chiave cabina 4", "room6-key": "Chiave cabina 6",
    "root-fossil": "Fossile radice", "scanner": "Scanner", "scarf": "Sciarpa", "scope-lens": "Lente di mira",
    "sea-incense": "Incenso marino", "secret-key": "Chiave segreta", "shadow-mail": "Lettera d'ombra", "shard": "Frammento",
    "sharp-beak": "Becco aguzzo", "shell-bell": "Campanella di conchiglia", "shoal-shell": "Conchiglia delle secche",
    "silk-scarf": "Foulard di seta", "silph-scope": "Visore spettrale", "silver-powder": "Polvere argentata",
    "soft-sand": "Sabbia soffice", "soot-sack": "Sacco per la fuliggine", "soothe-bell": "Campanella calmante",
    "soul-dew": "Rugiada dell'anima", "spell-tag": "Talismano d'ombra", "ss-ticket": "Biglietto del traghetto",
    "star-piece": "Frammento di stella", "stardust": "Polvere di stelle", "stick": "Bastoncino",
    "storage-key": "Chiave del magazzino", "sun-stone": "Pietra del sole", "super-rod": "Super canna",
    "teachy-tv": "Televisore didattico", "thick-club": "Clava pesante", "thunder-stone": "Pietra del tuono",
    "tm-case": "Astuccio dei dischi", "tm": "Disco delle tecniche", "town-map": "Mappa della regione",
    "tri-pass": "Pass delle tre isole", "tropic-mail": "Lettera tropicale", "twisted-spoon": "Cucchiaio piegato",
    "up-grade": "Aggiornamento", "vs-seeker": "Cercasfide", "wailmer-pail": "Annaffiatoio",
    "water-stone": "Pietra d'acqua", "wave-mail": "Lettera delle onde", "wood-mail": "Lettera di legno",
}

CAPSULE = {
    "ambra": ("Capsula ambra", 1.5, 600), "bosco": ("Capsula bosco", 1.8, 900), "clessidra": ("Capsula clessidra", 2.0, 1000),
    "eco": ("Capsula eco", 1.3, 400), "marea": ("Capsula marea", 1.8, 900), "ossidiana": ("Capsula ossidiana", 2.5, 1800),
    "perla": ("Capsula perla", 1.2, 300), "radice": ("Capsula radice", 1.6, 700), "sorgente": ("Capsula sorgente", 2.0, 1200),
    "trama": ("Capsula trama", 1.7, 800), "viaggio": ("Capsula viaggio", 1.4, 500), "zenit": ("Capsula zenit", 3.0, 3000),
}

# Nome e carattere dei luoghi esterni.
LUOGHI = {
    "esterni-comuni": ("Prati Comuni", "citta"), "piazzale-est": ("Piazzale Est", "citta"),
    "piazzale-ovest": ("Piazzale Ovest", "citta"), "banchina-insulare": ("Banchina Insulare", "citta"),
    "borgo-dei-cedri": ("Borgo dei Cedri", "citta"), "borgo-della-cenere": ("Borgo della Cenere", "citta"),
    "borgo-osservatorio": ("Borgo Osservatorio", "citta"), "borgo-sospeso": ("Borgo Sospeso", "citta"),
    "borgo-sulle-zattere": ("Borgo sulle Zattere", "citta"), "cascate-carsiche": ("Cascate Carsiche", "selva"),
    "citta-costiera": ("Città Costiera", "citta"), "citta-del-mercato": ("Città del Mercato", "citta"),
    "citta-nel-cratere": ("Città nel Cratere", "citta"), "citta-pietra-rossa": ("Città Pietrarossa", "citta"),
    "citta-reticolare": ("Città Reticolare", "citta"), "grotta-d-ingresso": ("Grotta d'Ingresso", "grotta"),
    "piramide": ("Piramide Antica", "grotta"), "porto-dell-isola": ("Porto dell'Isola", "citta"),
    "scoglio-remoto": ("Scoglio Remoto", "selva"), "sorgenti-calde": ("Sorgenti Calde", "selva"),
    "torre-del-miraggio": ("Torre del Miraggio", "grotta"), "vivaio": ("Vivaio delle Serre", "citta"),
    "distretto-competizioni": ("Distretto delle Gare", "citta"), "ville-rocce-bianche": ("Ville di Roccia Bianca", "citta"),
    "arena-erba": ("Percorso dei Prati", "percorso"), "arena-campagna": ("Percorso Campestre", "percorso"),
    "arena-muschi": ("Sentiero dei Muschi", "percorso"), "arena-sabbia": ("Dune Assolate", "percorso"),
    "arena-riva": ("Lungoriva", "percorso"), "arena-neve": ("Valico Nevoso", "percorso"),
    "arena-buia": ("Bosco Buio", "percorso"), "arena-galleria": ("Passo della Galleria", "percorso"),
    "arena-onde": ("Scogliera delle Onde", "percorso"), "arena-sottacqua": ("Laguna Sommersa", "percorso"),
    "arena-tavolato": ("Altopiano del Tavolato", "percorso"), "arena-interna": ("Conca Interna", "percorso"),
    "fondale": ("Fondale Marino", "selva"),
}

INTERNI = {
    "aula": "Aula della Scuola", "casa-esploratore": "Casa dell'Esploratore", "casa-eventi": "Casa delle Feste",
    "casa-scogliera": "Casa sulla Scogliera", "corridoio-tortuoso": "Corridoio Tortuoso", "cupola": "Cupola delle Stelle",
    "edifici-condivisi": "Casa Condivisa", "edifici-modulari": "Casa Modulare", "emporio": "Emporio",
    "fondale": "Fondale Marino", "furgone": "Furgone dei Traslochi", "galleria": "Galleria Sotterranea",
    "infermeria": "Infermeria", "labirinto-interno": "Labirinto", "laboratorio-sfide": "Laboratorio delle Sfide",
    "laboratorio": "Laboratorio del Professore", "museo-marittimo": "Museo Marittimo", "nave-interni": "Nave da Crociera",
    "officina-cicli": "Officina dei Cicli", "palazzo": "Palazzo della Lega", "palco-gare": "Palco delle Gare",
    "pinacoteca": "Pinacoteca", "sala-accoglienza": "Sala d'Accoglienza", "sala-associazione": "Sede dell'Associazione",
    "sala-collegamenti": "Sala dei Collegamenti", "sala-giochi-isolana": "Sala Giochi dell'Isola", "sala-giochi": "Sala Giochi",
    "sala-risultati": "Sala dei Risultati", "sala-sfide": "Sala delle Sfide", "serra-commercio": "Serra del Commercio",
    "stanza-del-giardino": "Stanza del Giardino", "struttura-di-servizio": "Centro Servizi", "torre-vigilata": "Torre Vigilata",
    "palestra-binaria": "Palestra Binaria", "palestra-del-borgo": "Palestra del Borgo",
    "palestra-delle-correnti": "Palestra delle Correnti", "palestra-elettrica": "Palestra Elettrica",
    "palestra-litorale": "Palestra Litorale", "palestra-minerale": "Palestra Minerale",
    "palestra-tra-i-rami": "Palestra tra i Rami", "palestra-vapore": "Palestra del Vapore", "tenda-duelli": "Tenda dei Duelli",
}

PALESTRE = [  # (tileset, tipo, nome del capopalestra, distintivo)
    ("palestra-del-borgo", "Erba", "Selva", "Distintivo Germoglio"),
    ("palestra-tra-i-rami", "Coleottero", "Ronda", "Distintivo Elitra"),
    ("palestra-minerale", "Roccia", "Basalto", "Distintivo Ciottolo"),
    ("palestra-litorale", "Acqua", "Marina", "Distintivo Risacca"),
    ("palestra-vapore", "Fuoco", "Brace", "Distintivo Caldaia"),
    ("palestra-elettrica", "Elettro", "Volta", "Distintivo Scintilla"),
    ("palestra-delle-correnti", "Volante", "Zefiro", "Distintivo Corrente"),
    ("palestra-binaria", "Acciaio", "Ferro", "Distintivo Binario"),
    ("tenda-duelli", "Lotta", "Tempra", "Distintivo Pugno"),
]

FRASI = [
    "Hai visto quante creature diverse vivono da queste parti?",
    "Dicono che nell'erba alta si nascondano creature rarissime.",
    "Quando piove, le pozzanghere luccicano come specchi.",
    "Mi piace passeggiare qui al tramonto.",
    "Hai già provato a seguire le impronte sul sentiero?",
    "Le piante del posto danno frutti buonissimi, se aspetti che crescano.",
    "Da bambino volevo diventare capopalestra. Poi ho scoperto i dolci.",
    "Le capsule più rare si trovano negli angoli più nascosti.",
    "Ogni zona ha il suo colore. Guarda bene il terreno!",
    "Il vento oggi porta odore di mare.",
    "Le mie creature si annoiano se non le porto a spasso.",
    "Ho sentito parlare di una lega che accetta solo chi ha nove distintivi.",
    "Quei tipi con la divisa strana mi mettono a disagio.",
    "Se ti senti stanco, cerca un'infermiera: curano gratis!",
    "Questa città cambia ogni volta che ci torno.",
    "Ho perso la mia lettera da qualche parte… Non l'hai vista?",
    "Le creature di tipo Acqua adorano le giornate di sole. Strano, no?",
    "Un giorno partirò anch'io per un lungo viaggio.",
    "Correre tenendo premuto il tasto B è comodissimo!",
    "Gli artisti della pinacoteca dipingono i paesaggi di tutta la regione.",
    "Mi alleno qui ogni mattina. È il posto più tranquillo che conosca.",
    "La sera le lanterne del porto si accendono tutte insieme.",
    "Ho una collezione di figurine di creature. Ne manca ancora qualcuna!",
    "Hai fame? Io sempre.",
]

SFIDE = [
    "Ehi! Ci siamo guardati: adesso si lotta!",
    "Le mie creature fremono. Pronto a un incontro?",
    "Non passerai senza una lotta!",
    "Mi alleno da settimane per questo momento!",
    "Fammi vedere di cosa sei capace!",
    "Una sfida al volo? Non dico mai di no!",
    "Ho studiato ogni mossa. Ora tocca a te!",
]
SCONFITTE = [
    "Non ci posso credere…", "Sei davvero forte!", "Mi serve altro allenamento.", "Che lotta! Complimenti.",
    "Le mie creature hanno dato tutto.", "Va bene, va bene, hai vinto tu.",
]
DOPO = [
    "Torna quando vuoi per una rivincita.", "Continuerò ad allenarmi.", "Mi hai insegnato qualcosa oggi.",
    "Le creature di questa zona sono forti, sta' attento.", "Un giorno ti batterò!",
]
