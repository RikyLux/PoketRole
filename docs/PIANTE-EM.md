# Piante per le mappe Emerald

Una mappa EM si progetta come **pianta di classi**: un carattere per cella dice che cosa c'è (prato, sentiero, albero, acqua...). Il compilatore sceglie i metatile Emerald con i raccordi imparati dalle mappe di riferimento: bordi del sentiero, rive, chiome degli alberi a incastro, sporgenze e pareti di grotta. Chi progetta decide la disposizione. I tile non vanno scelti a mano.

## Procedura

La mappa ha una disposizione originale con l'aspetto delle mappe Emerald: stesse proporzioni, stesse forme e stessi raccordi. I riferimenti si studiano e non si copiano.

1. Elenca i riferimenti e scegline uno o due dello stesso ambiente (tabella «Banchi per ambiente» sotto):
   `python -B tools/gba-assets/pianta.py --riferimenti`
   Le immagini sono in `local-data/riferimenti-mappe/emerald/mappe/<slug>-e.webp`. Annota la larghezza dei tratti percorribili, la forma delle masse di alberi e rupi, la posizione delle porte e la quota di bordo chiuso.
2. Elenca gli edifici del secondario: `python -B tools/gba-assets/pianta.py --edifici petalburg`.
   Le immagini degli edifici sono in `local-data/catalogo-edifici/general-<secondario>.png` e `general.png`.
3. Scrivi la pianta JSON (formato sotto). Parti dal tragitto fra le uscite, poi metti edifici, masse di alberi o rupi, erba alta e dettagli, seguendo le regole di composizione più avanti.
4. Compila e guarda l'anteprima accanto all'immagine del riferimento:
   `python -B tools/gba-assets/pianta.py pianta.json --png anteprima.png --scala 2 --segni`
5. Leggi il rapporto stampato e correggi la pianta finché:
   - `isolati` è vuoto: tutte le porte e le uscite si raggiungono a piedi;
   - `problemi` è vuoto;
   - `qualita_raccordi` è almeno 0,97. I segni rossi nell'anteprima indicano raccordi mai visti nei riferimenti: di solito la causa è una forma troppo sottile o un accostamento insolito.
6. Confronta proporzioni e frammentazione con il riferimento:
   `python -B tools/gba-assets/valuta.py pianta.json --come route-102`

Per controllare il compilatore dopo una modifica a `sintesi.py` o a `classi-metatile.json`, ricostruisci un riferimento dalle sue classi: `python -B tools/gba-assets/pianta.py --prova route-113 --png prova.png`. Con una scelta corretta dei metatile, `tile_identici` è almeno 0,8 e la qualità dei raccordi almeno 0,96.

## Formato

```json
{
  "nome": "Borgo del Ginepro",
  "primario": "general",
  "secondario": "petalburg",
  "pianta": [
    "TTTTTTTT..TTTTTTTTTT",
    "TTTTTTTT..TTTTTTTTTT",
    "TT......::........TT"
  ],
  "edifici": [{"tipo": "petalburg-d", "x": 3, "y": 4, "nome": "casa-ovest"}],
  "uscite": [{"nome": "nord", "x": 8, "y": 0}]
}
```

`blocchi` è facoltativo: ogni voce ha `x`, `y` e `tile`, una matrice di ID di metatile (`-1` per le celle vuote), stampata tale e quale come un edificio. Le porte del blocco sono le sue celle con classe `D`.

Tutte le righe hanno la stessa lunghezza. `x` e `y` partono da 0 in alto a sinistra. Un edificio occupa il rettangolo del catalogo a partire da `x,y`. Nella pianta segna quelle celle con `H`: il compilatore le sostituisce con l'edificio. Una `H` senza edificio diventa prato e compare tra i problemi. Il rapporto elenca ogni porta con la cella `fuori`, cioè la cella sotto la porta, da tenere libera.

## Classi

