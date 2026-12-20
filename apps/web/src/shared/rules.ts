/** Regole di lotta e crescita ispirate alla terza generazione. Funzioni pure, senza DOM. */
import { STATS, type BattleWeather, type DamageClass, type GameData, type Growth, type MoveData, type RulesConfig, type Stat, type Stats, type StatusCondition } from "./data.ts";

export type Rng = () => number;

/** Valori gen-3 usati quando `gioco.json` non li sovrascrive in `regole`. */
export const DEFAULT_RULES: RulesConfig = {
  ivMax: 31,
  psBonus: 10,
  statBonus: 5,
  bruttoColpo: 16,
  bruttoColpoMolt: 2,
  stab: 1.5,
  dannoBase: 2,
  dannoVarMin: 85,
  dannoVarMax: 100,
  espDivisore: 7,
  espAllenatore: 1.5,
  catturaSonnoGelo: 2,
  catturaAltroStato: 1.5,
  fugaBase: 128,
  fugaTentativo: 30,
  velParalisi: 4,
  scottaturaMeta: 2,
  dannoStatoFrazione: 8,
};

/** Parametri effettivi: i default gen-3 con sopra gli override di `gioco.json`. */
export function rulesOf(data: { regole?: Partial<RulesConfig> }): RulesConfig {
  return { ...DEFAULT_RULES, ...data.regole };
}

/** Descrizione dei parametri per la scheda Formule, raggruppati per area. */
export const RULE_GROUPS: { titolo: string; voci: { chiave: keyof RulesConfig; nome: string; aiuto?: string; passo?: number; min?: number }[] }[] = [
  {
    titolo: "Statistiche",
    voci: [
      { chiave: "ivMax", nome: "IV massimi", aiuto: "Geni individuali sorteggiati 0–questo valore", passo: 1 },
      { chiave: "psBonus", nome: "Bonus PS", aiuto: "Aggiunto ai PS massimi oltre al livello", passo: 1 },
      { chiave: "statBonus", nome: "Bonus statistiche", aiuto: "Aggiunto alle altre statistiche", passo: 1 },
    ],
  },
  {
    titolo: "Danno",
    voci: [
      { chiave: "bruttoColpo", nome: "Brutto colpo (1 su…)", aiuto: "Probabilità = 1 diviso questo numero", passo: 1, min: 1 },
      { chiave: "bruttoColpoMolt", nome: "Moltiplicatore brutto colpo", passo: 0.1 },
      { chiave: "stab", nome: "Bonus di tipo (STAB)", aiuto: "Mossa dello stesso tipo di chi la usa", passo: 0.1 },
      { chiave: "dannoBase", nome: "Termine fisso", aiuto: "Sommato alla fine della formula del danno", passo: 1 },
      { chiave: "dannoVarMin", nome: "Variazione minima %", passo: 1 },
      { chiave: "dannoVarMax", nome: "Variazione massima %", passo: 1 },
      { chiave: "scottaturaMeta", nome: "Divisore attacco scottato", passo: 0.5, min: 1 },
    ],
  },
  {
    titolo: "Esperienza",
    voci: [
      { chiave: "espDivisore", nome: "Divisore esperienza", aiuto: "base × livello ÷ questo", passo: 1, min: 1 },
      { chiave: "espAllenatore", nome: "Bonus allenatori", passo: 0.1 },
    ],
  },
  {
    titolo: "Cattura",
    voci: [
      { chiave: "catturaSonnoGelo", nome: "Bonus sonno/gelo", passo: 0.5 },
      { chiave: "catturaAltroStato", nome: "Bonus altri stati", passo: 0.5 },
    ],
  },
  {
    titolo: "Fuga e stati",
    voci: [
      { chiave: "fugaBase", nome: "Peso velocità in fuga", passo: 1 },
      { chiave: "fugaTentativo", nome: "Bonus per tentativo di fuga", passo: 1 },
      { chiave: "velParalisi", nome: "Divisore velocità (paralisi)", passo: 1, min: 1 },
      { chiave: "dannoStatoFrazione", nome: "Danno veleno/scottatura (PS ÷…)", passo: 1, min: 1 },
    ],
  },
];

export type MoveSlot = { id: string; pp: number };

