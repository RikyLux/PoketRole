/** Formato di `gioco.json`, il database del progetto (specie, mosse, oggetti, sprite, partenza). */

export type Stat = "ps" | "att" | "dif" | "atsp" | "difsp" | "vel";
export type Stats = Record<Stat, number>;
export const STATS: Stat[] = ["ps", "att", "dif", "atsp", "difsp", "vel"];
export const STAT_NAMES: Record<Stat | "precisione" | "elusione", string> = {
  ps: "PS", att: "ATTACCO", dif: "DIFESA", atsp: "ATT. SP.", difsp: "DIF. SP.", vel: "VELOCITÀ",
  precisione: "PRECISIONE", elusione: "ELUSIONE",
};

export type StatusCondition = "par" | "son" | "vel" | "sco" | "gel";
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
  potenza: number;
  precisione: number;
  pp: number;
  priorita?: number;
  effetto?: MoveEffect;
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
  /** Tipi le cui mosse usano Attacco e Difesa (il resto usa le statistiche speciali, come nella terza generazione). */
  fisici: string[];
  mosse: Record<string, MoveData>;
  specie: Record<string, SpeciesData>;
  oggetti: Record<string, ItemData>;
  /** Sfondo per le lotte: colori del cielo/terreno. */
  sfondi?: Record<string, BattleBackground>;
};