| Car. | Classe | Note |
| --- | --- | --- |
| `.` | prato | terreno libero |
| `,` | erba alta | incontri |
| `c` | erba di cenere | incontri, banco `fallarbor` |
| `:` | sentiero | terra battuta, largo 2 o più |
| `s` | sabbia | spiagge, deserto |
| `p` | pavimento | lastricato di città |
| `g` | suolo | cenere, roccia vulcanica, roccia bianca (banchi `lavaridge`, `fallarbor`, `sootopolis`) |
| `t` | terra | orti e terriccio |
| `*` | fiori | calpestabili |
| `T` | albero | blocchi 2x2, blocca |
| `B` | bosco fitto | chioma singola, blocca, per masse compatte |
| `^` | rupe | roccia, montagna, falesia, blocca |
| `R` | scoglio | rocce in mare, blocca |
| `o` | masso | roccia singola, blocca |
| `v` `<` `>` | sporgenza | salto verso sud, ovest, est |
| `~` | acqua | navigabile |
| `w` | acqua bassa | calpestabile |
| `\|` | cascata | blocca |
| `#` | recinto o siepe | blocca |
| `S` | cartello | blocca |
| `=` | scala o ponte | calpestabile |
| `H` / `D` | edificio / porta | solo tramite `edifici` |
| `X` | ingresso | grotta o varco nella roccia |
| `_` | suolo di grotta | incontri in grotta |
| `W` | parete di grotta | blocca |

## Banchi per ambiente

| Ambiente | Secondario | Riferimenti utili |
| --- | --- | --- |
| Borgo, campagna, bosco | `petalburg`, `rustboro` | littleroot-town, oldale-town, route-101, route-102, petalburg-woods |
| Città | `rustboro`, `slateport`, `lilycove`, `mauville` | rustboro-city, slateport-city, mauville-city |
| Costa, isole | `dewford`, `mossdeep`, `pacifidlog` | dewford-town, route-105, route-124, mossdeep-city |
| Deserto | `mauville` | route-111 |
| Cenere | `fallarbor` | route-113, fallarbor-town |
| Vulcano, montagna | `lavaridge` | jagged-pass, mt-chimney, lavaridge-town |
| Fiume e alberi | `fortree` | route-119, route-120, fortree-city |
| Grotta | `cave` (anche `meteor_falls`, `rusturf_tunnel`) | granite-cave, rusturf-tunnel, meteor-falls-1f-1r |

## Come si compone una mappa in stile Emerald

Queste regole vengono dalle 95 piante di riferimento. Una pianta che le rispetta produce mappe coese.

**Bordo.** Chiudi i lati con 2 o 4 celle di alberi `T`, oppure di rupe, acqua o parete. Le uscite sono aperture larghe da 2 a 4 celle, allineate al tragitto principale. Nei riferimenti il bordo è chiuso per l'80-95%.

**Alberi.** Un albero occupa 2x2 celle e si dispone su una griglia di passo 2. Nelle masse di alberi usa larghezze e altezze pari e scala i contorni di 2 celle. Un albero isolato 2x2 funziona come punto di riferimento. Non lasciare file di alberi larghe 1. Il bosco fitto `B` va solo in masse compatte di almeno 3x3.

**Tragitto.** Il giocatore deve sempre vedere dove andare. Collega uscite e porte con un tragitto continuo, largo 2 o 3 celle. Nei percorsi di campagna il tragitto è spesso di prato, senza `:`. Il sentiero `:` serve in borghi, città e piste, sempre largo almeno 2, senza pezzi isolati.

**Erba alta.** Disponila in macchie compatte da 12 a 40 celle, per esempio rettangoli 4x3 o 6x4 con qualche gradino sui bordi. Copre il 10-23% dei percorsi di campagna. Lasciane almeno una aggirabile e mettine una sul tragitto obbligato. Niente celle sparse.

**Sporgenze.** Le sporgenze `v` sono linee orizzontali da 4 a 14 celle, con prato sopra e sotto. Le estremità toccano alberi, rupe o recinto, così il salto è a senso unico. Una sporgenza tra due alberi crea una scorciatoia di ritorno.

**Acqua.** Gli stagni sono rettangoli o L con lati dritti, spessi almeno 3 celle. I fiumi sono larghi almeno 3 celle. Il mare occupa grandi superfici, con isole di `s` e `.` e gruppi di `R`. Per attraversare un fiume usa un ponte `=` largo 1 o 2 celle.

**Edifici.** Usa solo quelli del catalogo del secondario o di `general`. La porta guarda a sud: davanti servono almeno 2 celle libere di `.` o `:`. Il sentiero arriva alla cella `fuori`. Metti un cartello `S` accanto alla porta, a una cella di distanza, o a un bivio. Fiori `*` a coppie o 2x2 vicino alle case. Recinti `#` in file dritte.

