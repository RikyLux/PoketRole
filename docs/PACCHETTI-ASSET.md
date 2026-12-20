# Pacchetti di asset

Questo documento spiega come preparare un pacchetto di grafica da importare in PoketRole e dove finisce dopo l'importazione. In fondo c'è lo stato dei lavori.

## Struttura del progetto

```
assets/<progetto>/
  gioco.json               database: specie, mosse, oggetti, sprite, animazioni, sfondi, mappe
  tiled/                   mappe .tmj fatte a mano o con l'editor
  tiled/<pacchetto>/       mappe che arrivano con un pacchetto o dal generatore (tiled/arcipelago/)
  pacchetti/
    limelume/              grafica originale del Borgo Limelume
    arcipelago/            generato da tools/gba-assets/mondo.py partendo da gba-source (non modificarlo a mano)
    progetto/              quello che si crea dentro PoketRole (pagina Risorse, editor)
    <altro>/               ogni pacchetto importato
  data/, poketrole/, poketrole.json   formato Porymap precedente, invariato
```

Ogni pacchetto contiene `pacchetto.json` e una cartella per ogni tipo di asset. Le voci di `gioco.json` create da un pacchetto portano `"pacchetto": "<id>"`. Quando reimporti o rimuovi un pacchetto, cambiano solo quelle voci.

## Formato di un pacchetto in ingresso

Il pacchetto può essere una cartella, un file `.zip` o un `.tgz`.

```
mio-pacchetto/
  pacchetto.json           obbligatorio
  LEGGIMI.md, anteprima.png facoltativi
  mosse.json    facoltativo             definizioni complete delle mosse
  tipi.json     facoltativo             { tipi, efficacia, fisici }
  regole.json   facoltativo             parametri delle formule (vedi scheda Formule)
  tileset/      <id>.png (+ <id>.json)  oppure  <id>.tsj + png
  personaggi/   <id>.png                fogli di camminata
  personaggi/<cartella>/<id>.png        pose libere (strisce)
  creature/<id>/ fronte.png retro.png mappa.png [movimento.png] [impronta.png] [scheda.json]
  oggetti/      <id>.png [oggetti.json]
  decorazioni/  <id>.png | <id>_16x16.png
  effetti/      lotta/<id>.png, mappa/<id>.png…; transizioni/<id>.png
  immagini/     arene/<id>.png, scene/, ritratti/, interfaccia/, caratteri/…
  mappe/        <id>.tmj                mappe Tiled che usano i tileset del pacchetto
```

### pacchetto.json

```json
{
  "id": "bosco-antico",
  "nome": "Bosco Antico",
  "versione": "1",
  "autore": "Nome autore",
  "licenza": "CC0 / originale / …",
  "prefisso": "bosco-antico-",
  "trasparenza": "indice0",
  "durata": 120,
  "fotogrammi": { "effetti/lotta/fiamma.png": { "larghezza": 32, "altezza": 32, "durata": 80 } }
}
```

- `id`, `nome`, `autore` e `licenza` sono obbligatori. L'`id` usa solo lettere minuscole, cifre e trattini. L'id `progetto` è riservato.
- `prefisso` si aggiunge agli id creati in `gioco.json`. Il valore predefinito è `<id>-`.
- `trasparenza` può essere `indice0`, il valore predefinito: per i PNG indicizzati il colore 0 diventa trasparente. Puoi anche indicare un colore chiave come `"#ff00ff"`. Per i PNG RGBA conta il canale alfa.
- `durata` è la durata di un fotogramma in ms. `fotogrammi` permette di cambiare misure e durate per singolo file.

### Regole grafiche

| Tipo | Misure | Note |
| --- | --- | --- |
| Tessera | 16×16 | Il foglio è una griglia senza margini né spaziatura. |
| Personaggio | Foglio 3×4: 48×96 (16×24) o 48×128 (16×32) | Le righe sono giù, sinistra, destra e su. Le colonne sono fermo, passo 1 e passo 2. È accettata anche una striscia di 9 pose da 144×32 (0 giù, 1 su, 2 sinistra, 3-4 passi giù, 5-6 su, 7-8 sinistra), che viene convertita. |
| Creatura `fronte`/`retro` | Quadrate, 64×64 (va bene anche 48×48) | Se `retro` manca, si usa `fronte` specchiato. |
| Creatura `mappa` | 16×16 o 32×32 | Una colonna di fotogrammi quadrati, per esempio 32×64, diventa un'animazione. |
| Creatura `movimento` | Colonna di pose frontali quadrate | Si anima in lotta. |
| Oggetto | 24×24 (da 16 a 32) | |
| Decorazione | Qualsiasi misura | È ferma, a meno che il nome contenga la misura del fotogramma: `fontana_16x16.png`. |
| Effetto | Striscia di fotogrammi quadrati, orizzontale o verticale | Puoi indicare una misura diversa nel nome (`_32x32`) o in `fotogrammi`. In lotta i fotogrammi fino a 16 px sono ingranditi ×3, fino a 32 px ×2. |
| Arena | 128×128 | La metà superiore fa da cielo, quella inferiore da terreno. |
| Scena, ritratto, interfaccia | Fino a 240×160 (lo schermo) | I ritratti sono 64×64. Si mostrano con `immagine <percorso>` e `ritratto <percorso>` negli script. |

