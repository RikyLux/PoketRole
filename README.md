# PoketRole

PoketRole esegue nel browser giochi creati con mappe in formato Porymap Emerald. Il motore TypeScript usa le mappe, la grafica e gli eventi del progetto locale scelto all’avvio.

## Collega un progetto locale

Servono Node.js 22.18 o successivo nella serie 22, oppure Node.js 24 o successivo, e npm. Dalla cartella di PoketRole esegui questi comandi in PowerShell per collegare il checkout locale.

```powershell
npm.cmd install
npm.cmd run import:project -- 'D:\Lavoro\Other\pokeemerald'
```

Il comando legge gli indici di Porymap e salva il percorso in `local-data/project.json`. PoketRole usa la cartella sorgente sul disco. Per cambiare progetto, rilancia il comando con il nuovo percorso.

Il checkout `D:\Lavoro\Other\pokeemerald` è il sorgente della build Game Boy Advance. Questa copia è priva di `poketrole.json`, il descrittore richiesto per l’avvio nativo.

## Avvia PoketRole

Dopo aver collegato un progetto compatibile con risorse originali o autorizzate, verifica che contenga `poketrole.json` nella radice. Il descrittore indica mappe, tileset, sprite, posizione iniziale e azioni degli eventi. [Formato del progetto](docs/RPG-101.md#formato-di-ingresso)

```powershell
npm.cmd run build
npm.cmd run play
```

Apri l’indirizzo stampato nel terminale, di solito `http://127.0.0.1:4173/`. Il gioco parte dalla mappa iniziale. Dopo la prima installazione delle dipendenze, tutto funziona in locale. Il comando `play` converte il progetto in memoria e avvia il server su localhost.

Usa le frecce per muoverti ed **E** per interagire o continuare un dialogo. Il gioco gestisce collisioni, collegamenti tra mappe, porte, dialoghi, oggetti e incontri. I progressi si salvano automaticamente nel browser per ogni ID e versione del progetto e si ritrovano quando si riapre lo stesso indirizzo.

Per provare una modifica, salva da Porymap, ferma il server con **Ctrl+C** e rilancia `npm.cmd run play`. Le mappe vengono rilette dal disco. Dialoghi e meccaniche usano le azioni dichiarate in `poketrole.json`.

Puoi anche passare il percorso di un progetto direttamente a `npm.cmd run play --` per quella sessione.

## Verifiche

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Se Chrome è già installato, puoi impostare `PLAYWRIGHT_CHANNEL=chrome` per usarlo. La verifica browser genera dati sintetici in una cartella temporanea, avvia il gioco su loopback e blocca le richieste esterne.