export type Creature = {
  uid: string;
  specie: string;
  soprannome?: string;
  livello: number;
  exp: number;
  ps: number;
  iv: Stats;
  stato?: StatusCondition;
  /** Il contatore del danno di Tossina riparte quando la creatura entra in campo. */
  tossina?: boolean;
  /** Turni di sonno rimanenti. */
  sonno?: number;
  mosse: MoveSlot[];
  ot?: string;
};

export function randomInt(rng: Rng, min: number, max: number) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function expForLevel(growth: Growth, level: number) {
  const n = Math.max(1, Math.min(100, level));
  if (n === 1) return 0;
  switch (growth) {
    case "veloce": return Math.floor((4 * n ** 3) / 5);
    case "medio-veloce": return n ** 3;
    case "medio-lenta": return Math.max(0, Math.floor((6 / 5) * n ** 3 - 15 * n ** 2 + 100 * n - 140));
    case "lenta": return Math.floor((5 * n ** 3) / 4);
  }
}

export function computeStats(data: GameData, creature: Pick<Creature, "specie" | "livello" | "iv">): Stats {
  const species = data.specie[creature.specie];
  if (!species) throw new Error(`Specie sconosciuta: ${creature.specie}`);
  const r = rulesOf(data);
  const result = {} as Stats;
  for (const stat of STATS) {
    const core = Math.floor(((2 * species.base[stat] + creature.iv[stat]) * creature.livello) / 100);
    result[stat] = stat === "ps" ? core + creature.livello + r.psBonus : core + r.statBonus;
  }
  return result;
}

export function maxHp(data: GameData, creature: Creature) {
  return computeStats(data, creature).ps;
}

export function displayName(data: GameData, creature: Creature) {
  return (creature.soprannome || data.specie[creature.specie]?.nome || creature.specie).toUpperCase();
}

/** Mosse imparate esattamente al livello indicato. */
export function movesAtLevel(data: GameData, specie: string, level: number) {
  return (data.specie[specie]?.mosse ?? []).filter(([at]) => at === level).map(([, id]) => id).filter((id) => data.mosse[id]);
}

export function initialMoves(data: GameData, specie: string, level: number): MoveSlot[] {
  const known: MoveSlot[] = [];
  for (const [at, id] of data.specie[specie]?.mosse ?? []) {
    const move = data.mosse[id];
    if (at > level || !move || known.some((slot) => slot.id === id)) continue;
    known.push({ id, pp: move.pp });
    if (known.length > 4) known.shift();
  }
  return known;
}

let uidCounter = 0;

export function createCreature(data: GameData, specie: string, level: number, rng: Rng = Math.random, ot?: string): Creature {
  const species = data.specie[specie];
  if (!species) throw new Error(`Specie sconosciuta: ${specie}`);
  const iv = {} as Stats;
  const ivMax = rulesOf(data).ivMax;
  for (const stat of STATS) iv[stat] = randomInt(rng, 0, ivMax);
  const creature: Creature = {
    uid: `${Date.now().toString(36)}-${(uidCounter++).toString(36)}-${Math.floor(rng() * 1e6).toString(36)}`,
    specie,
    livello: level,
    exp: expForLevel(species.crescita, level),
    ps: 0,
    iv,
    mosse: initialMoves(data, specie, level),
    ot,
  };
  creature.ps = maxHp(data, creature);
  return creature;
}

export function healCreature(data: GameData, creature: Creature) {
  creature.ps = maxHp(data, creature);
  delete creature.stato;
  delete creature.sonno;
  delete creature.tossina;
  for (const move of creature.mosse) move.pp = data.mosse[move.id]?.pp ?? move.pp;
}

export function typeMultiplier(data: GameData, moveType: string, defenderTypes: string[]) {
  let multiplier = 1;
  for (const type of defenderTypes) multiplier *= data.efficacia[moveType]?.[type] ?? 1;
  return multiplier;
}

export type Stages = Record<Stat | "precisione" | "elusione", number>;
export const emptyStages = (): Stages => ({ ps: 0, att: 0, dif: 0, atsp: 0, difsp: 0, vel: 0, precisione: 0, elusione: 0 });