**Rupi e montagne.** Una rupe isolata in pianura (mesa) è una massa di `^` larga almeno 3 celle, con il bordo inferiore in tratti dritti di almeno 3 celle. In montagna le rupi sono invece pareti sottili, spesse 1 o 2 celle, che separano terrazze di suolo: non riempire grandi aree di `^`. Per salire usa una scala `=` larga 2 celle che attraversa la parete, oppure una rampa di suolo.

**Grotte.** Le pareti `W` sono spesse almeno 2 celle. I corridoi `_` sono larghi da 2 a 5 celle e si allargano in sale. Metti l'ingresso `X` in una cella di parete, con parete sopra e suolo sotto. Massi `o` e sporgenze `v` danno varietà. Riempi tutto ciò che non è percorribile con `W`.

**Densità.** Mantieni la scala dei riferimenti: niente grandi superfici vuote né mappe senza zone libere. Mediane per ambiente nei riferimenti:

| Ambiente | Prato | Erba alta | Alberi | Rocce | Acqua | Edifici | Bordo chiuso |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Borgo | 36% | 0% | 11% | 4% | 0% | 33% | 72% |
| Campagna | 33% | 10% | 39% | 1% | 6% | 3% | 83% |
| Bosco | 22% | 15% | 60% | 0% | 0% | 1% | 97% |
| Città | 15% | 0% | 14% | 3% | 13% | 21% | 86% |
| Fiume e ponti | 16% | 15% | 33% | 13% | 13% | 6% | 92% |
| Mare | 6% | 0% | 2% | 25% | 38% | 4% | 100% |
| Grotta | suolo 48% | – | – | pareti 41% | – | – | 42% |

## Ricette per ambiente

**Borgo** (`petalburg`, 20x20). Prato libero al 50-60%, case del catalogo a coppie con almeno 3 celle di prato fra l'una e l'altra, un edificio più grande in basso. Gli alberi sono gruppi 2x2 o 4x4 agli angoli e lungo due lati soltanto: gli altri lati restano aperti o diventano uscite larghe. Fiori `*` a coppie accanto alle porte, un cartello `S` davanti a ogni edificio.

**Percorso di cenere** (`fallarbor`, 60x20 o più). Suolo `g` dappertutto, macchie di erba di cenere `c` da 30-70 celle, masse di alberi `T` lungo i bordi nord e sud. In mezzo, due o tre mesa di `^` larghe 4-8 celle e alte 3-6, con un gradino sul bordo superiore, e qualche masso `o` singolo vicino alle rupi. Le sporgenze `v` sono linee di 6-12 celle che chiudono una terrazza.

**Montagna a terrazze** (`lavaridge`, 30x40 o simili). Il suolo `g` occupa circa metà della mappa, le rupi `^` un quarto. La salita è una serie di 4-6 terrazze orizzontali, alte 3-5 celle. Ogni terrazza è chiusa in basso da una parete `^` spessa 1-2 celle o da una fila di sporgenze `v` di 6-14 celle, con le estremità contro la parete. Le terrazze si collegano con scale `=` larghe 2 o con un varco di suolo largo 2-3 ai lati. Il bordo è di `^` spesso 2-4 celle, con qualche albero 2x2 `T` sulle terrazze. Una macchia di erba alta 4x3 sta su una terrazza, non sul tragitto obbligato.

**Isola e costa** (`dewford`). Il mare `~` copre i lati aperti per almeno 4 celle. La spiaggia `s` fa da raccordo fra mare e terra con una fascia di 2-4 celle. Il villaggio sta su un terreno di sentiero `:` o di prato, con alberi `B` in masse ai margini. Gruppi di scogli `R` in mare. Il molo non esiste come classe: usa un ponte `=` largo 2 che parte dalla spiaggia, oppure un piccolo promontorio di `s`.

**Grotta** (`cave`). Le pareti `W` sono spesse almeno 2 celle. I corridoi di `_` sono larghi 3-5 celle e si aprono in sale di 6x5 o più, con massi `o` sparsi e una o due sporgenze `v`.

## Esempio

Un borgo 20x20 con uscite a nord e a est, due case e un laboratorio:

