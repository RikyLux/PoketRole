# Guida per l'AI · creare contenuti in PoketRole

Questa guida è per Claude e ChatGPT quando lavorano da **Chiedi all'AI** (pulsante **✦ AI** o tasto destro nell'editor). L'utente descrive e disegna cosa vuole, tu scrivi i file del progetto. Lavori nella radice del repository PoketRole. Il progetto di gioco è `assets/borgo-limelume`, a meno che il contesto non indichi un'altra cartella. Tutti i percorsi qui sotto sono relativi alla cartella del progetto.

## Prima di iniziare

- **Disegno allegato.** È un PNG in `local-data/schizzi-ai/`: aprilo e guardalo. Il messaggio riporta dimensioni, griglia, sfondo e legenda dei colori. Se lo sfondo è la mappa aperta, 16 px corrispondono a una cella e il pixel (0, 0) all'angolo in alto a sinistra. Allora il disegno è la modifica da fare sulla mappa.
- **Stile.** Pixel art originale in stile palmare a 32 bit. Usa tile da 16 × 16, personaggi da 16 × 24, contorni scuri e rampe di 3-4 colori. Non usare gradienti o grafica di giochi esistenti. Per gli sprite PNG ci sono gli esempi in `tools/pixel-art/` (Python + Pillow).
- **Dati in memoria.** L'editor carica tutto all'apertura. L'utente salva prima di aprire la chat e ricarica la pagina (F5) per vedere le tue modifiche. Se hai il controllo della pagina, ricaricala tu (`goto` sullo stesso indirizzo).
- **Modifiche mirate.** Tocca solo i file della richiesta. JSON e `.tmj` vanno scritti come JSON valido con indentazione di 2 spazi. Se la richiesta è ambigua, chiedi prima di creare mappe o immagini grandi.

## File del progetto

| Cosa | Dove |
| --- | --- |
| Database del gioco: mappe, sprite, animazioni, specie, mosse, oggetti, partenza | `gioco.json` (tipi in `apps/web/src/shared/data.ts`) |
| Mappe | `tiled/*.tmj` e `tiled/arcipelago/*.tmj`, formato JSON di Tiled (`apps/web/src/shared/tiled.ts`) |
| Tileset | `pacchetti/<pacchetto>/tileset/*.tsj`: atlanti come `pacchetti/limelume/tileset/limelume.tsj` e `interni.tsj`, `sprite.tsj` con un'immagine per tile |
| Sprite e immagini | `pacchetti/<pacchetto>/personaggi/…`, `creature/…`, `oggetti/…`, `effetti/…`, `immagini/…` |

La grafica è divisa in pacchetti (`docs/PACCHETTI-ASSET.md`). `pacchetti/limelume/` è la grafica originale del borgo. `pacchetti/arcipelago/` è generato da `tools/gba-assets/mondo.py`: non modificarlo a mano. I file nuovi vanno in `pacchetti/progetto/<tipo>/`, la cartella che usa anche la pagina Risorse.

## Mappe (`.tmj`)

- La mappa è nel formato JSON di Tiled, ortogonale, con `tilewidth` e `tileheight` a 16. In `tilesets` ci sono i riferimenti `{ "firstgid", "source": "../pacchetti/limelume/tileset/limelume.tsj" }`, relativi alla cartella della mappa. Una cella vale `firstgid + id locale` del tile, 0 se è vuota. I bit alti sono i flip di Tiled.
- **Livelli.** Il ruolo di un livello si legge dalla proprietà `ruolo` (`sotto`, `sopra`, `collisioni`) o dal nome. `Terreno` e `Dettagli` vanno sotto i personaggi. `Chiome e tetti` va sopra. Nel livello `Collisioni`, nascosto, ogni cella diversa da 0 blocca il passaggio. Gli eventi stanno in un `objectgroup` (`Personaggi ed eventi`). Copia la struttura da una mappa simile, per esempio `tiled/borgo-limelume.tmj` per l'esterno e `tiled/casa-riva.tmj` per un interno.
- **Proprietà della mappa:**
  - `nome`, `musica`, `mostra_nome` (bool) e `sfondo_lotta`, che è una chiave di `gioco.json` → `sfondi`.
  - `connessioni`: stringa JSON `[{"direzione":"est","mappa":"id","offset":0}]`. Aggiungi la connessione anche nella mappa vicina, nella direzione opposta.
  - `incontri`: stringa JSON `{"tasso":20,"erba":[{"specie":"muscorno","min":2,"max":4,"peso":40}]}`. Vale sulle tile con comportamento `erba-alta`.
  - `bordo`: `"x,y,w,h"`, il riquadro ripetuto fuori dalla mappa.
