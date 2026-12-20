import { animationFrames, frameAt, spriteFrame, type FrameRect } from "../shared/animation.ts";
import { MOVE_CATEGORY_LABEL, STATS, STAT_NAMES, STATUS_COLOR, STATUS_LABEL, type BattleWeather, type GameData, type MoveData, type Stat, type StatusCondition } from "../shared/data.ts";
import {
  addExperience, catchAttempt, computeDamage, computeStats, displayName, effectiveSpeed, emptyStages, escapeAttempt,
  expProgress, experienceYield, levelUpStats, maxHp, moveCategory, moveHits, movesAtLevel, randomInt, rulesOf, stageMultiplier, statusDamage, typeMultiplier,
  type Creature, type Fighter, type Stages,
} from "../shared/rules.ts";
import { art, pixelEllipse } from "./art.ts";
import { cry, play } from "./audio.ts";
import {
  chargingEffects, fixedDamage, flinchEffects, hitChanges, hitCount, magnitude, movePower, resolveMoveType, statusChanges,
  vulnerableTo, weatherMoves,
} from "./emerald-effects.ts";
import { drawMini, drawText, drawTextFit, drawTextRight, TEXT_BATTLE, TEXT_DARK, textWidth } from "./font.ts";
import type { Game, Scene } from "./game.ts";
import { PartyScreen, BagScreen } from "./menus.ts";
import { ListMenu, PromiseWidget, SCREEN_W, drawCursor, drawWindow } from "./ui.ts";
import { PICTURE_KEYS, crop, type Picture } from "./world.ts";

export type BattleOutcome = "vinto" | "perso" | "fuga" | "catturato";

export type BattleOptions = {
  kind: "selvatico" | "allenatore";
  enemies: Creature[];
  background: string;
  weather?: BattleWeather;
  trainer?: { name: string; sprite?: string; reward: number; defeatText: string };
};

const STRUGGLE: MoveData = { nome: "Scontro", tipo: "Normale", categoria: "danno", potenza: 50, precisione: 1000, pp: 1, effetto: { contraccolpo: 0.25 } };

const BACKGROUNDS: Record<string, { cielo: string[]; terreno: string[]; piattaforma: string[] }> = {
  prato: { cielo: ["#e8f8f0", "#d8f0e8", "#c8e8e0"], terreno: ["#b0d880", "#a0d070", "#98c868", "#90c060"], piattaforma: ["#508838", "#78b850", "#98d068", "#b8e888"] },
  erba: { cielo: ["#e0f0d8", "#d0e8c8", "#c0e0b8"], terreno: ["#88c058", "#80b850", "#78b048", "#70a840"], piattaforma: ["#3c7028", "#5c9838", "#78b048", "#98c860"] },
  interno: { cielo: ["#f0e0c8", "#e8d8c0", "#e0d0b8"], terreno: ["#d8b888", "#d0b080", "#c8a878", "#c0a070"], piattaforma: ["#8c6840", "#b89060", "#d0a870", "#e8c890"] },
  acqua: { cielo: ["#e0f0f8", "#d0e8f8", "#c0e0f0"], terreno: ["#70b8e0", "#68b0d8", "#60a8d0", "#58a0c8"], piattaforma: ["#2c6890", "#4890b8", "#68b0d8", "#90d0f0"] },
};

type Side = {
  fighter?: Fighter;
  volatile: {
    turns: number;
    acted?: boolean;
    flinch?: boolean;
    confusion?: number;
    protection?: boolean;
    protectUses?: number;
    toxicTurns?: number;
    seeded?: boolean;
    drowsy?: number;
    minimized?: boolean;
    charging?: string;
    recharging?: string;
  };
  shownHp: number;
  shownExp: number;
  offsetX: number;
  offsetY: number;
  visible: boolean;
  scale: number;
  white: boolean;
  flicker: number;
  boxOffset: number;
  lunge: number;
  participants: Set<string>;
};

const newSide = (): Side => ({ volatile: { turns: 0 }, shownHp: 0, shownExp: 0, offsetX: 0, offsetY: 0, visible: false, scale: 1, white: false, flicker: 0, boxOffset: 200, lunge: 0, participants: new Set() });

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number };

export async function battle(game: Game, options: BattleOptions): Promise<BattleOutcome> {
  const scene = new BattleScene(game, options);
  const snapshot = document.createElement("canvas");
  snapshot.width = game.canvas.width;
  snapshot.height = game.canvas.height;
  snapshot.getContext("2d")!.drawImage(game.canvas, 0, 0);
  scene.snapshot = snapshot;
  game.music("lotta");
  play("encounter");
  game.flash = 24;
  await game.wait(24);
  game.pushScene(scene);
  const outcome = await scene.run();
  await game.fade(1, 16);
  game.popScene(scene);
  if (outcome !== "perso") {
    await scene.evolutions();
    game.music(game.mapMusic);
    await game.fade(0, 16);
  }
  return outcome;
}

class BattleScene implements Scene {
  snapshot?: HTMLCanvasElement;
  enemy = newSide();
  player = newSide();
  intro = 0;
  transition = 0;
  trainerX = -80;
  playerTrainerX = 200;
  showPlayerTrainer = true;
  showEnemyTrainer = false;
  sphere?: { x: number; y: number; open: boolean; shake: number };
  particles: Particle[] = [];
  /** Animazione a fotogrammi della mossa in corso. */
  effect?: { picture: Picture; rects: FrameRect[]; durations: number[]; total: number; loop: boolean; start: number; x: number; y: number };
  /** Motivo della transizione d'ingresso (da `transizioni` di gioco.json). */
  transitionPattern?: Picture;
  /** Fotogramma della posa da lotta del giocatore (lancio della sfera). */
  playerPose = 0;
  textBox = true;
  escapeAttempts = 0;
  enemyIndex = 0;
  leveled = new Set<string>();
  private data: GameData;
  private weather?: { kind: BattleWeather; turns: number };

  constructor(private game: Game, private options: BattleOptions) {
    this.data = game.world.data;
    if (options.weather) this.weather = { kind: options.weather, turns: Infinity };
    const patterns = (this.data.transizioni ?? []).map((_, index) => game.world.pictures.get(PICTURE_KEYS.transition(index))).filter(Boolean) as Picture[];
    if (patterns.length) this.transitionPattern = patterns[Math.floor(Math.random() * patterns.length)];
  }

  // ————————————————————————————————————————— Utilità

  private get party() {
    return this.game.state.squadra;
  }

  private name(side: Side) {
    const creature = side.fighter!.creature;
    const base = displayName(this.data, creature);
    if (side === this.player) return base;
    return this.options.kind === "selvatico" ? `${base} selvatico` : `${base} nemico`;
  }

  private say(text: string, wait = false) {
    return this.game.say(text, { style: "lotta", auto: wait ? undefined : 50 });
  }

  private async animateTo(setter: (t: number) => void, frames: number) {
    await this.game.animate((frame) => {
      setter(Math.min(1, (frame + 1) / frames));
      return frame + 1 >= frames;
    });
  }

  private async drainHp(side: Side) {
    const creature = side.fighter!.creature;
    const target = creature.ps;
    const max = maxHp(this.data, creature);
    const perFrame = Math.max(max / 48, 0.25);
    await this.game.animate(() => {
      if (side.shownHp > target) side.shownHp = Math.max(target, side.shownHp - perFrame);
      else side.shownHp = Math.min(target, side.shownHp + perFrame);
      return Math.abs(side.shownHp - target) < 0.01;
    });
    side.shownHp = target;
  }

  private art(creature: Creature) {
    return this.game.world.creatureArt.get(creature.specie)!;
  }

  // ————————————————————————————————————————— Flusso principale

  async run(): Promise<BattleOutcome> {
    const game = this.game;
    const firstEnemy = this.options.enemies[0]!;
    if (!game.state.visti.includes(firstEnemy.specie)) game.state.visti.push(firstEnemy.specie);
    // Transizione a barre sull'immagine del mondo.
    await this.animateTo((t) => { this.transition = t; }, 36);
    this.snapshot = undefined;
    // Le piattaforme scorrono in posizione.
    this.enemy.offsetX = -SCREEN_W;
    this.player.offsetX = SCREEN_W;
    this.showEnemyTrainer = this.options.kind === "allenatore";
    if (this.options.kind === "selvatico") {
      this.enemy.fighter = { creature: firstEnemy, stages: emptyStages() };
      this.enemy.shownHp = firstEnemy.ps;
      this.enemy.visible = true;
    }
    this.playerTrainerX = 40;
    await this.animateTo((t) => {
      const eased = 1 - (1 - t) ** 2;
      this.enemy.offsetX = -SCREEN_W * (1 - eased);
      this.player.offsetX = SCREEN_W * (1 - eased);
      this.trainerX = 160 - SCREEN_W * (1 - eased);
    }, 60);
    if (this.options.kind === "selvatico") {
      cry(firstEnemy.specie);
      this.enemy.boxOffset = -120;
      const appear = this.say(`Un ${displayName(this.data, firstEnemy)} selvatico è apparso!`, true);
      await this.animateTo((t) => { this.enemy.boxOffset = -120 * (1 - t); }, 16);
      await appear;
    } else {
      await this.say(`${this.options.trainer!.name} vuole lottare!`, true);
      await this.sendOutEnemy(0, true);
    }
    const lead = this.party.findIndex((creature) => creature.ps > 0);
    await this.sendOutPlayer(lead, true);

    // Turni.
    for (;;) {
      const outcome = await this.turn();
      if (outcome) return this.finish(outcome);
    }
  }