```
TTTTTTTT..TTTTTTTTTT
TTTTTTTT..TTTTTTTTTT
TT......::........TT
TT......::........TT
TT.HHHHH::...HHHH.TT
TT.HHHHH::...HHHH.TT
TT.HHHHH::...HHHH.TT
TT.HHHHH::...HHHH.TT
TT.HHHHH::.......S..
TT..**.:::::::::::::
TT..**.::::::::::::.
TT.....::.......**TT
TT..HHHHHHH.....**TT
TT..HHHHHHH.....,,TT
TT..HHHHHHH....,,,TT
TT..HHHHHHH....,,,TT
TT..HHHHHHH.....,,TT
TT..**.....**.....TT
TTTTTTTTTTTTTTTTTTTT
TTTTTTTTTTTTTTTTTTTT
```

Edifici: `petalburg-d` in 3,4, `petalburg-a` in 13,4, `petalburg-f` in 4,12.

## Eventi e mondi da piante

Per costruire un intero mondo da piante usa [mondo_piante.py](../tools/gba-assets/mondo_piante.py) con un file che elenca le mappe e la partenza (esempio: [mondo-test2.json](../tools/gba-assets/mondo-test2.json)):

`python -B tools/gba-assets/mondo_piante.py tools/gba-assets/mondo-test2.json` controlla, e con `--write` scrive mappe, atlanti e `gioco.json` del mondo.

In questo caso la pianta ha tre campi in più.

- `uscite`: `{"verso": "<id mappa>", "x": .., "y": ..}` su una cella calpestabile del bordo. Il generatore crea il warp `verso-<id>` e l'arrivo `da-<id>` una cella più dentro. La mappa vicina deve avere l'uscita di ritorno.
- `eventi`: `{"tipo": .., "nome": .., "x": .., "y": .., ...}` con le proprietà di [GUIDA-AI.md](GUIDA-AI.md):
  - `npc`: `sprite` (id di `gioco.json` → `sprite`, per esempio `emerald-fisherman`), `direzione`, `movimento`, `script`;
  - `allenatore`: `nome`, `sprite`, `squadra` (`"emerald-zigzagoon:5,emerald-wurmple:6"`), `vista`, `direzione`, `sfida`, `sconfitta`, `ricompensa`;
  - `cartello` con `testo`, su una cella `S` della pianta (altrove il generatore posa un cartello);
  - `oggetto` e `nascosto` con `oggetto`; `creatura` con `specie` e `livello`;
  - `trigger` con `script` e `solo_una_volta`, per esempio sulla cella della porta di un centro: `dici Benvenuto!` / `cura` / `punto_cura` / `muovi_giocatore giu 1`;
  - `spawn` con `direzione`, per la partenza del mondo.
  Gli attori stanno su celle calpestabili, fuori dai tragitti stretti. Una porta senza evento diventa una porta chiusa.
- `incontri`: `{"tasso": 20, "erba": [{"specie": "emerald-zigzagoon", "min": 2, "max": 4, "peso": 40}]}`, con le chiavi `erba`, `grotta`, `acqua` e `pesca`. Usa solo specie presenti in `gioco.json` del mondo.
- `proprieta`: `musica`, `sfondo_lotta` (chiave di `gioco.json` → `sfondi`), `meteo` e `interno` (true per grotte ed edifici).

## Strumenti

- [pianta.py](../tools/gba-assets/pianta.py): compila, crea l'anteprima e scrive le mappe Tiled.
- [mondo_piante.py](../tools/gba-assets/mondo_piante.py): costruisce le mappe di un mondo con uscite, eventi e incontri.
- [sintesi.py](../tools/gba-assets/sintesi.py): sceglie i metatile in base al contesto.
- [classi-metatile.json](../tools/gba-assets/classi-metatile.json): classe di ogni metatile EM.
- [edifici.py](../tools/gba-assets/edifici.py): crea il catalogo `edifici-em.json`.
- [valuta.py](../tools/gba-assets/valuta.py): misura proporzioni, frammentazione e percorribilità.
- [riferimenti.py](../tools/gba-assets/riferimenti.py): decodifica le immagini di riferimento in `local-data`. Esegui `python -B tools/gba-assets/riferimenti.py` prima di usare il compilatore su una macchina nuova.
