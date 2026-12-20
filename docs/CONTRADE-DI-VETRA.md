# Contrade di Vetra

Dal mondo **Test**, scegli uno starter e raggiungi il varco a ovest sul **Sentiero dei Lumi**. Il passaggio porta al Borgo del Ginepro. Il caporiva, al centro del borgo, consegna la Tavola di marea e la Canna di Vetra.

- Cammina dalla riva in acqua per navigare nelle zone abilitate. I passaggi stretti e i ponti si percorrono a piedi. Le correnti trascinano il giocatore nella loro direzione.
- Premi **E** davanti all'acqua per pescare nelle zone con incontri di pesca.
- Ritira la maschera alla **Città degli Astrolabi**. I passaggi segnalati per la Fenditura dei Tritoni e l'Antro della Risacca si aprono con **E**.
- Usa i presìdi nei centri abitati per riposare, fissare il punto di cura o fare acquisti. Nei percorsi puoi incontrare gli allenatori e raccogliere oggetti visibili o nascosti.

Le 84 località appartengono a otto contrade. Ogni zona ha un nome, una pianta, collegamenti ed eventi originali. I riferimenti orientano proporzioni, atmosfera e scelta della coppia di tileset. Le immagini delle guide servono allo studio del layout. [Indice dei riferimenti](RIFERIMENTI-MAPPE-EMERALD.md) · [BetterVGMaps](https://vgmaps.de/maps/gba/pokemon-emerald-version)

## Editor

Le località sono normali mappe Tiled in `assets/test/tiled/emerald/contrade/`. Le mappe usano gli atlanti nel pacchetto Emerald del mondo Test. L'intestazione espone l'acqua navigabile e il meteo di lotta. Nella scheda **Incontri** trovi i gruppi per erba alta, grotta, acqua e pesca. Per un warp interattivo scegli **Premendo E** nelle proprietà dell'evento.

Le misure, i temi e i banchi dei luoghi sono in [contrade.json](../tools/gba-assets/contrade.json). Per generare di nuovo le mappe dai dati sorgente, esegui `python -B tools/gba-assets/contrade.py --write`. Il comando rigenera le piante Tiled delle Contrade. Conserva una copia delle modifiche manuali a queste mappe se vuoi tenerle prima di rigenerare.
