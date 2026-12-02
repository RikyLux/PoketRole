# PoketRole — Editor di mappe e gioco GBA

> Questa specifica documenta la proposta precedente. Il flusso attuale usa un motore web nativo per progetti originali in formato Porymap Emerald. Le istruzioni attuali sono nel [README](README.md).

## Obiettivo

Realizza un’applicazione React e TypeScript che apra un progetto `pokeemerald`, offra le funzioni di editing di Porymap applicabili a quel formato e permetta di giocare nel browser alla ROM Game Boy Advance compilata dal progetto. L’editor e la modalità **Gioca** sono accessibili dalla stessa applicazione.

Il progetto di riferimento è `D:\Lavoro\Other\pokeemerald`. La cartella è configurabile. L’editor usa direttamente i dati e gli asset di quel progetto, inclusi mappe, tileset, palette, sprite, collisioni, connessioni, eventi e tabelle degli incontri. La modalità Gioca esegue la ROM GBA così com’è e usa il codice e le risorse che contiene, inclusi dialoghi, audio, Pokémon, incontri, lotte, cattura e progressione. La lingua del gioco dipende dalla ROM caricata.

## Flusso principale

1. **Apri progetto** seleziona la cartella di `pokeemerald` e carica mappe, costanti, configurazione e risorse. Mostra il percorso attivo e segnala eventuali file mancanti o incompatibili.
2. **Modifica** apre una mappa, mostra gli asset del progetto e applica le modifiche con anteprima e annulla/ripristina. **Salva** scrive nei formati nativi che Porymap e la toolchain di `pokeemerald` possono riaprire.
3. **Compila e gioca** salva le modifiche, esegue la build locale con la toolchain prevista dal progetto e avvia nell’emulatore la ROM prodotta. Mostra l’avanzamento della build e gli errori con il relativo output. Se la compilazione fallisce, mantieni disponibile il log e identifica l’eventuale ROM già caricata con la sua versione.
4. **Apri ROM** carica anche un file `.gba` già compilato scelto dall’utente. Il gioco può partire da questo file con il solo frontend. Se la ROM è già disponibile, il percorso di editing e ricompilazione resta accessibile quando è aperto il relativo progetto sorgente.

## Editor compatibile con Porymap