  private async finish(outcome: BattleOutcome): Promise<BattleOutcome> {
    if (!this.data.mosse["emerald-rest"]) {
      for (const creature of this.party) delete creature.sonno;
    }
    if (outcome === "vinto" && this.options.kind === "allenatore" && this.options.trainer) {
      const trainer = this.options.trainer;
      this.game.music("vittoria");
      this.showEnemyTrainer = true;
      this.trainerX = SCREEN_W;
      await this.animateTo((t) => { this.trainerX = SCREEN_W - (SCREEN_W - 160) * t; }, 30);
      await this.say(`Hai battuto ${trainer.name}!`, true);
      await this.say(trainer.defeatText, true);
      this.game.state.soldi += trainer.reward;
      await this.say(`${this.game.state.nome} riceve ${trainer.reward} $ come premio.`, true);
    } else if (outcome === "vinto") {
      this.game.music("vittoria");
      await this.game.wait(20);
    }
    return outcome;
  }

  private async sendOutEnemy(index: number, first: boolean) {
    const creature = this.options.enemies[index]!;
    this.enemyIndex = index;
    this.enemy.fighter = { creature, stages: emptyStages() };
    this.enemy.volatile = { turns: 0 };
    this.enemy.shownHp = creature.ps;
    this.enemy.participants = new Set();
    if (!this.game.state.visti.includes(creature.specie)) this.game.state.visti.push(creature.specie);
    if (first) {
      await this.animateTo((t) => { this.trainerX = 160 + 120 * t; }, 24);
      this.showEnemyTrainer = false;
    }
    await this.say(`${this.options.trainer!.name} manda in campo ${displayName(this.data, creature)}!`);
    await this.popIn(this.enemy, 176, 44);
    this.enemy.boxOffset = -120;
    await this.animateTo((t) => { this.enemy.boxOffset = -120 * (1 - t); }, 14);
  }

  private async sendOutPlayer(index: number, first: boolean) {
    const creature = this.party[index]!;
    this.player.fighter = { creature, stages: emptyStages() };
    this.player.volatile = { turns: 0 };
    this.player.shownHp = creature.ps;
    this.player.shownExp = expProgress(this.data, creature);
    this.enemy.participants.add(creature.uid);
    const message = this.say(`Vai! ${displayName(this.data, creature)}!`);
    if (first) {
      const poses = this.playerPoses().length;
      await this.animateTo((t) => {
        this.playerTrainerX = 40 - 100 * t;
        this.playerPose = Math.min(poses - 1, Math.floor(t * poses * 1.5));
      }, 24);
      this.showPlayerTrainer = false;
    }
    await message;
    await this.popIn(this.player, 60, 88);
    this.player.boxOffset = 120;
    await this.animateTo((t) => { this.player.boxOffset = 120 * (1 - t); }, 14);
  }

  /** Lancio della sfera e apparizione della creatura. */
  private async popIn(side: Side, x: number, y: number) {
    play("ball");
    const startX = side === this.player ? 20 : 220;
    const startY = side === this.player ? 100 : 30;
    this.sphere = { x: startX, y: startY, open: false, shake: 0 };
    await this.animateTo((t) => {
      this.sphere!.x = startX + (x - startX) * t;
      this.sphere!.y = startY + (y - startY) * t - Math.sin(t * Math.PI) * 30;
    }, 20);
    this.sphere.open = true;
    this.burst(x, y, "#f8f8f8", 10);
    side.visible = true;
    side.white = true;
    side.scale = 0;
    await this.animateTo((t) => { side.scale = t; }, 12);
    this.sphere = undefined;
    side.white = false;
    cry(side.fighter!.creature.specie);
    await this.game.wait(10);
  }

