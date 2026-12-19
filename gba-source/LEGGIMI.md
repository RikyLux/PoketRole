# gba-source — grafica per categoria

I 4005 PNG sono divisi per uso. Il nome originale di ogni file (`sprite_N.png`, `tile_N.png`, …) è in [indice.csv](indice.csv) insieme al nuovo percorso e alle dimensioni. Per ogni cartella c'è un foglio di anteprima in [_anteprime](_anteprime).

| Cartella | File | Contenuto |
| --- | ---: | --- |
| `personaggi/protagonista` | 14 | Pose sulla mappa (corre, naviga, pesca, …) e pose da lotta, anche con l'abito alternativo |
| `personaggi/compagna` | 11 | Stesse pose per la compagna |
| `personaggi/abitanti` | 106 | Strisce di camminata degli altri personaggi, con il nome del ruolo |
| `personaggi/biciclette` | 14 | Biciclette, ciclisti e icone da inventario |
| `creature/<nome>/` | 2049 | Una cartella per creatura: `fronte`, `retro`, `movimento`, `icona`, `impronta` |
| `ambienti/tileset` | 67 | Fogli di tile per città, interni, grotte, palestre |
| `ambienti/arene` | 12 | Terreni per gli sfondi delle lotte |
| `ambienti/rifugio`, `ambienti/decorazioni`, `ambienti/sala-collegamenti` | 110 | Arredi, arbusti, segnaletica |
| `interfaccia/elementi` | 155 | Cornici di dialogo, menu, tasti, barre, frecce |
| `interfaccia/sfondi`, `componenti`, `affinita`, `ambienti` | 120 | Sfondi dei menu e componenti grafici |
| `caratteri` | 17 | Font in fogli di glifi |
| `oggetti/strumenti`, `capsule`, `frutti` | 283 | Icone degli oggetti |
| `effetti/lotta`, `mappa`, `transizioni`, `interni`, `ingresso`, `meccanismi` | 498 | Animazioni |
| `scenari/…` | 549 | Fondali, paesaggi, scene, prologo, ritratti |

## Strisce di camminata

Le strisce dei personaggi hanno pose da 16 × 32 px (16 × 16 px per i bambini), in quest'ordine: fermo giù, fermo su, fermo sinistra, due passi giù, due passi su, due passi sinistra. La destra si ottiene specchiando la sinistra. Nelle immagini indicizzate il colore 0 della palette è lo sfondo trasparente.

## Uso nel gioco

`python tools/gba-assets/organizza.py` dalla radice del repository rifà il riordino (se servisse) e le anteprime, poi converte le strisce nel foglio 3 × 4 del motore in `assets/borgo-limelume/sprites/gba-source/personaggi/`. Registra ogni personaggio in `assets/borgo-limelume/gioco.json` con l'ID `gba-<nome>`, per esempio `gba-protagonista` o `gba-pescatore`. Nell'editor questi ID compaiono nell'elenco **Aspetto** degli eventi.