- **Tile.** Nei `.tsj` i tile hanno le proprietà `Elemento`, che descrive cosa sono (`prato-1`, `fiume-…`), e `comportamento` (`erba-alta`, `acqua`, `porta`, `sporgenza-giu|sinistra|destra`, `tappeto-uscita`). Le animazioni dei tile stanno in `tiles[].animation = [{ "tileid", "duration" }]`. Scegli i tile leggendo `Elemento` e confrontando le mappe esistenti.
- **Nuova mappa.** Crea `tiled/<id>.tmj`, con l'id in minuscolo e trattini, e aggiungi il percorso in `gioco.json` → `mappe`. Aggiorna `nextlayerid` e `nextobjectid`. Collegala con warp o connessioni.
- **Generatore dello studio.** Lo studio ha anche **Genera mappa**, che trasforma il disegno in tile senza chat (`apps/web/src/editor/genera-mappa.ts`). Riconosce i tile dall'`Elemento`: `prato-N`, `erba-alta-N`, `fiume-<direzioni>` e `sentiero-<direzioni>` per i raccordi (le direzioni sono i lati in cui il terreno continua), `albero-<tipo>-<colonna>-<riga>`, `casa-<nome>-<colonna>-<riga>`, `ponte-<colonna>-<riga>` e `staccionata-start|middle|end`. Se l'utente ti chiede di rifinire una mappa generata, non ripartire da zero: aggiungi warp alle porte delle case, cartelli, incontri, connessioni e i dettagli che il generatore non fa (fiori, rialzi, bordo).
- **Ponti.** Un tile con `Elemento` `ponte-…` sopra l'acqua ha il comportamento `ponte` e rende la cella calpestabile.
- **Richieste di mappa allo studio AI.** Il [prompt con esempi di progettazione](PROMPT-MAPPE.md) accompagna il testo e lo schizzo quando apri la chat o copi una richiesta dalla scheda Mappa.

## Eventi (oggetti del livello eventi)

Ogni oggetto ha `id` (da `nextobjectid`, poi incrementa), `name`, `type`, `x`, `y`, `width`, `height` e `properties` (`[{ "name", "type": "string|int|bool", "value" }]`).