  private burst(x: number, y: number, color: string, count: number, speed = 1.5) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 20, color, size: 2 });
    }
  }

  private async turn(): Promise<BattleOutcome | undefined> {
    const forced = this.player.volatile.charging ?? this.player.volatile.recharging;
    const choice = forced ? { type: "mossa" as const, move: forced } : await this.chooseAction();
    if (choice.type === "fuga" && this.options.kind === "allenatore") {
      await this.say("No! Non puoi fuggire da una lotta tra allenatori!", true);
      return undefined;
    }
    for (const side of [this.player, this.enemy]) {
      side.volatile.turns++;
      side.volatile.acted = false;
      side.volatile.flinch = false;
      side.volatile.protection = false;
    }
    if (choice.type === "fuga") {
      this.escapeAttempts++;
      const ok = escapeAttempt(effectiveSpeed(this.data, this.player.fighter!), effectiveSpeed(this.data, this.enemy.fighter!), this.escapeAttempts, Math.random, rulesOf(this.data));
      if (ok) {
        play("run");
        await this.say("Scampato pericolo!", true);
        return "fuga";
      }
      await this.say("Non puoi fuggire!");
      return this.enemyOnlyTurn();
    }
    if (choice.type === "cambio") {
      await this.switchTo(choice.index);
      return this.enemyOnlyTurn();
    }
    if (choice.type === "oggetto") {
      const result = await this.useItem(choice.item, choice.target);
      if (result) return result;
      return this.enemyOnlyTurn();
    }
    const enemyMove = this.enemyChooseMove();
    const playerMove = choice.move;
    const pm = playerMove === "__scontro" ? STRUGGLE : this.data.mosse[playerMove]!;
    const em = enemyMove === "__scontro" ? STRUGGLE : this.data.mosse[enemyMove]!;
    const playerSpeed = effectiveSpeed(this.data, this.player.fighter!);
    const enemySpeed = effectiveSpeed(this.data, this.enemy.fighter!);
    const playerFirst = (pm.priorita ?? 0) !== (em.priorita ?? 0)
      ? (pm.priorita ?? 0) > (em.priorita ?? 0)
      : playerSpeed !== enemySpeed ? playerSpeed > enemySpeed : Math.random() < 0.5;
    const order: [Side, Side, string][] = playerFirst
      ? [[this.player, this.enemy, playerMove], [this.enemy, this.player, enemyMove]]
      : [[this.enemy, this.player, enemyMove], [this.player, this.enemy, playerMove]];
    for (const [attacker, defender, move] of order) {
      if (attacker.fighter!.creature.ps <= 0 || defender.fighter!.creature.ps <= 0) continue;
      const outcome = await this.useMove(attacker, defender, move);
      if (outcome) return outcome;
      const result = await this.checkFaints();
      if (result !== "continua") return result === "fine" ? undefined : result;
    }
    return this.endOfTurn();
  }

  private async enemyOnlyTurn(): Promise<BattleOutcome | undefined> {
    this.player.volatile.acted = true;
    this.player.volatile.protectUses = 0;
    const outcome = await this.useMove(this.enemy, this.player, this.enemyChooseMove());
    if (outcome) return outcome;
    const result = await this.checkFaints();
    if (result !== "continua") return result === "fine" ? undefined : result;
    return this.endOfTurn();
  }

  private async endOfTurn(): Promise<BattleOutcome | undefined> {
    if (this.weather && --this.weather.turns === 0) {
      delete this.weather;
      await this.say("Il tempo torna sereno.");
    }
    for (const side of [this.player, this.enemy]) {
      const creature = side.fighter?.creature;
      if (!creature || creature.ps <= 0) continue;
      const other = side === this.player ? this.enemy : this.player;
      const max = maxHp(this.data, creature);
      const types = this.data.specie[creature.specie]!.tipi;
      const weather = this.weather?.kind;
      if ((weather === "grandine" && !types.includes("Ghiaccio"))
          || (weather === "sabbia" && !types.some((type) => ["Roccia", "Terra", "Acciaio"].includes(type)))) {
        creature.ps = Math.max(0, creature.ps - Math.max(1, Math.floor(max / 16)));
        await this.say(`${this.name(side)} è colpito ${weather === "grandine" ? "dalla grandine" : "dalla tempesta di sabbia"}!`);
        await this.drainHp(side);
      }
      if (creature.ps > 0 && side.volatile.seeded && other.fighter!.creature.ps > 0) {
        const damage = Math.min(creature.ps, Math.max(1, Math.floor(max / 8)));
        creature.ps -= damage;
        const beneficiary = other.fighter!.creature;
        beneficiary.ps = Math.min(maxHp(this.data, beneficiary), beneficiary.ps + damage);
        await this.say(`I semi assorbono energia da ${this.name(side)}!`);
        await this.drainHp(side);
        await this.drainHp(other);
      }
      if (creature.ps > 0) {
        let amount = statusDamage(this.data, creature);
        if (creature.stato === "vel" && creature.tossina) {
          const turns = Math.min((side.volatile.toxicTurns ?? 0) + 1, 15);
          side.volatile.toxicTurns = turns;
          amount = Math.max(1, Math.floor(max / 16)) * turns;
        }
        if (amount) {
          creature.ps = Math.max(0, creature.ps - amount);
          side.flicker = 12;
          await this.say(creature.stato === "vel" ? `${this.name(side)} è ferito dal veleno!` : `${this.name(side)} è ferito dalla scottatura!`);
          await this.drainHp(side);
        }
      }
      if (creature.ps > 0 && side.volatile.drowsy && --side.volatile.drowsy === 0 && !creature.stato) {
        await this.inflictStatus(side, "son", false);
      }
      const result = await this.checkFaints();
      if (result !== "continua") return result === "fine" ? undefined : result;
    }
    return undefined;
  }

  /** Gestisce gli esausti: "continua" se la lotta prosegue normalmente, "fine" se il turno va chiuso. */
  private async checkFaints(): Promise<BattleOutcome | "continua" | "fine"> {
    let interrupted = false;
    let won = false;
    if (this.enemy.fighter!.creature.ps <= 0) {
      interrupted = true;
      await this.faint(this.enemy);
      await this.giveExperience();
      const next = this.options.enemies.findIndex((creature, index) => index > this.enemyIndex && creature.ps > 0);
      won = next < 0;
      if (!won) await this.sendOutEnemy(next, false);
    }
    if (this.player.fighter!.creature.ps <= 0) {
      interrupted = true;
      await this.faint(this.player);
      if (!this.party.some((creature) => creature.ps > 0)) return "perso";
      if (won) return "vinto";
      const index = await this.chooseReplacement();
      await this.sendOutPlayer(index, false);
    }
    return won ? "vinto" : interrupted ? "fine" : "continua";
  }

  private async faint(side: Side) {
    const creature = side.fighter!.creature;
    cry(creature.specie, 0.7);
    play("faint");
    await this.animateTo((t) => { side.offsetY = 48 * t; }, 18);
    side.visible = false;
    side.offsetY = 0;
    await this.say(`${this.name(side)} è esausto!`, true);
    side.boxOffset = side === this.player ? 200 : -200;
  }

  private async giveExperience() {
    const defeated = this.enemy.fighter!.creature;
    const participants = this.party.filter((creature) => this.enemy.participants.has(creature.uid) && creature.ps > 0);
    for (const creature of participants) {
      const amount = experienceYield(this.data, defeated, this.options.kind === "allenatore", participants.length);
      await this.say(`${displayName(this.data, creature)} guadagna ${amount} Punti Esperienza!`, true);
      const before = computeStats(this.data, creature);
      const levels = addExperience(this.data, creature, amount);
      const active = this.player.fighter?.creature === creature;
      let snapshot = before;
      if (active) {
        // La barra EXP si riempie, livello per livello.
        for (const level of levels) {
          await this.fillExp(1);
          this.player.shownExp = 0;
          void level;
        }
        await this.fillExp(expProgress(this.data, creature));
      }
      let currentLevel = creature.livello - levels.length;
      for (const level of levels) {
        currentLevel = level;
        const temp = { ...creature, livello: level };
        const after = computeStats(this.data, temp);
        if (creature.ps > 0) creature.ps = Math.min(after.ps, creature.ps + (after.ps - snapshot.ps));
        if (active) this.player.shownHp = creature.ps;
        play("levelup");
        await this.say(`${displayName(this.data, creature)} sale al Lv. ${level}!`, true);
        await this.game.show(new StatWindow(snapshot, after));
        snapshot = after;
        this.leveled.add(creature.uid);
        for (const move of movesAtLevel(this.data, creature.specie, level)) await learnMove(this.game, creature, move, true);
      }
      void currentLevel;
      levelUpStats(this.data, creature, snapshot);
    }
  }

  private async fillExp(target: number) {
    if (target <= this.player.shownExp) {
      this.player.shownExp = target;
      return;
    }
    await this.game.animate(() => {
      this.player.shownExp = Math.min(target, this.player.shownExp + 0.02);
      return this.player.shownExp >= target;
    });
  }

  private async chooseReplacement(): Promise<number> {
    for (;;) {
      const index = await this.game.show(new PartyScreen(this.game, { mode: "lotta", forced: true, active: -1 }));
      if (index >= 0 && this.party[index]!.ps > 0) return index;
    }
  }

  private async switchTo(index: number) {
    const current = this.player.fighter!.creature;
    await this.say(`Rientra, ${displayName(this.data, current)}!`);
    await this.animateTo((t) => { this.player.scale = 1 - t; }, 10);
    this.player.visible = false;
    this.player.scale = 1;
    this.player.boxOffset = 120;
    await this.sendOutPlayer(index, false);
  }

  // ————————————————————————————————————————— Scelte

  private async chooseAction(): Promise<
    | { type: "mossa"; move: string }
    | { type: "fuga" }
    | { type: "cambio"; index: number }
    | { type: "oggetto"; item: string; target: number }
  > {
    let cursor = 0;
    for (;;) {
      const action = await this.game.show(new ActionMenu(displayName(this.data, this.player.fighter!.creature), cursor));
      cursor = Math.max(0, action);
      if (action === 0) {
        const creature = this.player.fighter!.creature;
        if (!creature.mosse.some((move) => move.pp > 0)) {
          await this.say(`${displayName(this.data, creature)} non ha più mosse da usare!`, true);
          return { type: "mossa", move: "__scontro" };
        }
        const move = await this.game.show(new MoveMenu(this.data, creature, this.weather?.kind));
        if (move < 0) continue;
        if (creature.mosse[move]!.pp <= 0) {
          await this.say("Non sono rimasti PP per questa mossa!", true);
          continue;
        }
        return { type: "mossa", move: creature.mosse[move]!.id };
      }
      if (action === 1) {
        const selection = await this.game.show(new BagScreen(this.game, { mode: "lotta" }));
        if (!selection) continue;
        const item = this.data.oggetti[selection]!;
        if (item.tipo === "sfera") return { type: "oggetto", item: selection, target: -1 };
        const target = await this.game.show(new PartyScreen(this.game, { mode: "oggetto", active: this.party.indexOf(this.player.fighter!.creature), item: selection }));
        if (target < 0) continue;
        return { type: "oggetto", item: selection, target };
      }
      if (action === 2) {
        const active = this.party.indexOf(this.player.fighter!.creature);
        const index = await this.game.show(new PartyScreen(this.game, { mode: "lotta", active }));
        if (index < 0) continue;
        if (index === active) {
          await this.say(`${displayName(this.data, this.party[index]!)} è già in campo!`, true);
          continue;
        }
        if (this.party[index]!.ps <= 0) {
          await this.say(`${displayName(this.data, this.party[index]!)} non ha più energie per lottare!`, true);
          continue;
        }
        return { type: "cambio", index };
      }
      if (action === 3) return { type: "fuga" };
    }
  }

  private enemyChooseMove(): string {
    const forced = this.enemy.volatile.charging ?? this.enemy.volatile.recharging;
    if (forced) return forced;
    const enemy = this.enemy.fighter!;
    const usable = enemy.creature.mosse.filter((move) => move.pp > 0 && this.data.mosse[move.id]);
    if (!usable.length) return "__scontro";
    if (this.options.kind === "selvatico") return usable[Math.floor(Math.random() * usable.length)]!.id;
    // Gli allenatori preferiscono le mosse più dannose, con un po' di imprevedibilità.
    const defender = this.player.fighter!;
    let best = usable[0]!.id;
    let bestScore = -1;
    for (const slot of usable) {
      const move = this.data.mosse[slot.id]!;
      let score: number;
      if (move.categoria === "stato") score = defender.creature.stato || (move.effetto?.stadi ?? 0) !== 0 && Math.random() < 0.5 ? 10 : 35;
      else {
        const stab = this.data.specie[enemy.creature.specie]!.tipi.includes(move.tipo) ? 1.5 : 1;
        const effectiveness = this.data.specie[defender.creature.specie]!.tipi.reduce((m, t) => m * (this.data.efficacia[move.tipo]?.[t] ?? 1), 1);
        score = move.potenza * stab * effectiveness;
      }
      score *= 0.8 + Math.random() * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = slot.id;
      }
    }
    return best;
  }

  // ————————————————————————————————————————— Mosse

  private async useMove(attacker: Side, defender: Side, moveId: string): Promise<BattleOutcome | undefined> {
    const creature = attacker.fighter!.creature;
    const target = defender.fighter!.creature;
    const learnedMove = moveId === "__scontro" ? this.data.mosse["emerald-struggle"] ?? STRUGGLE : this.data.mosse[moveId];
    if (!learnedMove) return;
    const weather = this.weather?.kind;
    const code = learnedMove.emerald?.effetto ?? "";
    let move = resolveMoveType(learnedMove, creature, weather);
    attacker.volatile.acted = true;
    if (code !== "EFFECT_PROTECT") attacker.volatile.protectUses = 0;
    if (attacker.volatile.recharging) {
      delete attacker.volatile.recharging;
      await this.say(`${this.name(attacker)} deve ricaricarsi!`);
      return;
    }
    const releasing = attacker.volatile.charging === moveId;
    delete attacker.volatile.charging;
    // Stati che impediscono di agire.
    if (creature.stato === "son") {
      creature.sonno = (creature.sonno ?? 1) - 1;
      if (creature.sonno <= 0) {
        delete creature.stato;
        delete creature.sonno;
        await this.say(`${this.name(attacker)} si è svegliato!`);
      } else {
        await this.say(`${this.name(attacker)} dorme profondamente.`);
        if (code !== "EFFECT_SNORE") return;
      }
    }
    if (creature.stato === "gel") {
      if (code === "EFFECT_THAW_HIT" || Math.random() < 0.2) {
        delete creature.stato;
        await this.say(`${this.name(attacker)} non è più congelato!`);
      } else {
        await this.say(`${this.name(attacker)} è congelato!`);
        return;
      }
    }
    if (attacker.volatile.flinch) {
      await this.say(`${this.name(attacker)} tentenna!`);
      return;
    }
    if (attacker.volatile.confusion) {
      attacker.volatile.confusion--;
      if (!attacker.volatile.confusion) {
        await this.say(`${this.name(attacker)} non è più confuso!`);
      } else {
        await this.say(`${this.name(attacker)} è confuso!`);
        if (Math.random() < 0.5) {
          const stats = computeStats(this.data, creature);
          const stages = attacker.fighter!.stages;
          const attack = Math.floor(stats.att * stageMultiplier(stages.att));
          const defense = Math.floor(stats.dif * stageMultiplier(stages.dif));
          const damage = Math.floor(Math.floor((Math.floor(2 * creature.livello / 5 + 2) * 40 * attack) / Math.max(1, defense)) / 50) + 2;
          creature.ps = Math.max(0, creature.ps - damage);
          await this.say("Si è colpito da solo!");
          await this.drainHp(attacker);
          return;
        }
      }
    }
    if (creature.stato === "par" && Math.random() < 0.25) {
      await this.say(`${this.name(attacker)} è paralizzato! Non riesce a muoversi!`);
      return;
    }
    const slot = creature.mosse.find((item) => item.id === moveId);
    if (slot && !releasing) slot.pp = Math.max(0, slot.pp - 1);
    if (chargingEffects.has(code) && !releasing && !(code === "EFFECT_SOLAR_BEAM" && weather === "sole")) {
      attacker.volatile.charging = moveId;
      const messages: Record<string, string> = {
        "emerald-fly": "si alza in volo",
        "emerald-bounce": "salta in alto",
        "emerald-dig": "si nasconde sottoterra",
        "emerald-dive": "si immerge",
      };
      await this.say(`${this.name(attacker)} ${messages[moveId] ?? "si prepara all'attacco"}!`);
      if (code === "EFFECT_SKULL_BASH") await this.changeStage(attacker, "dif", 1);
      return;
    }
    await this.say(`${this.name(attacker)} usa ${move.nome.toUpperCase()}!`);
    if (code === "EFFECT_EXPLOSION") {
      creature.ps = 0;
      await this.drainHp(attacker);
    }
    const selfTarget = effectTarget(move) === "se";
    const vulnerabilities = vulnerableTo[defender.volatile.charging ?? ""];
    const bonus = vulnerabilities?.[moveId] ?? 1;
    if (!selfTarget && vulnerabilities && !vulnerabilities[moveId]) {
      await this.say(`${this.name(defender)} evita la mossa!`);
      return;
    }
    if (!selfTarget && defender.volatile.protection && (move.emerald?.flag.includes("FLAG_PROTECT_AFFECTED") ?? true)) {
      await this.say(`${this.name(defender)} si protegge!`);
      return;
    }
    let accuracy = move;
    if (code === "EFFECT_THUNDER" && weather === "sole") accuracy = { ...move, precisione: 50 };
    if (moveId === "__scontro") accuracy = { ...move, precisione: 0 };
    const hits = code === "EFFECT_OHKO"
      ? creature.livello >= target.livello && Math.random() * 100 < move.precisione + creature.livello - target.livello
      : selfTarget || (code === "EFFECT_THUNDER" && weather === "pioggia") || moveHits(accuracy, attacker.fighter!, defender.fighter!, Math.random);
    if (!hits) {
      await this.lunge(attacker);
      await this.say(`L’attacco di ${this.name(attacker)} fallisce!`);
      return;
    }
    if (
      (code === "EFFECT_DREAM_EATER" && target.stato !== "son")
      || (code === "EFFECT_SNORE" && creature.stato !== "son")
      || (code === "EFFECT_FAKE_OUT" && attacker.volatile.turns !== 1)
      || (code === "EFFECT_ENDEAVOR" && target.ps <= creature.ps)
    ) {
      await this.say("La mossa fallisce!");
      return;
    }
    if (move.categoria === "danno") {
      if (code === "EFFECT_MAGNITUDE") {
        const { level, power } = magnitude(Math.random);
        move = { ...move, potenza: power };
        await this.say(`Magnitudo ${level}!`);
      }
      const count = hitCount(code, Math.random);
      let dealt = 0;
      let landed = 0;
      for (let hit = 1; hit <= count && target.ps > 0; hit++) {
        if (code === "EFFECT_TRIPLE_KICK" && hit > 1 && !moveHits(move, attacker.fighter!, defender.fighter!, Math.random)) break;
        const power = movePower(this.data, move, creature, hit);
        const result = computeDamage(this.data, attacker.fighter!, defender.fighter!, { ...move, potenza: power }, Math.random, {
          damage: fixedDamage(code, creature, target, Math.random),
          weather,
          multiplier: bonus,
          typeless: Boolean(move.emerald && (moveId === "__scontro" || moveId === "emerald-struggle")),
        });
        if (result.effectiveness === 0) {
          await this.say(`Non ha effetto su ${this.name(defender)}…`);
          return;
        }
        await this.lunge(attacker);
        await this.moveAnimation(move, defender);
        play(result.effectiveness > 1 ? "super" : result.effectiveness < 1 ? "weak" : "hit");
        defender.flicker = 16;
        const damage = result.damage * (code === "EFFECT_FLINCH_MINIMIZE_HIT" && defender.volatile.minimized ? 2 : 1);
        const lost = Math.min(code === "EFFECT_FALSE_SWIPE" ? target.ps - 1 : target.ps, damage);
        dealt += lost;
        target.ps -= lost;
        landed++;
        await this.drainHp(defender);
        if (result.critical) await this.say("Brutto colpo!");
        if (hit === 1 && result.effectiveness > 1) await this.say("È superefficace!");
        else if (hit === 1 && result.effectiveness < 1) await this.say("Non è molto efficace…");
      }
      if (count > 1) await this.say(`Colpi a segno: ${landed}!`);
      if (code === "EFFECT_RECHARGE") attacker.volatile.recharging = moveId;
      if (move.emerald && move.tipo === "Fuoco" && target.ps > 0 && target.stato === "gel") {
        delete target.stato;
        await this.say(`${this.name(defender)} non è più congelato!`);
      }
      const effect = move.effetto;
      if (effect?.assorbe && dealt > 0) {
        const max = maxHp(this.data, creature);
        creature.ps = Math.min(max, creature.ps + Math.max(1, Math.floor(dealt * effect.assorbe)));
        await this.drainHp(attacker);
        await this.say(`${this.name(defender)} perde energia!`);
      }
      if (effect?.contraccolpo && dealt > 0) {
        creature.ps = Math.max(0, creature.ps - Math.max(1, Math.floor(dealt * effect.contraccolpo)));
        attacker.flicker = 10;
        await this.drainHp(attacker);
        await this.say(`${this.name(attacker)} subisce il contraccolpo!`);
      }
      if (effect && (target.ps > 0 || effect.bersaglio === "se") && (effect.stato || effect.statistica) && Math.random() * 100 < (effect.probabilita ?? 100)) {
        await this.applyEffect(attacker, defender, move, true);
      }
      const chance = move.emerald?.probabilita ?? 0;
      if (target.ps > 0 && !defender.volatile.acted && flinchEffects.has(code) && (code === "EFFECT_FAKE_OUT" || Math.random() * 100 < chance)) {
        defender.volatile.flinch = true;
      }
      if (target.ps > 0 && code === "EFFECT_CONFUSE_HIT" && Math.random() * 100 < chance) await this.confuse(defender);
      if (hitChanges[code] && (code === "EFFECT_SUPERPOWER" || Math.random() * 100 < chance)) {
        for (const [stat, amount] of hitChanges[code]) await this.changeStage(attacker, stat, amount);
      }
    } else {
      await this.moveAnimation(move, selfTarget ? attacker : defender);
      if (code === "EFFECT_TELEPORT") {
        if (this.options.kind === "selvatico") {
          await this.say(`${this.name(attacker)} abbandona la lotta!`, true);
          return "fuga";
        }
        await this.say("La mossa fallisce!");
        return;
      }
      if (code && await this.applyEmeraldStatus(code, attacker, defender)) return;
      await this.applyEffect(attacker, defender, move, false);
    }
  }

  private async applyEffect(attacker: Side, defender: Side, move: MoveData, secondary: boolean) {
    const effect = move.effetto;
    if (!effect) return;
    if (effect.cura) {
      const creature = attacker.fighter!.creature;
      const max = maxHp(this.data, creature);
      if (creature.ps >= max) {
        await this.say(`I PS di ${this.name(attacker)} sono al massimo!`);
        return;
      }
      if (move.emerald?.effetto === "EFFECT_REST") {
        creature.stato = "son";
        creature.sonno = 3;
        delete creature.tossina;
        attacker.volatile.toxicTurns = 0;
        await this.say(`${this.name(attacker)} si addormenta!`);
      }
      const weatherHealing = ["EFFECT_SYNTHESIS", "EFFECT_MORNING_SUN", "EFFECT_MOONLIGHT"].includes(move.emerald?.effetto ?? "");
      let fraction = effect.cura;
      if (weatherHealing && this.weather) fraction = this.weather.kind === "sole" ? 2 / 3 : 1 / 4;
      creature.ps = Math.min(max, creature.ps + Math.max(1, Math.floor(max * fraction)));
      play("heal");
      await this.drainHp(attacker);
      await this.say(`${this.name(attacker)} recupera PS!`);
    }
    if (effect.stato) {
      const target = defender.fighter!.creature;
      const types = this.data.specie[target.specie]!.tipi;
      const code = move.emerald?.effetto;
      const immune = (effect.stato === "sco" && types.includes("Fuoco"))
        || (effect.stato === "vel" && (types.includes("Veleno") || (code && types.includes("Acciaio"))))
        || (effect.stato === "gel" && types.includes("Ghiaccio"))
        || (code === "EFFECT_PARALYZE" && typeMultiplier(this.data, move.tipo, types) === 0);
      if (target.stato || immune) {
        if (!secondary) await this.say(target.stato ? `${this.name(defender)} ha già un problema di stato!` : "Ma non ha effetto!");
      } else {
        await this.inflictStatus(defender, effect.stato, code === "EFFECT_TOXIC" || code === "EFFECT_POISON_FANG");
      }
    }
    if (effect.statistica && effect.stadi) {
      const side = effect.bersaglio === "se" ? attacker : defender;
      await this.changeStage(side, effect.statistica, effect.stadi);
    }
  }

  private async applyEmeraldStatus(code: string, attacker: Side, defender: Side) {
    const weather = weatherMoves[code as keyof typeof weatherMoves];
    if (weather) {
      if (this.weather?.kind === weather) await this.say("La mossa fallisce!");
      else {
        this.weather = { kind: weather, turns: 5 };
        const messages: Record<BattleWeather, string> = {
          pioggia: "Inizia a piovere!", sole: "Il sole splende forte!",
          sabbia: "Si alza una tempesta di sabbia!", grandine: "Comincia a grandinare!",
        };
        await this.say(messages[weather]);
      }
      return true;
    }
    const changes = statusChanges[code];
    if (changes) {
      const side = code === "EFFECT_TICKLE" ? defender : attacker;
      for (const [stat, amount] of changes) await this.changeStage(side, stat, amount);
      return true;
    }
    const target = defender.fighter!.creature;
    switch (code) {
      case "EFFECT_CONFUSE":
      case "EFFECT_TEETER_DANCE":
        if (defender.volatile.confusion) await this.say(`${this.name(defender)} è già confuso!`);
        else await this.confuse(defender);
        return true;
      case "EFFECT_FOCUS_ENERGY":
        if (attacker.fighter!.concentrazione) await this.say("La mossa fallisce!");
        else {
          attacker.fighter!.concentrazione = true;
          await this.say(`${this.name(attacker)} si concentra!`);
        }
        return true;
      case "EFFECT_PROTECT": {
        const uses = attacker.volatile.protectUses ?? 0;
        attacker.volatile.protection = !defender.volatile.acted && Math.random() < 1 / 2 ** uses;
        attacker.volatile.protectUses = attacker.volatile.protection ? Math.min(uses + 1, 15) : 0;
        await this.say(attacker.volatile.protection ? `${this.name(attacker)} si prepara a proteggersi!` : "La mossa fallisce!");
        return true;
      }
      case "EFFECT_LEECH_SEED":
        if (defender.volatile.seeded || this.data.specie[target.specie]!.tipi.includes("Erba")) {
          await this.say("La mossa fallisce!");
        } else {
          defender.volatile.seeded = true;
          await this.say(`I semi attecchiscono su ${this.name(defender)}!`);
        }
        return true;
      case "EFFECT_YAWN":
        if (target.stato || defender.volatile.drowsy) await this.say("La mossa fallisce!");
        else {
          defender.volatile.drowsy = 2;
          await this.say(`${this.name(defender)} si sente assonnato!`);
        }
        return true;
      case "EFFECT_HAZE":
        attacker.fighter!.stages = emptyStages();
        defender.fighter!.stages = emptyStages();
        await this.say("Le variazioni delle statistiche si annullano!");
        return true;
      case "EFFECT_REFRESH": {
        const creature = attacker.fighter!.creature;
        if (creature.stato === "vel" || creature.stato === "par" || creature.stato === "sco") {
          delete creature.stato;
          delete creature.tossina;
          await this.say(`${this.name(attacker)} sta di nuovo bene!`);
        } else {
          await this.say("La mossa fallisce!");
        }
        return true;
      }
      case "EFFECT_SPLASH":
        await this.say("Non succede nulla!");
        return true;
      case "EFFECT_MINIMIZE":
        attacker.volatile.minimized = true;
        break;
    }
    return false;
  }

  private async confuse(side: Side) {
    if (side.volatile.confusion) return;
    side.volatile.confusion = randomInt(Math.random, 2, 5);
    await this.say(`${this.name(side)} è confuso!`);
  }

  private async inflictStatus(side: Side, status: StatusCondition, toxic: boolean) {
    const creature = side.fighter!.creature;
    creature.stato = status;
    creature.tossina = toxic || undefined;
    side.volatile.toxicTurns = 0;
    if (status === "son") creature.sonno = randomInt(Math.random, 2, 5);
    play("weak");
    const text: Record<StatusCondition, string> = {
      par: "è paralizzato! Forse non riuscirà ad attaccare!",
      son: "si è addormentato!",
      vel: toxic ? "è stato gravemente avvelenato!" : "è stato avvelenato!",
      sco: "è stato scottato!",
      gel: "è stato congelato!",
    };
    await this.say(`${this.name(side)} ${text[status]}`);
  }

  private async changeStage(side: Side, stat: keyof Stages, amount: number) {
    const stages = side.fighter!.stages;
    const before = stages[stat];
    stages[stat] = Math.max(-6, Math.min(6, before + amount));
    const label = STAT_NAMES[stat];
    if (stages[stat] === before) {
      await this.say(`${label} di ${this.name(side)} non può ${amount > 0 ? "salire" : "scendere"} oltre!`);
    } else {
      play(amount > 0 ? "levelup" : "weak");
      side.flicker = 8;
      const direction = amount > 0 ? "sale" : "scende";
      await this.say(`${label} di ${this.name(side)} ${direction}${Math.abs(amount) > 1 ? " molto" : ""}!`);
    }
  }

  private async lunge(side: Side) {
    const direction = side === this.player ? 1 : -1;
    await this.animateTo((t) => { side.lunge = Math.sin(t * Math.PI) * 10 * direction; }, 10);
    side.lunge = 0;
  }

  private async moveAnimation(move: MoveData, target: Side) {
    const x = target === this.player ? 60 : 176;
    const y = target === this.player ? 88 : 44;
    const animation = move.animazione ? this.data.animazioni?.[move.animazione] : undefined;
    const picture = move.animazione ? this.game.world.pictures.get(PICTURE_KEYS.animation(move.animazione)) : undefined;
    const kind = animation ? typeStyle(move) : move.animazione ?? (move.categoria === "stato" ? "aura" : "colpo");
    let frames = 22;
    if (animation && picture) {
      const sequence = animationFrames(animation, picture);
      if (sequence.total) {
        this.effect = { picture, ...sequence, loop: animation.ciclo !== false, start: this.game.time, x, y };
        frames = Math.max(22, Math.ceil(sequence.total / (1000 / 60)));
      }
    }
    const palette: Record<string, string[]> = {
      fiamma: ["#f85818", "#f8a830", "#f8e070"],
      foglie: ["#48a838", "#88d058", "#c8f080"],
      onda: ["#3878e0", "#78b8f8", "#c8e8f8"],
      lampo: ["#f8e030", "#f8f8a0", "#ffffff"],
      polvere: ["#c8a0e0", "#f0d0f8", "#a070c0"],
      aura: ["#f8f8f8", "#a8d8f8", "#f8f0a8"],
      colpo: ["#f8f8f8", "#f8d8a0", "#e0e0e0"],
      roccia: ["#a08868", "#c8b090", "#786050"],
    };
    const colors = palette[kind] ?? palette.colpo!;
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === "aura" ? 0.6 : 1.4;
      this.particles.push({
        x: x + Math.cos(angle) * (kind === "aura" ? 18 : 4), y: y + Math.sin(angle) * (kind === "aura" ? 18 : 4),
        vx: Math.cos(angle) * speed * (kind === "aura" ? -0.5 : 1), vy: Math.sin(angle) * speed - (kind === "fiamma" ? 0.8 : 0),
        life: 18 + Math.floor(Math.random() * 10), color: colors[i % colors.length]!, size: kind === "colpo" ? 3 : 2,
      });
    }
    if (kind === "lampo") this.game.flash = 8;
    await this.game.wait(frames);
    this.effect = undefined;
  }

  private playerPoses(): Picture[] {
    const picture = this.game.world.pictures.get(PICTURE_KEYS.playerBattle);
    if (!picture) return [];
    let cached = poseCache.get(picture);
    if (!cached) {
      cached = [];
      for (let y = 0; y + picture.width <= picture.height; y += picture.width) cached.push(crop(picture, 0, y, picture.width, picture.width));
      poseCache.set(picture, cached);
    }
    return cached;
  }

  private drawEffect(context: CanvasRenderingContext2D) {
    const effect = this.effect;
    if (!effect) return;
    const { picture, rects, durations, total, loop } = effect;
    const elapsed = this.game.time - effect.start;
    if (!loop && elapsed >= total) return;
    const frame = rects[frameAt(durations, elapsed, loop, total)];
    if (!frame) return;
    const size = Math.max(frame.w, frame.h);
    const scale = size <= 16 ? 3 : size <= 32 ? 2 : 1;
    const w = frame.w * scale;
    const h = frame.h * scale;
    context.drawImage(picture, frame.x, frame.y, frame.w, frame.h, Math.round(effect.x - w / 2), Math.round(effect.y - h / 2), w, h);
  }

  // ————————————————————————————————————————— Oggetti e cattura

  private async useItem(id: string, target: number): Promise<BattleOutcome | undefined> {
    const item = this.data.oggetti[id]!;
    const game = this.game;
    if (item.tipo === "sfera") {
      if (this.options.kind === "allenatore") {
        await this.say("L’allenatore ha bloccato la sfera! Non si ruba!", true);
        return undefined;
      }
      game.addItem(id, -1);
      await this.say(`${game.state.nome} lancia ${item.nome.toUpperCase()}!`);
      const enemy = this.enemy.fighter!.creature;
      const result = catchAttempt(this.data, enemy, item.valore ?? 1, Math.random);
      // Lancio, risucchio, caduta e scosse.
      play("ball");
      this.sphere = { x: 30, y: 100, open: false, shake: 0 };
      await this.animateTo((t) => {
        this.sphere!.x = 30 + (176 - 30) * t;
        this.sphere!.y = 100 + (36 - 100) * t - Math.sin(t * Math.PI) * 40;
      }, 26);
      this.sphere.open = true;
      this.enemy.white = true;
      this.burst(176, 40, "#f8f8f8", 12);
      await this.animateTo((t) => { this.enemy.scale = 1 - t; }, 14);
      this.enemy.visible = false;
      this.sphere.open = false;
      await this.animateTo((t) => { this.sphere!.y = 36 + 28 * t; }, 12);
      play("bump");
      for (let i = 0; i < result.shakes; i++) {
        await game.wait(18);
        play("shake");
        await this.animateTo((t) => { this.sphere!.shake = Math.sin(t * Math.PI * 2) * 3; }, 16);
        this.sphere.shake = 0;
      }
      await game.wait(20);
      if (result.caught) {
        play("caught");
        this.burst(176, 64, "#f8e070", 8, 1);
        await this.say(`Preso! ${displayName(this.data, enemy)} è stato catturato!`, true);
        const where = game.receiveCreature(enemy);
        if (where === "box") await this.say(`${displayName(this.data, enemy)} è stato inviato al BOX.`, true);
        this.sphere = undefined;
        return "catturato";
      }
      this.sphere = undefined;
      this.enemy.visible = true;
      this.burst(176, 64, "#f8f8f8", 10);
      await this.animateTo((t) => { this.enemy.scale = t; }, 10);
      this.enemy.white = false;
      const lines = ["Oh, no! La creatura si è liberata!", "Ahi! Sembrava presa!", "Argh! Mancava poco!", "Mannaggia! Era quasi fatta!"];
      await this.say(lines[result.shakes]!, true);
      return undefined;
    }
    const creature = this.party[target]!;
    game.addItem(id, -1);
    if (item.tipo === "cura") {
      const before = creature.ps;
      creature.ps = Math.min(maxHp(this.data, creature), creature.ps + (item.valore ?? 20));
      play("heal");
      if (this.player.fighter?.creature === creature) await this.drainHp(this.player);
      await this.say(`I PS di ${displayName(this.data, creature)} sono aumentati di ${creature.ps - before}.`, true);
    } else if (item.tipo === "stato") {
      delete creature.stato;
      delete creature.sonno;
      delete creature.tossina;
      play("heal");
      await this.say(`${displayName(this.data, creature)} sta di nuovo bene!`, true);
    } else if (item.tipo === "rianima") {
      creature.ps = Math.max(1, Math.floor(maxHp(this.data, creature) / 2));
      play("heal");
      await this.say(`${displayName(this.data, creature)} si è ripreso!`, true);
    }
    return undefined;
  }

  // ————————————————————————————————————————— Evoluzioni dopo la lotta

  async evolutions() {
    for (const creature of this.party) {
      if (!this.leveled.has(creature.uid) || creature.ps <= 0) continue;
      const evolution = this.data.specie[creature.specie]?.evoluzione;
      if (!evolution || creature.livello < evolution.livello || !this.data.specie[evolution.in]) continue;
      await evolve(this.game, creature, evolution.in);
    }
  }

  // ————————————————————————————————————————— Aggiornamento e disegno

  update() {
    for (const particle of this.particles) {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.life--;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    for (const side of [this.player, this.enemy]) if (side.flicker > 0) side.flicker--;
  }

  draw(context: CanvasRenderingContext2D, game: Game) {
    if (this.snapshot && this.transitionPattern) {
      // Il motivo copre lo schermo a ondate diagonali, poi tutto si oscura.
      context.drawImage(this.snapshot, 0, 0);
      const pattern = context.createPattern(this.transitionPattern, "repeat");
      const progress = this.transition * 1.5;
      if (pattern) {
        context.fillStyle = pattern;
        for (let cy = 0; cy < 10; cy++) {
          for (let cx = 0; cx < 15; cx++) {
            if (progress > (cx + cy) / 24) context.fillRect(cx * 16, cy * 16, 16, 16);
          }
        }
      }
      if (this.transition > 0.6) {
        context.fillStyle = `rgba(0,0,0,${Math.min(1, (this.transition - 0.6) / 0.4)})`;
        context.fillRect(0, 0, SCREEN_W, 160);
      }
      return;
    }
    if (this.snapshot) {
      context.drawImage(this.snapshot, 0, 0);
      const bars = 10;
      const height = 160 / bars;
      context.fillStyle = "#000";
      for (let i = 0; i < bars; i++) {
        const width = Math.min(1, this.transition * 1.4 - (i % 3) * 0.1) * SCREEN_W;
        if (width <= 0) continue;
        if (i % 2) context.fillRect(SCREEN_W - width, i * height, width, height);
        else context.fillRect(0, i * height, width, height);
      }
      return;
    }
    const projectBackground = this.data.sfondi?.[this.options.background];
    const background = projectBackground ?? BACKGROUNDS[this.options.background] ?? BACKGROUNDS.prato!;
    drawBackground(context, background);
    const arena = this.game.world.pictures.get(PICTURE_KEYS.background(this.options.background));
    if (arena && projectBackground?.quadro) context.drawImage(arena, 0, 0, SCREEN_W, 112);
    else if (arena && projectBackground?.immagine) drawArena(context, arena, background.cielo.length * 10);
    // Piattaforme.
    const [rim, base, mid, light] = background.piattaforma;
    const enemyX = 176 + this.enemy.offsetX;
    pixelEllipse(context, enemyX, 66, 44, 11, rim!);
    pixelEllipse(context, enemyX, 65, 42, 9, base!);
    pixelEllipse(context, enemyX, 64, 36, 7, mid!);
    pixelEllipse(context, enemyX - 6, 63, 22, 3, light!);
    const playerX = 64 + this.player.offsetX;
    pixelEllipse(context, playerX, 112, 56, 13, rim!);
    pixelEllipse(context, playerX, 111, 54, 11, base!);
    pixelEllipse(context, playerX, 110, 46, 9, mid!);
    pixelEllipse(context, playerX - 8, 108, 28, 4, light!);

    if (this.showEnemyTrainer && this.options.trainer?.sprite) this.drawTrainer(context, this.options.trainer.sprite, this.trainerX, 64, 0);
    if (this.showPlayerTrainer) {
      const poses = this.playerPoses();
      const pose = poses[Math.min(this.playerPose, poses.length - 1)];
      if (pose) context.drawImage(pose, Math.round(this.playerTrainerX + this.player.offsetX + 24 - pose.width / 2), 112 - pose.height);
      else this.drawTrainer(context, this.game.world.data.giocatore.sprite, this.playerTrainerX + this.player.offsetX + 24, 112, 3);
    }

    this.drawCreature(context, this.enemy, enemyX, 67, false);
    this.drawCreature(context, this.player, playerX - 4, 112, true);

    if (this.sphere) {
      const picture = this.sphere.open ? art().sphereOpen : art().sphere;
      context.drawImage(picture, Math.round(this.sphere.x - 5 + this.sphere.shake), Math.round(this.sphere.y - 5));
    }
    this.drawEffect(context);
    for (const particle of this.particles) {
      context.fillStyle = particle.color;
      context.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
    }
    if (this.enemy.fighter && this.enemy.boxOffset > -110) this.drawEnemyBox(context, this.enemy.boxOffset);
    if (this.player.fighter && this.player.boxOffset < 110) this.drawPlayerBox(context, this.player.boxOffset, game);
    drawBattleTextBox(context);
  }

  private drawTrainer(context: CanvasRenderingContext2D, spriteId: string, centerX: number, bottom: number, row: number) {
    const picture = this.game.world.pictures.get(spriteId);
    const info = this.game.world.data.sprite[spriteId];
    if (!picture || !info) return;
    const frame = spriteFrame(info, picture, 0, row);
    if (!frame) return;
    const { x, y, w, h } = frame;
    const scale = 2;
    context.drawImage(picture, x, y, w, h, Math.round(centerX - (w * scale) / 2), bottom - h * scale, w * scale, h * scale);
  }

  private drawCreature(context: CanvasRenderingContext2D, side: Side, centerX: number, bottom: number, back: boolean) {
    if (!side.visible || !side.fighter) return;
    if (side.flicker > 0 && Math.floor(side.flicker / 2) % 2 === 0) return;
    const artSet = this.art(side.fighter.creature);
    let picture: Picture = back ? artSet.back : artSet.front;
    // Le pose frontali animate si alternano lentamente mentre la creatura è in campo.
    const frames = !back && side.scale === 1 ? this.game.world.creatureArt.get(side.fighter.creature.specie)?.frontFrames : undefined;
    if (frames) picture = frames[Math.floor(this.game.time / 450) % frames.length]!;
    if (side.white) picture = silhouette(picture);
    const w = picture.width * side.scale;
    const h = picture.height * side.scale;
    const x = Math.round(centerX - w / 2 + side.lunge);
    const y = Math.round(bottom - h + side.offsetY);
    context.save();
    if (side.offsetY > 0) {
      context.beginPath();
      context.rect(0, 0, SCREEN_W, bottom);
      context.clip();
    }
    context.drawImage(picture, x, y, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    context.restore();
  }

  private drawEnemyBox(context: CanvasRenderingContext2D, offset: number) {
    const fighter = this.enemy.fighter!;
    const creature = fighter.creature;
    const x = 6 + offset;
    const y = 10;
    drawStatusPlate(context, x, y, 104, 30, "sinistra");
    const name = displayName(this.data, creature);
    drawText(context, name, x + 7, y + 4, TEXT_DARK);
    drawMini(context, "Lv", x + 76, y + 7, "#404040");
    drawMini(context, String(creature.livello), x + 85, y + 7, "#404040");
    if (creature.stato) drawStatusBadge(context, creature.stato, x + 7, y + 19);
    drawHpBar(context, x + 34, y + 19, this.enemy.shownHp / maxHp(this.data, creature));
    if (this.options.kind === "selvatico" && this.game.state.catturati.includes(creature.specie)) {
      context.drawImage(art().sphere, x + 92, y + 16, 7, 7);
    }
  }

  private drawPlayerBox(context: CanvasRenderingContext2D, offset: number, game: Game) {
    void game;
    const creature = this.player.fighter!.creature;
    const x = 126 + offset;
    const y = 72;
    drawStatusPlate(context, x, y, 110, 40, "destra");
    drawText(context, displayName(this.data, creature), x + 10, y + 4, TEXT_DARK);
    drawMini(context, "Lv", x + 82, y + 7, "#404040");
    drawMini(context, String(creature.livello), x + 91, y + 7, "#404040");
    if (creature.stato) drawStatusBadge(context, creature.stato, x + 10, y + 19);
    const max = maxHp(this.data, creature);
    drawHpBar(context, x + 40, y + 18, this.player.shownHp / max);
    const hpText = `${Math.ceil(this.player.shownHp)}/${max}`;
    drawMini(context, hpText, x + 100 - (hpText.length * 4), y + 25, "#404040");
    // Barra esperienza.
    context.fillStyle = "#404040";
    context.fillRect(x + 30, y + 34, 72, 3);
    context.fillStyle = "#283030";
    context.fillRect(x + 31, y + 35, 70, 1);
    context.fillStyle = "#40c8f8";
    context.fillRect(x + 31, y + 35, Math.round(70 * this.player.shownExp), 1);
    drawMini(context, "EXP", x + 16, y + 33, "#e8a020");
  }
}

const poseCache = new WeakMap<object, Picture[]>();

/** Colori delle particelle che accompagnano un'animazione, secondo il tipo della mossa. */
function typeStyle(move: MoveData) {
  if (move.categoria === "stato") return "aura";
  const styles: Record<string, string> = {
    Fuoco: "fiamma", Erba: "foglie", Coleottero: "foglie", Acqua: "onda", Ghiaccio: "onda", Volante: "onda",
    Elettro: "lampo", Veleno: "polvere", Psico: "polvere", Spettro: "polvere", Drago: "polvere",
    Roccia: "roccia", Terra: "roccia", Acciaio: "roccia",
  };
  return styles[move.tipo] ?? "colpo";
}

/** Terreno dell'arena: la fascia inferiore dell'immagine ripetuta sotto l'orizzonte. */
function drawArena(context: CanvasRenderingContext2D, arena: Picture, horizon: number) {
  const band = { y: 24, h: 24 };
  for (let y = horizon + 6; y < 112; y += band.h) {
    for (let x = 0; x < SCREEN_W; x += arena.width) {
      context.drawImage(arena, 0, band.y, arena.width, Math.min(band.h, 112 - y), x, y, arena.width, Math.min(band.h, 112 - y));
    }
  }
  // Fascia superiore sfumata come cielo lontano.
  context.globalAlpha = 0.45;
  for (let x = 0; x < SCREEN_W; x += arena.width) context.drawImage(arena, 0, 0, arena.width, band.h, x, 0, arena.width, horizon + 6);
  context.globalAlpha = 1;
  context.fillStyle = "rgba(255,255,255,0.12)";
  for (let y = horizon + 10; y < 112; y += 6) context.fillRect(0, y, SCREEN_W, 1);
}

function effectTarget(move: MoveData) {
  return move.categoria === "stato" && (move.emerald?.bersaglio === "MOVE_TARGET_USER" || move.effetto?.bersaglio === "se" || move.effetto?.cura) ? "se" : "nemico";
}

const silhouettes = new WeakMap<object, HTMLCanvasElement>();
function silhouette(picture: Picture): Picture {
  let canvas = silhouettes.get(picture);
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(picture, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "#f8f8f8";
  context.fillRect(0, 0, canvas.width, canvas.height);
  silhouettes.set(picture, canvas);
  return canvas;
}

export function drawBackground(context: CanvasRenderingContext2D, background: { cielo: string[]; terreno: string[] }) {
  const sky = background.cielo;
  const ground = background.terreno;
  for (let i = 0; i < sky.length; i++) {
    context.fillStyle = sky[i]!;
    context.fillRect(0, i * 10, SCREEN_W, 10);
  }
  const horizon = sky.length * 10;
  // Siepe di alberi stilizzata all'orizzonte.
  context.fillStyle = ground[ground.length - 1]!;
  for (let x = 0; x < SCREEN_W; x += 2) {
    const h = 6 + Math.round(4 * Math.abs(Math.sin(x * 0.11)) + 3 * Math.abs(Math.sin(x * 0.037)));
    context.fillRect(x, horizon - h + 6, 2, h);
  }
  for (let i = 0; i < 4; i++) {
    context.fillStyle = ground[i % ground.length]!;
    const top = horizon + 6 + i * 18;
    context.fillRect(0, top, SCREEN_W, 18);
  }
  context.fillStyle = "rgba(255,255,255,0.18)";
  for (let y = horizon + 10; y < 112; y += 6) context.fillRect(0, y, SCREEN_W, 1);
}

export function drawBattleTextBox(context: CanvasRenderingContext2D) {
  context.fillStyle = "#233745";
  context.fillRect(0, 112, SCREEN_W, 48);
  context.fillStyle = "#cad9cb";
  context.fillRect(2, 114, SCREEN_W - 4, 44);
  context.fillStyle = "#688e92";
  context.fillRect(3, 115, SCREEN_W - 6, 42);
  context.fillStyle = "#355467";
  context.fillRect(5, 117, SCREEN_W - 10, 38);
}

function drawStatusPlate(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tail: "sinistra" | "destra") {
  context.fillStyle = "#404838";
  context.fillRect(x, y + 1, w, h - 2);
  context.fillRect(x + 1, y, w - 2, h);
  context.fillStyle = "#f8f8e0";
  context.fillRect(x + 1, y + 1, w - 2, h - 2);
  context.fillStyle = "#d8d8b8";
  context.fillRect(x + 1, y + h - 4, w - 2, 3);
  // Piccola punta decorativa come nei box GBA.
  context.fillStyle = "#404838";
  if (tail === "destra") {
    context.fillRect(x - 6, y + h - 8, 6, 2);
    context.fillRect(x - 4, y + h - 6, 4, 2);
  } else {
    context.fillRect(x + w, y + h - 8, 6, 2);
    context.fillRect(x + w, y + h - 6, 4, 2);
  }
}

export function drawHpBar(context: CanvasRenderingContext2D, x: number, y: number, ratio: number) {
  context.fillStyle = "#404040";
  context.fillRect(x - 15, y, 63, 6);
  drawMini(context, "PS", x - 13, y + 1, "#f8b030");
  context.fillStyle = "#506058";
  context.fillRect(x, y + 1, 48, 4);
  const width = Math.max(0, Math.min(48, Math.ceil(48 * ratio)));
  const [dark, light] = ratio > 0.5 ? ["#38b858", "#70f890"] : ratio > 0.2 ? ["#c8a000", "#f8e038"] : ["#c03018", "#f86848"];
  if (width > 0) {
    context.fillStyle = dark;
    context.fillRect(x, y + 1, width, 4);
    context.fillStyle = light;
    context.fillRect(x, y + 2, width, 2);
  }
}

export function drawStatusBadge(context: CanvasRenderingContext2D, status: StatusCondition, x: number, y: number) {
  context.fillStyle = STATUS_COLOR[status];
  context.fillRect(x, y, 19, 7);
  drawMini(context, STATUS_LABEL[status], x + 3, y + 1, "#f8f8f8");
}

// ————————————————————————————————————————— Widget di lotta

class ActionMenu extends PromiseWidget<number> {
  constructor(private creature: string, private cursor: number) {
    super();
  }

  update(game: Game) {
    const before = this.cursor;
    if (game.input.pressed("left") && this.cursor % 2 === 1) this.cursor--;
    if (game.input.pressed("right") && this.cursor % 2 === 0) this.cursor++;
    if (game.input.pressed("up") && this.cursor >= 2) this.cursor -= 2;
    if (game.input.pressed("down") && this.cursor < 2) this.cursor += 2;
    if (before !== this.cursor) play("cursor");
    if (game.input.pressed("a")) {
      play("select");
      this.finish(this.cursor);
    } else if (game.input.pressed("b") && this.cursor !== 3) {
      this.cursor = 3;
      play("cursor");
    }
  }

  draw(context: CanvasRenderingContext2D) {
    drawText(context, "Cosa deve fare", 12, 121, TEXT_BATTLE);
    drawText(context, `${this.creature}?`, 12, 137, TEXT_BATTLE);
    drawWindow(context, 120, 112, 120, 48, "lotta");
    const labels = ["LOTTA", "ZAINO", "SQUADRA", "FUGA"];
    labels.forEach((label, index) => {
      const x = 138 + (index % 2) * 52;
      const y = 121 + Math.floor(index / 2) * 16;
      drawText(context, label, x, y);
      if (index === this.cursor) drawCursor(context, x - 9, y);
    });
  }
}

class MoveMenu extends PromiseWidget<number> {
  private cursor = 0;
  constructor(private data: GameData, private creature: Creature, private weather?: BattleWeather) {
    super();
  }

  update(game: Game) {
    const count = this.creature.mosse.length;
    const before = this.cursor;
    if (game.input.pressed("left") && this.cursor % 2 === 1) this.cursor--;
    if (game.input.pressed("right") && this.cursor % 2 === 0 && this.cursor + 1 < count) this.cursor++;
    if (game.input.pressed("up") && this.cursor >= 2) this.cursor -= 2;
    if (game.input.pressed("down") && this.cursor + 2 < count) this.cursor += 2;
    if (before !== this.cursor) play("cursor");
    if (game.input.pressed("a")) {
      play("select");
      this.finish(this.cursor);
    } else if (game.input.pressed("b")) {
      play("select");
      this.finish(-1);
    }
  }

  draw(context: CanvasRenderingContext2D) {
    drawWindow(context, 0, 112, 162, 48, "lotta");
    drawWindow(context, 160, 112, 80, 48, "lotta");
    for (let index = 0; index < 4; index++) {
      const slot = this.creature.mosse[index];
      const x = 14 + (index % 2) * 76;
      const y = 121 + Math.floor(index / 2) * 16;
      drawTextFit(context, slot ? (this.data.mosse[slot.id]?.nome ?? slot.id).toUpperCase() : "-", x, y, 66);
      if (index === this.cursor) drawCursor(context, x - 9, y);
    }
    const slot = this.creature.mosse[this.cursor];
    if (!slot) return;
    const learnedMove = this.data.mosse[slot.id];
    if (!learnedMove) return;
    const move = resolveMoveType(learnedMove, this.creature, this.weather);
    const ratio = slot.pp / move.pp;
    const style = ratio === 0 ? { color: "#e03820", shadow: "#f8c8b0" } : ratio <= 0.25 ? { color: "#e87818", shadow: "#f8d8b0" } : ratio <= 0.5 ? { color: "#c89800", shadow: "#f8e8a0" } : TEXT_DARK;
    drawText(context, "PP", 168, 121, style);
    drawTextRight(context, `${slot.pp}/${move.pp}`, 231, 121, style);
    const type = move.tipo.toUpperCase();
    const label = `TIPO/${type}`;
    if (textWidth(label) <= 64) drawText(context, label, 168, 132);
    else drawTextFit(context, type, 168, 132, 64, TEXT_DARK, "right");
    drawText(context, MOVE_CATEGORY_LABEL[moveCategory(this.data, move)].toUpperCase(), 168, 143);
  }
}

/** Riquadro con l'aumento delle statistiche al passaggio di livello. */
class StatWindow extends PromiseWidget<void> {
  private page = 0;
  constructor(private before: Record<Stat, number>, private after: Record<Stat, number>) {
    super();
  }

  update(game: Game) {
    if (game.input.pressed("a") || game.input.pressed("b")) {
      play("select");
      if (this.page === 0) this.page = 1;
      else this.finish();
    }
  }

  draw(context: CanvasRenderingContext2D) {
    drawWindow(context, 128, 6, 108, 104, "lotta");
    STATS.forEach((stat, index) => {
      const y = 13 + index * 15;
      drawText(context, STAT_NAMES[stat], 136, y);
      const value = this.page === 0 ? `+${this.after[stat] - this.before[stat]}` : String(this.after[stat]);
      drawTextRight(context, value, 228, y);
    });
  }
}

/** Impara una mossa, chiedendo quale dimenticare se ne conosce già quattro. */
export async function learnMove(game: Game, creature: Creature, moveId: string, battle: boolean) {
  const data = game.world.data;
  const move = data.mosse[moveId];
  if (!move || creature.mosse.some((slot) => slot.id === moveId)) return;
  const name = displayName(data, creature);
  const moveName = move.nome.toUpperCase();
  const say = (text: string) => game.say(text, { style: battle ? "lotta" : "normale" });
  if (creature.mosse.length < 4) {
    creature.mosse.push({ id: moveId, pp: move.pp });
    play("levelup");
    await say(`${name} impara ${moveName}!`);
    return;
  }
  await say(`${name} vuole imparare ${moveName}.`);
  await say(`Ma ${name} conosce già quattro mosse.`);
  for (;;) {
    if (!(await game.ask(`Vuoi che dimentichi una mossa per far posto a ${moveName}?`, battle))) {
      if (await game.ask(`Vuoi rinunciare a far imparare ${moveName}?`, battle)) {
        await say(`${name} non ha imparato ${moveName}.`);
        return;
      }
      continue;
    }
    const menu = new ListMenu(creature.mosse.map((slot) => (data.mosse[slot.id]?.nome ?? slot.id).toUpperCase()), { x: 120, y: 20, w: 116 });
    const index = await game.show(menu);
    if (index < 0) continue;
    const forgotten = (data.mosse[creature.mosse[index]!.id]?.nome ?? "").toUpperCase();
    creature.mosse[index] = { id: moveId, pp: move.pp };
    await say(`1, 2 e… … … Puff!`);
    await say(`${name} ha dimenticato ${forgotten}…`);
    play("levelup");
    await say(`E ha imparato ${moveName}!`);
    return;
  }
}

/** Sequenza di evoluzione a schermo intero. */
export async function evolve(game: Game, creature: Creature, into: string) {
  const data = game.world.data;
  const fromArt = game.world.creatureArt.get(creature.specie)!;
  const toArt = game.world.creatureArt.get(into)!;
  const oldName = displayName(data, creature);
  let showNew = false;
  let whiteness = 0;
  let cancelled = false;
  const scene: Scene = {
    update() {},
    draw(context) {
      context.fillStyle = "#101828";
      context.fillRect(0, 0, SCREEN_W, 160);
      for (let i = 0; i < 24; i++) {
        const angle = (game.frame / 40 + i / 24) * Math.PI * 2;
        const radius = 30 + ((game.frame + i * 7) % 60);
        context.fillStyle = i % 2 ? "#5070c0" : "#a0c0f8";
        context.fillRect(120 + Math.cos(angle) * radius, 56 + Math.sin(angle) * radius * 0.6, 2, 2);
      }
      const picture = showNew ? toArt.front : fromArt.front;
      const shown = whiteness > 0.5 ? silhouette(picture) : picture;
      context.drawImage(shown, 120 - picture.width / 2, 56 - picture.height / 2);
      drawBattleTextBox(context);
    },
  };
  game.pushScene(scene);
  await game.fade(0, 12);
  cry(creature.specie);
  await game.say(`Cosa? ${oldName} si sta evolvendo!`, { style: "lotta" });
  game.music(undefined);
  for (let i = 0; i < 18; i++) {
    whiteness = 1;
    showNew = i % 2 === 1;
    const delay = Math.max(4, 20 - i);
    await game.wait(delay);
    if (game.input.isHeld("b")) {
      cancelled = true;
      break;
    }
  }
  if (cancelled) {
    showNew = false;
    whiteness = 0;
    await game.say(`Eh? ${oldName} ha smesso di evolversi!`, { style: "lotta" });
  } else {
    showNew = true;
    game.flash = 16;
    await game.wait(20);
    whiteness = 0;
    const before = computeStats(data, creature);
    creature.specie = into;
    levelUpStats(data, creature, before);
    if (!game.state.catturati.includes(into)) game.state.catturati.push(into);
    if (!game.state.visti.includes(into)) game.state.visti.push(into);
    cry(into);
    play("levelup");
    await game.say(`Congratulazioni! ${oldName} si è evoluto in ${(data.specie[into]?.nome ?? into).toUpperCase()}!`, { style: "lotta" });
    for (const move of movesAtLevel(data, into, creature.livello)) await learnMove(game, creature, move, true);
  }
  await game.fade(1, 12);
  game.popScene(scene);
}