export function stageMultiplier(stage: number) {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

export function accuracyMultiplier(stage: number) {
  return stage >= 0 ? (3 + stage) / 3 : 3 / (3 - stage);
}

export type Fighter = { creature: Creature; stages: Stages; concentrazione?: boolean };

export function effectiveSpeed(data: GameData, fighter: Fighter) {
  let speed = computeStats(data, fighter.creature).vel * stageMultiplier(fighter.stages.vel);
  if (fighter.creature.stato === "par") speed /= rulesOf(data).velParalisi;
  return Math.floor(speed);
}

export type DamageResult = { damage: number; critical: boolean; effectiveness: number };

export function moveCategory(data: Pick<GameData, "fisici">, move: Pick<MoveData, "categoria" | "classeDanno" | "tipo">): DamageClass | "stato" {
  if (move.categoria === "stato") return "stato";
  return move.classeDanno ?? (data.fisici?.includes(move.tipo) ? "fisica" : "speciale");
}

/** Formula del danno della terza generazione con classe per mossa facoltativa. */
export function computeDamage(data: GameData, attacker: Fighter, defender: Fighter, move: MoveData, rng: Rng, options: {
  critical?: boolean; random?: number; damage?: number; weather?: BattleWeather; multiplier?: number; typeless?: boolean;
} = {}): DamageResult {
  const r = rulesOf(data);
  const effectiveness = options.typeless ? 1 : typeMultiplier(data, move.tipo, data.specie[defender.creature.specie]!.tipi);
  if (move.categoria !== "danno" || move.potenza <= 0 || effectiveness === 0) return { damage: 0, critical: false, effectiveness };
  if (options.damage !== undefined) return { damage: options.damage, critical: false, effectiveness: 1 };
  const physical = moveCategory(data, move) === "fisica";
  const a = computeStats(data, attacker.creature);
  const d = computeStats(data, defender.creature);
  const highCritical = ["EFFECT_HIGH_CRITICAL", "EFFECT_SKY_ATTACK", "EFFECT_BLAZE_KICK", "EFFECT_POISON_TAIL"].includes(move.emerald?.effetto ?? "");
  const criticalStage = (attacker.concentrazione ? 2 : 0) + Number(highCritical);
  const critical = options.critical ?? rng() < 1 / ([r.bruttoColpo, 8, 4, 3][criticalStage]!);
  const attackStage = physical ? attacker.stages.att : attacker.stages.atsp;
  const defenseStage = physical ? defender.stages.dif : defender.stages.difsp;
  // Un brutto colpo ignora i cali dell'attaccante e i potenziamenti del difensore.
  let attack = (physical ? a.att : a.atsp) * stageMultiplier(critical ? Math.max(0, attackStage) : attackStage);
  let defense = physical ? d.dif : d.difsp;
  if (physical && move.emerald?.effetto === "EFFECT_EXPLOSION") defense = Math.floor(defense / 2);
  defense *= stageMultiplier(critical ? Math.min(0, defenseStage) : defenseStage);
  if (physical && attacker.creature.stato === "sco") attack /= r.scottaturaMeta;
  const level = attacker.creature.livello;
  let damage = Math.floor(Math.floor((Math.floor((2 * level) / 5 + 2) * move.potenza * Math.floor(attack)) / Math.max(1, Math.floor(defense))) / 50);
  const weather = options.weather;
  if ((weather === "sole" && move.tipo === "Fuoco") || (weather === "pioggia" && move.tipo === "Acqua")) {
    damage = Math.floor(damage * 1.5);
  } else if ((weather === "sole" && move.tipo === "Acqua") || (weather === "pioggia" && move.tipo === "Fuoco")
      || (weather && weather !== "sole" && move.emerald?.effetto === "EFFECT_SOLAR_BEAM")) {
    damage = Math.floor(damage / 2);
  }
  damage += r.dannoBase;
  damage *= options.multiplier ?? 1;
  if ((weather && move.emerald?.effetto === "EFFECT_WEATHER_BALL")
      || (move.emerald?.effetto === "EFFECT_FACADE" && ["par", "vel", "sco"].includes(attacker.creature.stato ?? ""))) {
    damage *= 2;
  }
  if (critical) damage = Math.floor(damage * r.bruttoColpoMolt);
  if (!options.typeless && data.specie[attacker.creature.specie]!.tipi.includes(move.tipo)) damage = Math.floor(damage * r.stab);
  damage = Math.floor(damage * effectiveness);
  const random = options.random ?? randomInt(rng, r.dannoVarMin, r.dannoVarMax);
  damage = Math.floor((damage * random) / 100);
  return { damage: Math.max(1, damage), critical, effectiveness };
}

export function moveHits(move: MoveData, attacker: Fighter, defender: Fighter, rng: Rng) {
  if (!move.precisione || move.precisione >= 1000 || ["EFFECT_ALWAYS_HIT", "EFFECT_VITAL_THROW"].includes(move.emerald?.effetto ?? "")) return true;
  const stages = attacker.stages.precisione - defender.stages.elusione;
  const chance = move.precisione * accuracyMultiplier(move.emerald ? Math.max(-6, Math.min(6, stages)) : stages);
  return rng() * 100 < chance;
}

/** Restituisce il numero di scosse (0–3) e se la cattura è riuscita (formula della terza generazione). */
export function catchAttempt(data: GameData, target: Creature, ballBonus: number, rng: Rng) {
  const r = rulesOf(data);
  const max = maxHp(data, target);
  const rate = data.specie[target.specie]?.cattura ?? 45;
  let a = Math.floor(((3 * max - 2 * target.ps) * rate * ballBonus) / (3 * max));
  if (target.stato === "son" || target.stato === "gel") a = Math.floor(a * r.catturaSonnoGelo);
  else if (target.stato) a = Math.floor(a * r.catturaAltroStato);
  if (a >= 255) return { shakes: 3, caught: true };
  a = Math.max(1, a);
  const b = Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680 / a))))));
  let shakes = 0;
  for (let i = 0; i < 4; i++) {
    if (Math.floor(rng() * 65536) >= b) return { shakes: Math.min(3, shakes), caught: false };
    shakes++;
  }
  return { shakes: 3, caught: true };
}

