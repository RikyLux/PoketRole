# Riferimenti per le mappe in stile Emerald

La [galleria locale](../local-data/riferimenti-mappe/emerald/indice.html) raccoglie le immagini di RankedBoost per lo studio del layout. L'[indice CSV](../local-data/riferimenti-mappe/emerald/indice.csv) riporta i collegamenti alle schede, le immagini originali e i banchi verificati. Le immagini servono a osservare come sono costruiti gli ambienti e a progettare mappe originali per PoketRole. [Indice Emerald di RankedBoost](https://rankedboost.com/pokemon/location/emerald/)

## Quali banchi usare

Il primario `General` fornisce il repertorio di base per gli esterni. Il secondario cambia con la zona e può coprire ambienti molto diversi. Per esempio, il deserto di Route 111 usa `General + Mauville`, mentre l'interno della Torre Miraggio usa `General + MirageTower`. Nella tabella, le coppie si riferiscono ai layout indicati. [Layout di pokeemerald](https://github.com/pret/pokeemerald/blob/master/data/layouts/layouts.json)

| Ambiente | Riferimento | Banchi EM | Cosa studiare |
| --- | --- | --- | --- |
| Borgo | [Littleroot Town](https://rankedboost.com/pokemon/location/emerald/littleroot-town/) | `General` + `Petalburg` | Case raggruppate, accessi visibili, prato libero tra gli edifici e bosco a delimitare il borgo. |
| Città | [Rustboro City](https://rankedboost.com/pokemon/location/emerald/rustboro-city/) | `General` + `Rustboro` | Strada principale riconoscibile, isolati, incroci e brevi collegamenti alle porte. |
| Città portuale | [Slateport City](https://rankedboost.com/pokemon/location/emerald/slateport-city/) | `General` + `Slateport` | Lungomare, banchine e raccordo fra percorsi pedonali, porto e mercato. |
| Campagna | [Route 101](https://rankedboost.com/pokemon/location/emerald/route-101/) e [Route 117](https://rankedboost.com/pokemon/location/emerald/route-117/) | `General` + `Petalburg` o `Mauville`, rispettivamente | Sentiero leggibile, gruppi di erba alta, campi e recinzioni che organizzano le aree laterali. |
| Deserto | [Route 111](https://rankedboost.com/pokemon/location/emerald/route-111/) | `General` + `Mauville` | Ampia superficie sabbiosa, rupi laterali e pochi riferimenti visivi per orientarsi. |
| Torre nel deserto | [Mirage Tower](https://rankedboost.com/pokemon/location/emerald/mirage-tower/) | `General` + `MirageTower` | Facce di roccia, larghezza dei passaggi e rapporti fra scale e stanze. |
| Bosco | [Petalburg Woods](https://rankedboost.com/pokemon/location/emerald/petalburg-woods/) | `General` + `Rustboro` | Masse di alberi che incorniciano sentieri e radure. Le aperture danno direzione. |
| Fiume e dislivelli | [Route 119](https://rankedboost.com/pokemon/location/emerald/route-119/) | `General` + `Fortree` | La forma del fiume determina il percorso. Ponti e scale collegano le sponde e le quote. |
| Villaggio sugli alberi | [Fortree City](https://rankedboost.com/pokemon/location/emerald/fortree-city/) | `General` + `Fortree` | Accessi separati al suolo, passerelle sopraelevate e case distribuite lungo le rampe. |
| Vulcano | [Mt. Chimney](https://rankedboost.com/pokemon/location/emerald/mt-chimney/) e [Route 113](https://rankedboost.com/pokemon/location/emerald/route-113/) | `General` + `Lavaridge` o `Fallarbor`, rispettivamente | Pendii e tornanti per la salita. Fasce di cenere alternate a terra e vegetazione per il percorso. |
| Mare e villaggio galleggiante | [Route 124](https://rankedboost.com/pokemon/location/emerald/route-124/) e [Pacifidlog Town](https://rankedboost.com/pokemon/location/emerald/pacifidlog-town/) | `General` + `Mossdeep` o `Pacifidlog`, rispettivamente | Scogli come riferimenti in mare aperto. Pedane e passerelle come rete di collegamenti per il villaggio. |
| Grotta | [Granite Cave](https://rankedboost.com/pokemon/location/emerald/granite-cave/) | `General` + `Cave` per il pianterreno | Spessori delle pareti, vicoli angolati, sale aperte e posizione delle scale. |
| Interno domestico | [Casa di May, piano terra](../local-data/riferimenti-mappe/emerald/mappe/littleroot-town-mays-house-1f-e.webp) | `Building` + `BrendansMaysHouse` | Arredi raccolti in zone funzionali e spazio per muoversi tra ingresso, scale, cucina e tavolo. |

## Come applicarli in PoketRole

1. Scegli un riferimento per la struttura e uno per i raccordi. Per un nuovo borgo fluviale puoi studiare la disposizione delle porte di Littleroot e il rapporto fra fiume e attraversamenti di Route 119.
2. Nel mondo attivo cerca i banchi del pacchetto sotto `pacchetti/emerald/tileset/pokeemerald/`. In Test sono disponibili i `metatiles.png` nelle cartelle `primary/` e `secondary/`, con nomi come `primary/general`, `secondary/mauville` e `secondary/fortree`.
3. Riusa un atlante Tiled da 16 × 16 già pronto, per esempio `esterni/em-esterni.tsj` in Test. Per grafica aggiuntiva, componi un atlante di metatile da 16 × 16 partendo dai banchi EM scelti. I descrittori dei fogli grezzi da 8 × 8 rappresentano i componenti dei metatile.
4. Verifica visivamente bordi di strada, rive, muri e raccordi. Prova porte, scale, ponti e collisioni in partita. Usa i riferimenti per il ritmo e la leggibilità, con una disposizione di percorsi, edifici e punti di riferimento propria del tuo mondo.
