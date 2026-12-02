# PoketRole

PoketRole esegue nel browser giochi creati con mappe in formato Porymap Emerald. Il motore TypeScript usa le mappe, la grafica e gli eventi del progetto locale scelto all’avvio.

## Avvia PoketRole

Servono Node.js 22.18 o successivo nella serie 22, oppure Node.js 24 o successivo, e npm. Scegli la cartella di un progetto originale con il descrittore `poketrole.json` nella radice. Il descrittore indica mappe, tileset, sprite, posizione iniziale e azioni degli eventi. [Formato del progetto](docs/RPG-101.md#formato-di-ingresso)

Dalla cartella di PoketRole esegui questi comandi in PowerShell. Quando richiesto, incolla il percorso della cartella che contiene `poketrole.json`.

```powershell
npm.cmd install
npm.cmd run build
$progettoPoketRole = Read-Host 'Cartella del progetto con poketrole.json'
npm.cmd run play -- "$progettoPoketRole"
```

Apri l’indirizzo stampato nel terminale, di solito `http://127.0.0.1:4173/`. Il gioco parte dalla mappa iniziale. Dopo la prima installazione delle dipendenze, tutto funziona in locale. Il comando `play` converte il progetto in memoria e avvia il server su localhost.

Usa le frecce per muoverti ed **E** per interagire o continuare un dialogo. Il gioco gestisce collisioni, collegamenti tra mappe, porte, dialoghi, oggetti e incontri. I progressi si salvano automaticamente nel browser per ogni ID e versione del progetto e si ritrovano quando si riapre lo stesso indirizzo.

Per provare una modifica, salva da Porymap, ferma il server con **Ctrl+C** e rilancia `npm.cmd run play -- "$progettoPoketRole"`. Le mappe vengono rilette dal disco. Dialoghi e meccaniche usano le azioni dichiarate in `poketrole.json`.

Il checkout `D:\Lavoro\Other\pokeemerald` è il sorgente della build Game Boy Advance. Questa copia è priva di `poketrole.json`. Per avviare il motore nativo, scegli un progetto compatibile con risorse originali o autorizzate.

## Verifiche

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Se Chrome è già installato, puoi impostare `PLAYWRIGHT_CHANNEL=chrome` per usarlo. La verifica browser genera dati sintetici in una cartella temporanea, avvia il gioco su loopback e blocca le richieste esterne.
