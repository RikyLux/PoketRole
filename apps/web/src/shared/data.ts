/** Formato di `gioco.json`, il database del progetto (specie, mosse, oggetti, sprite, partenza). */

export type Stat = "ps" | "att" | "dif" | "atsp" | "difsp" | "vel";
export type Stats = Record<Stat, number>;
export const STATS: Stat[] = ["ps", "att", "dif", "atsp", "difsp", "vel"];
export const STAT_NAMES: Record<Stat | "precisione" | "elusione", string> = {
  ps: "PS", att: "ATTACCO", dif: "DIFESA", atsp: "ATT. SP.", difsp: "DIF. SP.", vel: "VELOCITÀ",
  precisione: "PRECISIONE", elusione: "ELUSIONE",
};

export type StatusCondition = "par" | "son" | "vel" | "sco" | "gel";
export type BattleWeather = "pioggia" | "sole" | "sabbia" | "grandine";
export type DamageClass = "fisica" | "speciale";
export const MOVE_CATEGORY_LABEL: Record<DamageClass | "stato", string> = {
  fisica: "Fisica", speciale: "Speciale", stato: "Stato",
};
export const STATUS_LABEL: Record<StatusCondition, string> = { par: "PAR", son: "SON", vel: "VEL", sco: "SCO", gel: "GEL" };
export const STATUS_COLOR: Record<StatusCondition, string> = { par: "#c8a800", son: "#8890a0", vel: "#a050c0", sco: "#e06030", gel: "#60b8e0" };

export type MoveEffect = {
  /** Modifica una statistica: bersaglio "nemico" o "se". */
  statistica?: Stat | "precisione" | "elusione";
  stadi?: number;
  bersaglio?: "nemico" | "se";
  /** Stato alterato inflitto. */
  stato?: StatusCondition;
  /** Probabilità in percentuale dell'effetto secondario (per le mosse di danno). */
  probabilita?: number;
  /** Frazione del danno recuperata (0.5 = metà). */
  assorbe?: number;
  /** Cura una frazione dei PS massimi di chi usa la mossa. */
  cura?: number;
  /** Frazione del danno subita come contraccolpo. */
  contraccolpo?: number;
};