export function escapeAttempt(playerSpeed: number, enemySpeed: number, attempts: number, rng: Rng, rules: RulesConfig = DEFAULT_RULES) {
  if (playerSpeed >= enemySpeed) return true;
  const odds = Math.floor((playerSpeed * rules.fugaBase) / Math.max(1, enemySpeed)) + rules.fugaTentativo * attempts;
  return odds > 255 || Math.floor(rng() * 256) < odds;
}

export function experienceYield(data: GameData, defeated: Creature, trainer: boolean, participants: number) {
  const r = rulesOf(data);
  const base = data.specie[defeated.specie]?.esperienza ?? 50;
  let exp = Math.floor((base * defeated.livello) / r.espDivisore);
  if (trainer) exp = Math.floor(exp * r.espAllenatore);
  return Math.max(1, Math.floor(exp / Math.max(1, participants)));
}

/** Aggiunge esperienza e restituisce i livelli raggiunti uno per uno. */
export function addExperience(data: GameData, creature: Creature, amount: number) {
  const species = data.specie[creature.specie]!;
  creature.exp += amount;
  const levels: number[] = [];
  while (creature.livello < 100 && creature.exp >= expForLevel(species.crescita, creature.livello + 1)) {
    levels.push(++creature.livello);
  }
  return levels;
}

/** Aumenta di un livello aggiornando i PS (mantiene la differenza dal massimo). */
export function levelUpStats(data: GameData, creature: Creature, before: Stats) {
  const after = computeStats(data, creature);
  if (creature.ps > 0) creature.ps = Math.min(after.ps, creature.ps + (after.ps - before.ps));
  return after;
}

export function expProgress(data: GameData, creature: Creature) {
  const growth = data.specie[creature.specie]!.crescita;
  const current = expForLevel(growth, creature.livello);
  const next = expForLevel(growth, creature.livello + 1);
  return creature.livello >= 100 ? 1 : Math.max(0, Math.min(1, (creature.exp - current) / Math.max(1, next - current)));
}

export function statusDamage(data: GameData, creature: Creature) {
  if (creature.stato !== "vel" && creature.stato !== "sco") return 0;
  return Math.max(1, Math.floor(maxHp(data, creature) / rulesOf(data).dannoStatoFrazione));
}