La grafica deve essere a risoluzione nativa (1×), senza antialiasing né ridimensionamento. Lo stile consigliato è GBA: pochi colori per sprite. Il motore genera i suoni, quindi l'audio non si importa.

### Tileset: proprietà delle tessere (`tileset/<id>.json`)

```json
{
  "nome": "Bosco",
  "tessere": {
    "0-7":   { "comportamento": "erba-alta" },
    "24-31": { "collisione": true },
    "16":    { "comportamento": "acqua", "animazione": { "fotogrammi": [16, 17, 18, 19], "durata": 200 } }
  }
}
```

I comportamenti sono `erba-alta`, `acqua`, `ponte` (rende calpestabile l'acqua sotto), `porta`, `sporgenza-giu`, `sporgenza-sinistra`, `sporgenza-destra` e `tappeto-uscita`. Al posto del `.json` puoi fornire un `.tsj` di Tiled già pronto.

### Mappe (`mappe/*.tmj`)

- **Livelli.** Un livello `Collisioni` blocca le celle dove c'è una tessera. Un livello che si chiama `Chiome e tetti` viene disegnato sopra i personaggi. Gli altri livelli di tessere stanno sotto. Il livello di oggetti contiene gli eventi.
- **Tipi di evento.** `npc`, `allenatore`, `creatura`, `oggetto`, `nascosto`, `cartello`, `trigger`, `warp` e `spawn`.
- **Script.** I comandi sono descritti in `apps/web/src/shared/script-syntax.ts`.
- **Riferimenti.** Le mappe citano i tileset del pacchetto con un percorso relativo, per esempio `../tileset/bosco.tsj`. Gli sprite si citano per id con il prefisso, per esempio `bosco-antico-guardaboschi`.
- **Sottocartelle.** `mappe/` e `tileset/` possono contenere sottocartelle. Una mappa in `mappe/costa/porto.tmj` può citare `../../tileset/costa/esterni.tsj`. L'importatore mantiene la struttura e riscrive i percorsi dei tileset e delle immagini incorporate. Il nome del file senza estensione, per esempio `porto`, deve essere univoco nel Mondo perché è l'id usato da collegamenti e script.

### Cosa crea l'importazione in gioco.json

- Personaggi: `sprite["<prefisso><id>"]`, con camminata. Le pose diventano `<prefisso>posa-<cartella>-<id>`.
- Creature: `specie["<prefisso><id>"]`. Senza `scheda.json` i dati predefiniti sono tipo Normale, statistiche 50 e mosse prese dal progetto. `scheda.json` può avere i campi `nome`, `tipi`, `base`, `mosse` (`[[livello, id]]`), `evoluzione`, `descrizione`, `cattura`, `esperienza` e `crescita`.
- Oggetti: `oggetti["<prefisso><id>"]` e lo sprite `<prefisso>ogg-<id>`. In `oggetti.json` puoi indicare `nome`, `tipo` (`cura`, `sfera`, `stato`, `chiave` o `rianima`), `valore`, `prezzo` e `descrizione`.
- Decorazioni: `sprite["<prefisso>deco-<id>"]`.
- Effetti: `animazioni["<prefisso><cartella>-<id>"]`. Quelli in `transizioni/` si aggiungono a `transizioni`.
- Arene: `sfondi["<prefisso><id>"]`.
- Mappe: vengono copiate in `tiled/<id>/` e aggiunte a `mappe`.
- Mosse (`mosse.json`): le definizioni (`nome`, `tipo`, `categoria`, `potenza`, `precisione`, `pp`, `priorita`, `effetto`, `descrizione`, `animazione`) si **aggiungono** a `mosse`. Le mosse con un id già presente nel progetto **non** vengono toccate (vince il progetto): così un pacchetto porta le proprie mosse senza requisire quelle esistenti.
- Le mosse di danno possono impostare `classeDanno` a `fisica` o `speciale`. Se il campo è assente, la mossa usa la categoria predefinita del tipo effettivo in lotta.
- Tipi (`tipi.json`): i `tipi` mancanti e le celle di `efficacia` mancanti si aggiungono; `fisici` si unisce. I tipi e le celle già presenti restano come sono.
- Regole (`regole.json`): i parametri mancanti si aggiungono a `regole`; quelli già impostati nel progetto restano. A differenza degli asset, tipi/mosse/regole sono **vocabolario condiviso**: non portano il marcatore `pacchetto` e **non** vengono tolti rimuovendo il pacchetto.

## Esportare un pacchetto (Dex, mosse, tipi, regole)

Per spostare il Dex di un Mondo in un altro, esportalo come pacchetto reimportabile:

```powershell
python tools/pacchetti/esporta.py <id> [--progetto <cartella>] [--out <cartella>] [--pacchetto <id-origine>]
```

- Crea `creature/<id>/` (sprite + `scheda.json` con statistiche e mosse), `mosse.json`, `tipi.json` e, se personalizzate, `regole.json`.
- Il manifest ha `prefisso` vuoto, così gli id restano identici al reimport.
- `--pacchetto <id-origine>` esporta solo le creature con quel `pacchetto` in `gioco.json`; mosse, tipi e regole (il vocabolario condiviso) si esportano sempre per intero, così i riferimenti delle schede si risolvono di sicuro.
- Si reimporta con `python tools/pacchetti/importa.py <cartella-pacchetto>`.

## Comandi

```powershell
python tools/pacchetti/esporta.py <id>                     # esporta il Dex (creature, mosse, tipi, regole) come pacchetto
python tools/pacchetti/importa.py <cartella|zip> --prova   # controlla il pacchetto senza scrivere
python tools/pacchetti/importa.py <cartella|zip>           # importa o reimporta (con copia di sicurezza in local-data/backup)
python tools/pacchetti/importa.py <cartella-pacchetto> --progetto assets/test # installa nel Mondo Test
python tools/pacchetti/importa.py --rimuovi <id>           # toglie il pacchetto e le sue voci
python tools/pacchetti/gestisci.py elenco                  # elenca i pacchetti e lo stato
python tools/pacchetti/gestisci.py disattiva <id>          # spegne un pacchetto tenendo la cartella
python tools/pacchetti/gestisci.py attiva <id>             # riaccende un pacchetto disattivato
python tools/pacchetti/verifica.py [progetto]              # controlla tutto il progetto
python tools/gba-assets/mondo.py                           # rigenera pacchetti/arcipelago e tiled/arcipelago da gba-source
```

## Attivare e disattivare un pacchetto

`gestisci.py` accende e spegne un pacchetto senza reimportarlo. **Disattiva** toglie le voci del pacchetto da `gioco.json` ma lascia la cartella `pacchetti/<id>/` al suo posto: le voci rimosse finiscono in `pacchetti/<id>/disattivato.json` e il `pacchetto.json` prende `"attivo": false`. **Attiva** rimette quelle voci in `gioco.json`, cancella `disattivato.json` e rimette `"attivo": true`. Un ciclo disattiva → attiva lascia `gioco.json` identico.

Prima di scrivere viene salvata una copia in `local-data/backup/`. Se disattivare un pacchetto lasciasse riferimenti scoperti — per esempio una mappa di un altro pacchetto che usa i suoi sprite, o specie che imparano mosse fornite da lui — lo strumento elenca i problemi e **non modifica niente**; aggiungi `--forza` per spegnerlo lo stesso, oppure disattiva prima i pacchetti che dipendono da lui.

`gestisci.py` vede solo le voci marcate con `"pacchetto": "<id>"` da un import. Le voci di un progetto migrato a mano che non portano il tag risultano «0 voci» e non si disattivano finché non vengono marcate.

Se un pacchetto non segue questa struttura, come gba-source, mandalo così com'è con un `LEGGIMI.md` che spiega i fogli. In quel caso si scrive un convertitore apposito, come `tools/gba-assets/mondo.py`.

## Stato dei lavori (19/12/2026, 22:45)

Fatto:
- Riorganizzazione eseguita con `tools/pacchetti/riorganizza.py`, dopo una copia di sicurezza in `local-data/backup/borgo-limelume-prima-dei-pacchetti.tgz`. `sprites/` e `tiled/*.tsj` sono passati in `pacchetti/limelume/`. `gba/`, `tiled/gba/` e `sprites/gba-source/` sono diventati `pacchetti/arcipelago/` e `tiled/arcipelago/`.
- `mondo.py` scrive nella nuova struttura e marca le voci con `"pacchetto": "arcipelago"`.
- `verifica.py` riporta 0 problemi. Passano anche `npm run typecheck`, `npm test` e `npm run build`.
- `importa.py` accetta le mappe che citano un tileset `png + json`. Su una copia del progetto sono stati provati l'importazione, la reimportazione (dà un `gioco.json` identico) e `--rimuovi`, che riporta `gioco.json` uguale all'originale. `--rimuovi` rifiuta un id inesistente e l'id `progetto`.
- Prova nel browser con il progetto reale: tutte le 87 mappe si aprono senza errori né file mancanti, e lo stesso vale per le lotte con creature di arcipelago e limelume.
- `assets/borgo-limelume/README.md`, `docs/GUIDA-AI.md` e il README principale usano i nuovi percorsi.

Da fare:
1. `npm run test:e2e` fallisce, ma non per i pacchetti. Il test crea un progetto Porymap senza `gioco.json` e `apps/web/play.ts` lo rifiuta. Bisogna aggiornare `tests/support/porymap-project.ts` al formato `gioco.json`.
2. Facoltativo: usare in `mondo.py` le scene e l'interfaccia rimaste fuori. Oggi il gioco usa l'84% di gba-source; restano fuori circa 350 scene e 230 elementi di interfaccia. L'idea era un cannocchiale in ogni zona esterna, una sala proiezioni e un archivio con terminali.
