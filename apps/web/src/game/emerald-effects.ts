import type { BattleWeather, GameData, MoveData } from "../shared/data.ts";
import { maxHp, randomInt, type Creature, type Rng, type Stages } from "../shared/rules.ts";

type StatChange = [keyof Stages, number];

export const statusChanges: Record<string, StatChange[]> = {
  EFFECT_TICKLE: [["att", -1], ["dif", -1]],
  EFFECT_COSMIC_POWER: [["dif", 1], ["difsp", 1]],
  EFFECT_BULK_UP: [["att", 1], ["dif", 1]],
  EFFECT_CALM_MIND: [["atsp", 1], ["difsp", 1]],
  EFFECT_DRAGON_DANCE: [["att", 1], ["vel", 1]],
};

export const hitChanges: Record<string, StatChange[]> = {
  EFFECT_SUPERPOWER: [["att", -1], ["dif", -1]],
  EFFECT_ALL_STATS_UP_HIT: [["att", 1], ["dif", 1], ["atsp", 1], ["difsp", 1], ["vel", 1]],
};

export const chargingEffects = new Set([
  "EFFECT_RAZOR_WIND", "EFFECT_SEMI_INVULNERABLE", "EFFECT_SKULL_BASH", "EFFECT_SKY_ATTACK", "EFFECT_SOLAR_BEAM",
]);

/** Moltiplicatori per le mosse che raggiungono un bersaglio durante la preparazione. */
const airborne = { "emerald-gust": 2, "emerald-twister": 2, "emerald-thunder": 1, "emerald-sky-uppercut": 1 };
export const vulnerableTo: Record<string, Record<string, number>> = {
  "emerald-fly": airborne,
  "emerald-bounce": airborne,
  "emerald-dig": { "emerald-earthquake": 2, "emerald-magnitude": 2 },
  "emerald-dive": { "emerald-surf": 2, "emerald-whirlpool": 2 },
};

export const weatherMoves = {
  EFFECT_RAIN_DANCE: "pioggia",
  EFFECT_SUNNY_DAY: "sole",
  EFFECT_SANDSTORM: "sabbia",
  EFFECT_HAIL: "grandine",
} as const;
const weatherTypes: Record<BattleWeather, string> = { pioggia: "Acqua", sole: "Fuoco", sabbia: "Roccia", grandine: "Ghiaccio" };

const hiddenPowerStats = ["ps", "att", "dif", "vel", "atsp", "difsp"] as const;
const hiddenPowerTypes = ["Lotta", "Volante", "Veleno", "Terra", "Roccia", "Coleottero", "Spettro", "Acciaio", "Fuoco", "Acqua", "Erba", "Elettro", "Psico", "Ghiaccio", "Drago", "Buio"];

function hiddenPower(move: MoveData, creature: Creature): MoveData {
  const type = hiddenPowerStats.reduce((bits, stat, i) => bits + ((creature.iv[stat] & 1) << i), 0);
  const power = hiddenPowerStats.reduce((bits, stat, i) => bits + (((creature.iv[stat] >> 1) & 1) << i), 0);
  return { ...move, tipo: hiddenPowerTypes[Math.floor(type * 15 / 63)]!, potenza: 30 + Math.floor(power * 40 / 63) };
}

export function resolveMoveType(move: MoveData, creature: Creature, weather?: BattleWeather): MoveData {
  const effect = move.emerald?.effetto;
  if (effect === "EFFECT_HIDDEN_POWER") return hiddenPower(move, creature);
  if (effect === "EFFECT_WEATHER_BALL" && weather) return { ...move, tipo: weatherTypes[weather] };
  return move;
}

export function magnitude(rng: Rng) {
  const levels = [
    { limit: 5, power: 10 }, { limit: 15, power: 30 }, { limit: 35, power: 50 }, { limit: 65, power: 70 },
    { limit: 85, power: 90 }, { limit: 95, power: 110 }, { limit: 100, power: 150 },
  ];
  const roll = randomInt(rng, 0, 99);
  const index = levels.findIndex(({ limit }) => roll < limit);
  return { level: index + 4, power: levels[index]!.power };
}

export function hitCount(effect: string, rng: Rng) {
  switch (effect) {
    case "EFFECT_DOUBLE_HIT":
    case "EFFECT_TWINEEDLE":
      return 2;
    case "EFFECT_TRIPLE_KICK":
      return 3;
    case "EFFECT_MULTI_HIT":
      return [2, 2, 2, 3, 3, 3, 4, 5][randomInt(rng, 0, 7)]!;
    default:
      return 1;
  }
}

export function fixedDamage(effect: string, attacker: Creature, defender: Creature, rng: Rng) {
  switch (effect) {
    case "EFFECT_LEVEL_DAMAGE": return attacker.livello;
    case "EFFECT_SONICBOOM": return 20;
    case "EFFECT_DRAGON_RAGE": return 40;
    case "EFFECT_PSYWAVE": return Math.floor(attacker.livello * randomInt(rng, 5, 15) / 10);
    case "EFFECT_SUPER_FANG": return Math.max(1, Math.floor(defender.ps / 2));
    case "EFFECT_OHKO": return defender.ps;
    case "EFFECT_ENDEAVOR": return Math.max(0, defender.ps - attacker.ps);
    default: return undefined;
  }
}

export function movePower(data: GameData, move: MoveData, attacker: Creature, hit: number) {
  switch (move.emerald?.effetto) {
    case "EFFECT_TRIPLE_KICK":
      return move.potenza * hit;
    case "EFFECT_ERUPTION":
      return Math.max(1, Math.floor(move.potenza * attacker.ps / maxHp(data, attacker)));
    case "EFFECT_FLAIL": {
      const hp = Math.floor(48 * attacker.ps / maxHp(data, attacker));
      const powers = [[1, 200], [4, 150], [9, 100], [16, 80], [32, 40], [48, 20]] as const;
      return powers.find(([limit]) => hp <= limit)?.[1] ?? 20;
    }
    default:
      return move.potenza;
  }
}

export const flinchEffects = new Set([
  "EFFECT_FLINCH_HIT", "EFFECT_FLINCH_MINIMIZE_HIT", "EFFECT_FAKE_OUT", "EFFECT_SNORE", "EFFECT_TWISTER", "EFFECT_SKY_ATTACK",
]);
