# Borgo Limelume

Asset originali in pixel art per Porymap 6.3.1 e PoketRole. La mappa misura 36 × 25 celle da 16 × 16 px. Terrazze, scale, rive in pietra, tetti e ponte usano piani di luce e ombra disegnati a risoluzione nativa.

## Tileset nativi per Porymap 6.3.1

| Banco | Contenuto | Cartella |
| --- | --- | --- |
| `gTileset_LimelumeBase` | 64 metatile di terreno, sentieri e acqua | [data/tilesets/primary/limelume_base](data/tilesets/primary/limelume_base) |
| `gTileset_LimelumeDettagli` | 321 metatile con alberi, costruzioni, terrapieni e decorazioni | [data/tilesets/secondary/limelume_dettagli](data/tilesets/secondary/limelume_dettagli) |

Ogni banco contiene un `tiles.png` indicizzato a 4 bit in tile da 8 × 8 px, palette JASC da 16 colori con indice 0 riservato alla trasparenza, `metatiles.bin` e `metatile_attributes.bin`. I metatile sono da 16 × 16 px con due strati. Il banco secondario inizia dall’ID `0x200` e usa anche terreno e palette del primario.

1. Apri il tuo progetto Emerald in Porymap. Usa **New Tileset** per creare `gTileset_LimelumeBase` come primario e `gTileset_LimelumeDettagli` come secondario. Porymap registra i due nomi e crea le rispettive cartelle nel progetto.
2. Chiudi il progetto in Porymap e copia il contenuto delle due cartelle di questo pacchetto nelle cartelle appena create. Riapri il progetto e seleziona entrambi i banchi dalle impostazioni del layout.
3. Per usare anche il borgo dimostrativo, crea un layout da **36 × 25** celle con bordo **2 × 2** e i due banchi Limelume. Copia [map.bin e border.bin](data/layouts/BorgoLimelume) nella cartella del nuovo layout a progetto chiuso.

Per un altro foglio autorizzato, il Tileset Editor di Porymap importa grafiche indicizzate in griglia da 8 × 8 px con **Import Tiles Image**. Le palette e la composizione dei metatile si configurano nel Tileset Editor. PoketRole legge gli stessi file quando li indichi nel suo descrittore.

## Mappa e atlante per Tiled

- Apri [borgo-limelume.tmj](tiled/borgo-limelume.tmj) in Tiled. La mappa usa livelli per terreno, dettagli, personaggi, chiome e tetti, con un livello collisioni nascosto.
- Aggiungi [limelume.tsj](pacchetti/limelume/tileset/limelume.tsj) a una mappa da 16 × 16 px. Il file usa [limelume.png](pacchetti/limelume/tileset/limelume.png), un atlante a 12 colonne con margine e spaziatura a zero.
- [Anteprima della mappa](anteprima-mappa.png) e [anteprima degli sprite](anteprima-sprite.png) sono ingrandite senza interpolazione.

## Sprite

- [Personaggi](pacchetti/limelume/personaggi) — Riva, Nereo e Alba. Ogni striscia ha celle da 16 × 24 px. Le righe, dall’alto, mostrano giù, sinistra, destra e su. Ogni riga contiene la posa ferma e due pose di camminata.
- [Creature](pacchetti/limelume/creature) — Muscorno e Lanternide. Ognuna ha una posa frontale e una posteriore da 48 × 48 px e uno sprite da mappa da 16 × 16 px.
- [Oggetto](pacchetti/limelume/oggetti/semi.png) — Semi di lime, 16 × 16 px.

## Grafica del gioco web

I pacchetti [Limelume](pacchetti/limelume) e [Arcipelago](pacchetti/arcipelago) contengono atlanti, sprite direzionali, pose di lotta, icone, scenari ed effetti. Il database [gioco.json](gioco.json) collega le risorse alle 87 mappe. Nella pagina Risorse puoi selezionare un atlante sotto **Tileset**, oppure passare a **Animazioni** per ordinare i fotogrammi e impostare le durate in millisecondi. Con l'anteprima in pausa puoi impostare la durata del singolo fotogramma.

Dalla radice del repository puoi rigenerare le immagini con Python e Pillow.

```powershell
python -B tools/pixel-art/redraw.py
python -B tools/pacchetti/verifica.py
```

Il generatore ridisegna i PNG dei due pacchetti nelle posizioni definite dai manifesti. Gli ID delle tile restano quelli delle mappe. Il comando `mondo.py` applica la stessa grafica quando rigenera Arcipelago.

## Demo in PoketRole

Dalla radice del repository esegui questi comandi.

```powershell
npm.cmd run build
npm.cmd run play -- assets/borgo-limelume
```

Le frecce muovono Riva ed **E** avvia dialoghi e incontri. Muscorno è nell’erba a sud del borgo. Lanternide è nel frutteto oltre il ponte.

[poketrole.json](poketrole.json) collega la demo agli stessi [banchi Porymap](data/tilesets) e al [layout](data/layouts/layouts.json). Il descrittore aggiunge le animazioni del fiume, la posizione iniziale e gli eventi del gioco. Per esportare i dati letti dalla demo, esegui il comando seguente con una destinazione nuova.

```powershell
npm.cmd run import:assets -- assets/borgo-limelume local-data/limelume-export
```

<details>
<summary>Prompt dei riferimenti visivi ImageGen</summary>

> Use case: stylized-concept. Visual reference for original handheld monster-collecting RPG PoketRole. Pixel art overworld village, top-down three-quarter 2000s 32-bit handheld RPG rendering, native-looking 16x16 tile scale rendered nearest-neighbor. Create an original sunny teal riverside orchard hamlet on a regular orthogonal grid: vivid lime meadows, tall textured grass patches, rounded clustered trees with dark green shadows, pale ochre dirt walkways, dark turquoise river with bright bank ripples, simple honey-colored timber bridge, two small terracotta- and indigo-roofed cottages, wooden fences, flower patches. Crisp controlled color ramps and pixel clusters, visible 1-pixel edge highlights, no gradients. Wide landscape of a small traversable village, no readable text, no known characters, no brand imagery, no watermark. Intended as a mood reference for a native modular asset pack.

> Use case: stylized-concept. Design a fresh reference board for a pixel artist making original 16x16 overworld tiles for the PoketRole handheld RPG. The user-supplied image is only a reference for the orthogonal 16px scale, compact 3/4 overhead perspective, and stepped material shading. Show an original small riverside hamlet with a mossy amber-slate embankment, a wooden bridge with visible deck thickness and stone footings, an asymmetric terracotta roof orchard cottage with deep eaves and side wall, and a tree with layered leaf clusters and a clear trunk. Muted sage meadows, pale buff paths, blue-green water, cool plum shadows and amber highlights. Clean native-looking pixel clusters, 1px highlights, no gradients or soft effects. Make the height and top/front planes clearly legible at handheld scale. Avoid recognizable existing game building designs, map layouts, logos, characters, text or watermarks. Crop close around this small scene.

</details>