- **Posizione.** Un oggetto senza `gid` ha `x = cella_x × 16` e `y = cella_y × 16`, ed è 16 × 16. Un oggetto con sprite (`gid` di un tile di `sprite.tsj`) ha `x = cella_x × 16 + (16 − width) / 2` e `y = (cella_y + 1) × 16`, perché l'origine è in basso.
- **Tipi e proprietà:**
  - `npc`: `direzione` (su/giu/sinistra/destra), `movimento` (`fermo`, `gira`, `vaga` con `raggio`), `script`, `condizione` (espressione come quelle di `se`: l'evento compare solo se è vera), `sprite` (id in `gioco.json` → `sprite`, in alternativa al `gid`).
  - `allenatore`: `nome`, `squadra` (`"specie:livello,specie:livello"`), `vista` (celle), `sfida`, `sconfitta`, `ricompensa`, `direzione`.
  - `oggetto` e `nascosto`: `oggetto`, cioè l'id di `gioco.json` → `oggetti`.
  - `creatura`: `specie`, `livello`.
  - `cartello`: `testo`, con le pagine separate da `|`.
  - `trigger`: `script`, `solo_una_volta` (bool). Si attiva quando ci si cammina sopra.
  - `warp`: `mappa`, cioè l'id della mappa di destinazione, e `arrivo`, cioè il nome di uno `spawn` in quella mappa. Crea sempre anche il ritorno.
  - `spawn`: `direzione`. È il punto d'arrivo per warp, teletrasporti e partenza.
- **Script.** C'è un comando per riga, e `#` inizia un commento. La sintassi completa e la validazione sono in `apps/web/src/shared/script-syntax.ts`.

  ```
  se !regalo_pescatore
    dici Ciao {GIOCATORE}! Tieni, ti servirà.
    dai_oggetto pozione 2
    flag regalo_pescatore
  altrimenti
    dici Buona pesca!
  fine
  ```

  I comandi sono questi:
  - Dialoghi: `dici`, `cartello`, `chiedi` (poi `se risposta`).
  - Condizioni: `se <flag | !flag | risposta | ha_creature | oggetto:id | creatura:id | esito=vinto | soldi>=100>`, `altrimenti`, `fine`.
  - Flag: `flag`, `togli_flag`.
  - Oggetti e soldi: `dai_oggetto id n`, `prendi_oggetto`, `soldi n`.
  - Creature e lotte: `dai_creatura specie liv`, `scegli_creatura liv specie…`, `lotta specie liv`, `allenatore`, `cura`, `punto_cura`.
  - Eventi in scena: `nascondi [evento]`, `mostra evento`, `guarda`, `gira dir`, `gira_giocatore dir`, `muovi dir n`, `muovi_giocatore dir n`.
  - Spostamenti e attese: `teletrasporta mappa spawn`, `attendi fotogrammi`.
  - Audio: `suono`, `musica`.
  - Immagini: `immagine file.png`, `ritratto file.png`, `togli_immagine`.
  - Altro: `negozio oggetto…` (al massimo 7 voci), `esci`.

## Sprite

- **Registrazione.** Ogni sprite va in `gioco.json` → `sprite`: `"id": { "immagine": "pacchetti/progetto/personaggi/id.png", "larghezza": 16, "altezza": 24, "camminata": true }`.
- **Personaggi.** Il foglio da camminata misura 3 × 4 celle da 16 × 24 (48 × 96 px). Le colonne sono: fermo, passo 1, passo 2. Le righe, dall'alto, sono: giù, sinistra, destra, su. Lo sfondo è trasparente.
- **Sprite animati.** Si dichiarano con `fotogrammi` (striscia orizzontale, o verticale con `verticale: true`) e `durata` in ms.
- **Sprite sulla mappa.** Perché lo sprite compaia nell'editor, aggiungi a `pacchetti/limelume/tileset/sprite.tsj` un tile con `image` (la posa ferma, per esempio `../../progetto/personaggi/id-fermo.png`), `imagewidth`, `imageheight` e la proprietà `ID` uguale all'id. Aggiorna `tilecount`. L'evento usa `gid = firstgid di sprite.tsj nella mappa + id del tile`.
- **Creature.** Le specie usano `fronte` e `retro` (48 × 48 o 64 × 64) e `mappa` (16 × 16) in `gioco.json` → `specie`.

## Animazioni

- **Effetti a fotogrammi.** Vanno in `gioco.json` → `animazioni`: `"id": { "immagine": "pacchetti/progetto/effetti/…png", "larghezza": 32, "altezza": 32, "durata": 80, "ciclo": false, "fotogrammi": [0,1,2], "durate": [80,80,120] }`. Le celle si leggono da sinistra a destra e dall'alto in basso; `fotogrammi` e `durate` sono facoltativi. Una mossa la usa con `mosse.<id>.animazione`.
- **Tile animate** (acqua, fiori…): metti i fotogrammi nell'atlante del tileset e aggiungi `animation` al tile base nel `.tsj`.

## Verifica

1. Ogni JSON e `.tmj` modificato si deve rileggere senza errori, e ogni id citato deve esistere: mappe, spawn, sprite, specie, oggetti. `python tools/pacchetti/verifica.py` segnala immagini, tileset e collegamenti mancanti.
2. Esegui `npm run typecheck` e `npm test` se hai toccato il codice. Per i soli dati basta controllare il JSON.
3. Riassumi all'utente quali file hai creato o modificato e cosa deve guardare dopo aver ricaricato: mappa, cella, evento.
