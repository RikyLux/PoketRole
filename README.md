# PoketRole

PoketRole esegue nel browser giochi creati con mappe in formato Porymap Emerald. Il motore TypeScript usa le mappe, la grafica e gli eventi del progetto locale scelto all’avvio.

## Collega un progetto locale

Servono Node.js 22.18 o successivo nella serie 22, oppure Node.js 24 o successivo, e npm. Dalla cartella di PoketRole esegui questi comandi in PowerShell per collegare il checkout locale.

```powershell
npm.cmd install
npm.cmd run import:project -- .\gba-source
```

Il comando legge gli indici di Porymap e salva il percorso in `local-data/project.json`. PoketRole usa la cartella sorgente sul disco. Per cambiare progetto, rilancia il comando con il nuovo percorso.

La cartella `gba-source` contiene i sorgenti della build Game Boy Advance. L’avvio nativo richiede un progetto con il descrittore `poketrole.json`, come `assets/borgo-limelume`.

## Avvia PoketRole

Dopo aver collegato un progetto compatibile con risorse originali o autorizzate, verifica che contenga `poketrole.json` nella radice. Il descrittore indica mappe, tileset, sprite, posizione iniziale e azioni degli eventi. [Formato del progetto](docs/RPG-101.md#formato-di-ingresso)

```powershell
npm.cmd run build
npm.cmd run play
```

Apri l’indirizzo stampato nel terminale, `http://127.0.0.1:5181/` (porta fissa). Il gioco parte dalla mappa iniziale. Dopo la prima installazione delle dipendenze, tutto funziona in locale. Il comando `play` converte il progetto in memoria e avvia il server su localhost.

Usa le frecce per muoverti ed **E** per interagire o continuare un dialogo. Il gioco gestisce collisioni, collegamenti tra mappe, porte, dialoghi, oggetti e incontri. I progressi si salvano automaticamente nel browser per ogni ID e versione del progetto e si ritrovano quando si riapre lo stesso indirizzo.

Per provare una modifica, salva da Porymap, ferma il server con **Ctrl+C** e rilancia `npm.cmd run play`. Le mappe vengono rilette dal disco. Dialoghi e meccaniche usano le azioni dichiarate in `poketrole.json`.

Puoi anche passare il percorso di un progetto direttamente a `npm.cmd run play --` per quella sessione.

## Crea con l'AI

L'editor, la pagina Risorse e il gioco si collegano a **Chiedi all'AI**, lo strumento locale nella cartella `Chiedi-AI` accanto a PoketRole. Lo strumento apre una chat con Claude (Claude Code) o ChatGPT (Codex CLI) usando gli account di questo PC. Se il suo server non è attivo, le pagine funzionano come prima.

- **✦ AI** nella barra dell'editor e delle Risorse apre lo studio. Scegli cosa creare (mappa, eventi, sprite, animazione, tile), descrivilo e disegnalo. Puoi disegnare sopra la mappa aperta o su un'immagine incollata con Ctrl+V. **Apri la chat** salva il disegno in `local-data/schizzi-ai/` e apre la chat già compilata. Lì scegli il motore e premi Invio. **Copia** mette la richiesta negli appunti, per incollarla in un'altra sessione.
- Con il **tasto destro** su qualsiasi elemento compare «Chiedi all'AI», con l'elemento come contesto. Maiusc + tasto destro mostra il menu del browser.
- L'AI scrive i file del progetto seguendo [la guida per l'AI](docs/GUIDA-AI.md). Al termine ricarica la pagina (F5) per vedere il risultato.
- **Genera mappa**, nella scheda Mappa dello studio, trasforma subito il disegno in tile, senza chat e anche senza Chiedi all'AI. Ogni cella della griglia prende il colore più presente: prato, alberi, erba alta, acqua, sentiero, rocce, case e legno (staccionate, o ponti se attraversa l'acqua), con rive e bordi raccordati. Giallo diventa un personaggio, rosa un punto d'arrivo. Con lo sfondo bianco crea `tiled/<id>.tmj` e la aggiunge al gioco. Con la mappa aperta come sfondo cambia solo le celle disegnate, e Ctrl+Z nell'editor annulla. Poi controlla e salva.

Funziona con `npm.cmd run dev` (editor su `http://127.0.0.1:5180/editor.html`) e con `npm.cmd run play`. `CHIEDI_AI=0` lo disattiva, `CHIEDI_AI_PORT` cambia la porta (predefinita 5199).

## Grafica e pacchetti di asset

La grafica di un progetto è divisa in pacchetti dentro `pacchetti/<nome>/`, con una cartella per tipo: tileset, personaggi, creature, oggetti, decorazioni, effetti e immagini. Il borgo dimostrativo ha due pacchetti: `limelume`, disegnato a mano, e `arcipelago`, generato da `gba-source`. [Come preparare e importare un pacchetto](docs/PACCHETTI-ASSET.md)

```powershell
python tools/pacchetti/importa.py <cartella|zip> --prova   # controlla un pacchetto senza scrivere
python tools/pacchetti/importa.py <cartella|zip>           # lo importa in assets/borgo-limelume
python tools/pacchetti/verifica.py                         # cerca immagini, tileset e collegamenti mancanti
python tools/pacchetti/gestisci.py elenco                  # elenca i pacchetti e lo stato (attivo/disattivato)
python tools/pacchetti/gestisci.py disattiva <id>          # spegne un pacchetto tenendo la cartella
python tools/pacchetti/gestisci.py attiva <id>             # lo riaccende
```

Disattivare un pacchetto toglie le sue voci da `gioco.json` senza cancellare nulla: le mette da parte in `pacchetti/<id>/disattivato.json`, così riattivarlo è immediato. Se spegnere un pacchetto lasciasse riferimenti scoperti (per esempio una mappa che usa i suoi sprite), lo strumento si ferma; aggiungi `--forza` per procedere lo stesso. Per togliere del tutto un pacchetto usa invece `importa.py --rimuovi <id>`.

## Verifiche

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Se Chrome è già installato, puoi impostare `PLAYWRIGHT_CHANNEL=chrome` per usarlo. La verifica browser genera dati sintetici in una cartella temporanea, avvia il gioco su loopback e blocca le richieste esterne.
