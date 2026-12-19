/** Regole di lotta e crescita ispirate alla terza generazione. Funzioni pure, senza DOM. */
import { STATS, type GameData, type Growth, type MoveData, type Stat, type Stats, type StatusCondition } from "./data.ts";

export type Rng = () => number;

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
  const result = {} as Stats;
  for (const stat of STATS) {
    const core = Math.floor(((2 * species.base[stat] + creature.iv[stat]) * creature.livello) / 100);
    result[stat] = stat === "ps" ? core + creature.livello + 10 : core + 5;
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

let uidCounter = 0;

export function createCreature(data: GameData, specie: string, level: number, rng: Rng = Math.random, ot?: string): Creature {
  const species = data.specie[specie];
  if (!species) throw new Error(`Specie sconosciuta: ${specie}`);
  const iv = {} as Stats;
  for (const stat of STATS) iv[stat] = randomInt(rng, 0, 31);
  // Le ultime quattro mosse imparabili fino al livello attuale, come in natura.
  const known: string[] = [];
  for (const [at, id] of species.mosse) {
    if (at > level || !data.mosse[id] || known.includes(id)) continue;
    known.push(id);
    if (known.length > 4) known.shift();
  }
  const creature: Creature = {
    uid: `${Date.now().toString(36)}-${(uidCounter++).toString(36)}-${Math.floor(rng() * 1e6).toString(36)}`,
    specie,
    livello: level,
    exp: expForLevel(species.crescita, level),
    ps: 0,
    iv,
    mosse: known.map((id) => ({ id, pp: data.mosse[id]!.pp })),
    ot,
  };
  creature.ps = maxHp(data, creature);
  return creature;
}

export function healCreature(data: GameData, creature: Creature) {
  creature.ps = maxHp(data, creature);
  delete creature.stato;
  delete creature.sonno;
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

export type Fighter = { creature: Creature; stages: Stages };

export function effectiveSpeed(data: GameData, fighter: Fighter) {
  let speed = computeStats(data, fighter.creature).vel * stageMultiplier(fighter.stages.vel);
  if (fighter.creature.stato === "par") speed /= 4;
  return Math.floor(speed);
}

export type DamageResult = { damage: number; critical: boolean; effectiveness: number };

/** Formula del danno della terza generazione: la categoria dipende dal tipo della mossa. */
export function computeDamage(data: GameData, attacker: Fighter, defender: Fighter, move: MoveData, rng: Rng, options: { critical?: boolean; random?: number } = {}): DamageResult {
  const effectiveness = typeMultiplier(data, move.tipo, data.specie[defender.creature.specie]!.tipi);
  if (move.categoria !== "danno" || move.potenza <= 0 || effectiveness === 0) return { damage: 0, critical: false, effectiveness };
  const physical = data.fisici.includes(move.tipo);
  const a = computeStats(data, attacker.creature);
  const d = computeStats(data, defender.creature);
  const critical = options.critical ?? rng() < 1 / 16;
  const attackStage = physical ? attacker.stages.att : attacker.stages.atsp;
  const defenseStage = physical ? defender.stages.dif : defender.stages.difsp;
  // Un brutto colpo ignora i cali dell'attaccante e i potenziamenti del difensore.
  let attack = (physical ? a.att : a.atsp) * stageMultiplier(critical ? Math.max(0, attackStage) : attackStage);
  const defense = (physical ? d.dif : d.difsp) * stageMultiplier(critical ? Math.min(0, defenseStage) : defenseStage);
  if (physical && attacker.creature.stato === "sco") attack /= 2;
  const level = attacker.creature.livello;
  let damage = Math.floor(Math.floor((Math.floor((2 * level) / 5 + 2) * move.potenza * Math.floor(attack)) / Math.max(1, Math.floor(defense))) / 50) + 2;
  if (critical) damage *= 2;
  if (data.specie[attacker.creature.specie]!.tipi.includes(move.tipo)) damage = Math.floor(damage * 1.5);
  damage = Math.floor(damage * effectiveness);
  const random = options.random ?? randomInt(rng, 85, 100);
  damage = Math.floor((damage * random) / 100);
  return { damage: Math.max(1, damage), critical, effectiveness };
}

export function moveHits(move: MoveData, attacker: Fighter, defender: Fighter, rng: Rng) {
  if (!move.precisione || move.precisione >= 1000) return true;
  const chance = move.precisione * accuracyMultiplier(attacker.stages.precisione - defender.stages.elusione);
  return rng() * 100 < chance;
}

/** Restituisce il numero di scosse (0–3) e se la cattura è riuscita (formula della terza generazione). */
export function catchAttempt(data: GameData, target: Creature, ballBonus: number, rng: Rng) {
  const max = maxHp(data, target);
  const rate = data.specie[target.specie]?.cattura ?? 45;
  let a = Math.floor(((3 * max - 2 * target.ps) * rate * ballBonus) / (3 * max));
  if (target.stato === "son" || target.stato === "gel") a *= 2;
  else if (target.stato) a = Math.floor(a * 1.5);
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

export function escapeAttempt(playerSpeed: number, enemySpeed: number, attempts: number, rng: Rng) {
  if (playerSpeed >= enemySpeed) return true;
  const odds = Math.floor((playerSpeed * 128) / Math.max(1, enemySpeed)) + 30 * attempts;
  return odds > 255 || Math.floor(rng() * 256) < odds;
}

export function experienceYield(data: GameData, defeated: Creature, trainer: boolean, participants: number) {
  const base = data.specie[defeated.specie]?.esperienza ?? 50;
  let exp = Math.floor((base * defeated.livello) / 7);
  if (trainer) exp = Math.floor(exp * 1.5);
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
  return Math.max(1, Math.floor(maxHp(data, creature) / 8));
}