La parità funzionale riguarda le operazioni documentate da Porymap e applicabili a `pokeemerald`. Usa un’interfaccia React progettata per PoketRole e mantieni interoperabili i file di progetto. [Manuale di Porymap](https://huderlem.github.io/porymap/)

| Area | Funzioni richieste |
| --- | --- |
| Progetto e mappe | Apri, cerca e raggruppa mappe e layout. Crea mappe e layout, assegna tileset, ridimensiona e sposta mappe, modifica i bordi e le proprietà delle mappe. Gestisci impostazioni di progetto e preferenze dell’editor. |
| Metatile e collisioni | Mostra grafica, palette, livelli e attributi dal progetto. Offri selezione, contagocce, pennello, riempimento, spostamento, percorsi automatici e rettilinei, prefab, annulla e ripristina. Modifica collisioni ed elevazioni per singola cella o area. |
| Eventi e script di mappa | Visualizza, crea, sposta, duplica ed elimina gli eventi supportati dal progetto, inclusi NPC, oggetti, warp, trigger, cartelli, oggetti nascosti e punti di cura. Modifica coordinate, ID, condizioni, sprite e riferimenti agli script. Consenti di aprire il file dello script dal relativo evento. |
| Connessioni | Mostra l’anteprima delle mappe adiacenti. Modifica direzione, offset e destinazione, con aggiornamento reciproco opzionale. Gestisci i collegamenti di immersione e riemersione dove previsti dal progetto. |
| Incontri selvatici | Modifica gruppi, tipi di incontro, specie, livelli, tassi e slot. Mostra la distribuzione degli incontri e consenti la ricerca per specie. Risolvi i valori utilizzando le costanti del progetto. |
| Editor tileset | Modifica tileset primari e secondari, composizione e livelli dei metatile, flip, comportamenti, etichette e palette. Mostra l’anteprima e supporta le operazioni di importazione ed esportazione dei formati compatibili. |
| Mappa regionale | Modifica la grafica di sfondo, la disposizione delle sezioni e le voci della mappa regionale. Supporta le mappe regionali configurate nel progetto. |
| Automazioni e produttività | Supporta script JavaScript di editor, callback e azioni personalizzate previste dall’API documentata per le operazioni supportate. Includi scorciatoie e visualizzazioni di supporto come griglia e righello. |

### File e salvataggio

- Leggi i dati nel formato nativo, inclusi `data/maps/*/map.json`, `data/maps/map_groups.json`, `data/layouts/layouts.json`, i binari di mappe e bordi, `data/tilesets/` e `src/data/wild_encounters.json`. Risolvi grafica, costanti, script e dati della mappa regionale dai percorsi dichiarati dal progetto.
- Mantieni ID, riferimenti, ordine degli elementi quando significativo, codifica binaria e campi personalizzati. Aprire e salvare senza modifiche deve lasciare intatti i file. Un cambio su un evento, su un blocco o su un gruppo di incontri deve toccare soltanto i dati necessari all’operazione.
- Valida dimensioni, riferimenti, destinazioni e intervalli prima di salvare. Per le modifiche a più file, verifica la coerenza dell’insieme e gestisci gli errori di scrittura affinché il progetto rimanga utilizzabile. Segnala se un file aperto è cambiato sul disco mentre veniva modificato.

## Modalità Gioca

- Integra un emulatore GBA per browser con rendering su canvas, audio e mappatura dei pulsanti GBA su tastiera. La vista React offre avvio, pausa, ripresa, riavvio controllato, volume e schermo intero.
- Conserva il salvataggio interno del gioco nel browser, con importazione ed esportazione del file `.sav`. Ripristina la partita dopo il riavvio e associa il salvataggio alla ROM corretta. Consenti di importare esplicitamente un salvataggio compatibile per provare una build modificata.
- Carica la ROM compilata dal progetto locale. Nella build di riferimento, grafica, mappe, eventi, incontri, Pokémon, dialoghi, audio e regole provengono direttamente dalla ROM. Dopo una modifica, una nuova build deve riflettere in gioco i cambiamenti salvati nell’editor.
- Il primo scenario giocabile copre **Albanova** (`LittlerootTown`), **Solarosa** (`OldaleTown`) e **Petalipoli** (`PetalburgCity`), con i Percorsi 101, 102 e 103 e gli interni raggiungibili durante la progressione iniziale. La verifica parte da una nuova partita e include la scelta dello starter, la lotta con il rivale, un incontro selvatico con cattura e gli eventi iniziali della Palestra di Petalipoli. Le tre località definiscono il primo traguardo di verifica. La modalità Gioca carica la ROM completa. [Guida a Pokémon Smeraldo](https://pokemonsaver.pokemoncentral.it/sito/guide/SMR/guidasmr.html)

## Architettura locale

- **Frontend React e TypeScript** in `apps/web/` per selezione del progetto, editor, diagnostica e modalità Gioca. Usa un canvas per l’anteprima della mappa e integra il core dell’emulatore come componente separato dal renderer dell’editor.
- **Accesso locale al progetto** tramite un servizio su loopback per lettura, scrittura e avvio della toolchain. Il servizio opera sui percorsi del progetto configurato e restituisce file, diagnostica ed esiti di build. Su Windows usa l’ambiente di compilazione predisposto per il checkout, come indicato in `INSTALL.md` del repository sorgente.
- **Build e caricamento ROM** eseguono il comando previsto dal progetto e caricano l’artefatto prodotto dalla compilazione riuscita. Il nome standard è `pokeemerald.gba`. Offri anche il caricamento manuale della ROM e distribuisci il runtime dell’emulatore con l’app per giocare senza rete esterna.
- **Codice esistente**. Parti dal workspace npm e riusa i lettori binari, la composizione grafica e le verifiche di `tools/asset-importer/` e `packages/map-format/` quando compatibili con i formati nativi. [Documentazione del convertitore](docs/RPG-101.md)

## Ordine di implementazione

1. **ROM giocabile in React.** Integra l’emulatore e il caricamento locale di una ROM compilata dal checkout. Per la build di riferimento, usa `make compare` sul sorgente privo di modifiche di gioco con la toolchain originale. Verifica input, audio, progressione fino a Petalipoli e persistenza del salvataggio.
2. **Prima modifica completa.** Apri il checkout, renderizza le mappe con gli asset del progetto e modifica una collisione o un metatile. Riapri i file salvati in Porymap, compila e verifica la modifica nell’emulatore di PoketRole. Esegui la prova su una copia di lavoro.
3. **Parità dell’editor.** Completa le funzioni della tabella, poi prova modifiche a eventi, connessioni, incontri, tileset e mappa regionale. Per ogni gruppo verifica che i dati si riaprano in Porymap e, quando incidono sul gioco, che il risultato si osservi nella ROM ricompilata.
4. **Verifica end-to-end.** Da un checkout configurato, apri il progetto, modifica, salva, compila e gioca senza servizi esterni. Prova anche una compilazione fallita e il ripristino di un salvataggio dopo la chiusura del browser.

Le priorità qui sopra sostituiscono la precedente sequenza di implementazione. Il registro Notion conserva lo storico dei task. [Roadmap precedente](https://app.notion.com/p/421064e845708118b9afd00c78b32ac2) · [Registro dei task](https://app.notion.com/p/421064e8457081809ffac2b56319fbfe)