export type MoveData = {
  nome: string;
  tipo: string;
  categoria: "danno" | "stato";
  /** Per le mosse di danno. Se omessa, la classe dipende dal tipo effettivo. */
  classeDanno?: DamageClass;
  potenza: number;
  precisione: number;
  pp: number;
  priorita?: number;
  effetto?: MoveEffect;
  /** Metadati della tabella di lotta di Emerald. */
  emerald?: {
    effetto: string;
    probabilita: number;
    bersaglio: string;
    flag: string[];
  };
  descrizione?: string;
  /** Animazione: "colpo", "fiamma", "foglie", "onda", "lampo", "polvere", "aura". */
  animazione?: string;
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

export type Growth = "veloce" | "medio-veloce" | "medio-lenta" | "lenta";

export type SpeciesData = {
  nome: string;
  tipi: string[];
  base: Stats;
  esperienza: number;
  cattura: number;
  crescita: Growth;
  mosse: [number, string][];
  evoluzione?: { livello: number; in: string };
  fronte: string;
  retro: string;
  mappa?: string;
  /** Striscia verticale di pose frontali quadrate, animata in lotta. */
  movimento?: string;
  descrizione?: string;
  /** Filtro di colore applicato agli sprite (per varianti): rotazione tinta in gradi, saturazione, luminosità. */
  tinta?: { rotazione?: number; saturazione?: number; luminosita?: number };
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

export type ItemData = {
  nome: string;
  tipo: "cura" | "sfera" | "stato" | "chiave" | "rianima";
  valore?: number;
  prezzo?: number;
  descrizione?: string;
  sprite?: string;
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

export type SpriteData = {
  immagine: string;
  larghezza?: number;
  altezza?: number;
  /** Foglio 3×4: colonne ferma/passo 1/passo 2, righe giù/sinistra/destra/su. */
  camminata?: boolean;
  /** Striscia di fotogrammi per gli sprite animati (orizzontale, o verticale con `verticale`). */
  fotogrammi?: number;
  verticale?: boolean;
  /** Durata di ogni fotogramma in millisecondi. */
  durata?: number;
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

export type BattleBackground = {
  cielo: string[];
  terreno: string[];
  piattaforma: string[];
  /** Immagine di un'arena: la fascia superiore fa da sfondo, quella inferiore da terreno. */
  immagine?: string;
  /** L'immagine occupa tutta la scena sopra il riquadro del dialogo. */
  quadro?: boolean;
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

/** Animazione a fotogrammi ricavata da un foglio: celle lette da sinistra a destra e dall'alto in basso. */
export type FrameAnimationData = {
  immagine: string;
  /** Dimensioni di un fotogramma in pixel. */
  larghezza: number;
  altezza: number;
  /** Indici dei fotogrammi in ordine di riproduzione; assente = tutte le celle del foglio. */
  fotogrammi?: number[];
  /** Durata di ogni fotogramma in millisecondi. */
  durata: number;
  /** Durate facoltative dei singoli elementi della sequenza. */
  durate?: number[];
  /** Ricomincia dall'inizio (vero se assente). */
  ciclo?: boolean;
  /** Pacchetto da cui viene la voce (cartella `pacchetti/<id>/`); reimportarlo la sostituisce. */
  pacchetto?: string;
};

export type TypeData = { colore: string };

/**
 * Parametri numerici delle formule di lotta, crescita e cattura (terza generazione).
 * Tutti facoltativi in `gioco.json`: i valori mancanti usano i default gen-3 di `DEFAULT_RULES`.
 * Modificabili dalla scheda Formule del Dex.
 */
export type RulesConfig = {
  /** Valore massimo dei geni (IV) sorteggiati per statistica. */
  ivMax: number;
  /** Bonus fisso sui PS massimi (oltre a livello). */
  psBonus: number;
  /** Bonus fisso sulle altre statistiche. */
  statBonus: number;
  /** Probabilità di brutto colpo = 1 su questo valore. */
  bruttoColpo: number;
  /** Moltiplicatore del danno con un brutto colpo. */
  bruttoColpoMolt: number;
  /** Bonus di tipo (STAB): danno ×questo se la mossa è dello stesso tipo di chi la usa. */
  stab: number;
  /** Termine additivo finale nella formula del danno. */
  dannoBase: number;
  /** Estremi della variazione casuale del danno, in percentuale. */
  dannoVarMin: number;
  dannoVarMax: number;
  /** Esperienza = base × livello ÷ questo divisore. */
  espDivisore: number;
  /** Moltiplicatore dell'esperienza contro gli allenatori. */
  espAllenatore: number;
  /** In cattura, moltiplicatore se il bersaglio dorme o è congelato. */
  catturaSonnoGelo: number;
  /** In cattura, moltiplicatore per gli altri stati alterati. */
  catturaAltroStato: number;
  /** Fuga: peso della velocità del giocatore. */
  fugaBase: number;
  /** Fuga: bonus per ogni tentativo. */
  fugaTentativo: number;
  /** La paralisi divide la velocità per questo valore. */
  velParalisi: number;
  /** La scottatura divide l'Attacco fisico per questo valore. */
  scottaturaMeta: number;
  /** Danno da veleno/scottatura a fine turno = PS max ÷ questo valore. */
  dannoStatoFrazione: number;
};

export type GameData = {
  nome: string;
  versione: string;
  mappe: string[];
  inizio: { mappa: string; spawn: string; direzione?: string };
  giocatore: {
    nome: string;
    sprite: string;
    soldi: number;
    /** Sprite (foglio 3×4) usato quando il giocatore corre. */
    corsa?: string;
    /** Striscia verticale di pose da lotta viste da dietro (quadrate). */
    lotta?: string;
  };
  /** Motivi usati per la transizione verso le lotte. */
  transizioni?: string[];
  sprite: Record<string, SpriteData>;
  /** Animazioni a fotogrammi (effetti, transizioni…), gestite dalla pagina Risorse.
   *  Le mosse le richiamano con il campo `animazione`. */
  animazioni?: Record<string, FrameAnimationData>;
  tipi: Record<string, TypeData>;
  /** efficacia[attaccante][difensore] = moltiplicatore (assente = 1). */
  efficacia: Record<string, Record<string, number>>;
  /** Tipi fisici per le mosse che seguono la classificazione predefinita. */
  fisici: string[];
  mosse: Record<string, MoveData>;
  specie: Record<string, SpeciesData>;
  /** Sostituzioni per gli ID delle specie ritirate da questo mondo, usate nei salvataggi. */
  sostituzioniSpecie?: Record<string, string>;
  oggetti: Record<string, ItemData>;
  /** Oggetti chiave per le azioni nei luoghi attrezzati. */
  esplorazione?: { navigazione?: string; pesca?: string };
  /** Sfondo per le lotte: colori del cielo/terreno. */
  sfondi?: Record<string, BattleBackground>;
  /** Parametri delle formule (lotta, crescita, cattura). Assente = default gen-3. */
  regole?: Partial<RulesConfig>;
};
