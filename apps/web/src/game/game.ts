import type { Creature } from "../shared/rules.ts";
import { expForLevel, healCreature, initialMoves, maxHp } from "../shared/rules.ts";
import { isWater, parseDirection, type Direction } from "../shared/tiled.ts";
import { playMusic } from "./audio.ts";
import { Input } from "./input.ts";
import { Message, SCREEN_H, SCREEN_W, yesNo, type MessageOptions } from "./ui.ts";
import type { Picture, World } from "./world.ts";

export interface Widget {
  done: boolean;
  update(game: Game): void;
  draw(context: CanvasRenderingContext2D, game: Game): void;
}

export interface Scene {
  update(game: Game): void;
  draw(context: CanvasRenderingContext2D, game: Game): void;
}

export type SaveState = {
  versione: 1;
  nome: string;
  posizione: { mappa: string; x: number; y: number; direzione: Direction };
  squadra: Creature[];
  box: Creature[];
  zaino: Record<string, number>;
  soldi: number;
  flag: string[];
  visti: string[];
  catturati: string[];
  tempo: number;
  cura: { mappa: string; x: number; y: number };
  mosseEmerald?: true;
};

export type Options = { textSpeed: number; music: boolean };

export function readSave(world: World): SaveState | undefined {
  try {
    const state = JSON.parse(localStorage.getItem(saveKey(world)) ?? "null") as SaveState | null;
    if (!state || state.versione !== 1 || !world.maps.has(state.posizione.mappa)) return undefined;
    const data = world.data;
    state.box ??= [];
    if (data.sostituzioniSpecie) {
      const currentSpecies = (id: string) => {
        const replacement = data.sostituzioniSpecie?.[id];
        return replacement && Object.hasOwn(data.specie, replacement) && !Object.hasOwn(data.specie, id) ? replacement : id;
      };
      for (const creature of [...state.squadra, ...state.box]) {
        const replacement = currentSpecies(creature.specie);
        if (replacement === creature.specie) continue;
        creature.specie = replacement;
        const growth = data.specie[replacement]!.crescita;
        const minimumExp = expForLevel(growth, creature.livello);
        const maximumExp = creature.livello < 100 ? expForLevel(growth, creature.livello + 1) - 1 : Infinity;
        creature.exp = Math.max(minimumExp, Math.min(creature.exp, maximumExp));
        creature.ps = Math.min(creature.ps, maxHp(data, creature));
        creature.mosse = initialMoves(data, replacement, creature.livello);
      }
      state.visti = [...new Set((state.visti ?? []).map(currentSpecies))];
      state.catturati = [...new Set((state.catturati ?? []).map(currentSpecies))];
    }
    state.squadra = state.squadra.filter((creature) => data.specie[creature.specie]);
    state.box = state.box.filter((creature) => data.specie[creature.specie]);
    // Una revisione della mappa può aver occupato una vecchia cella di salvataggio.
    for (const position of [state.posizione, state.cura]) {
      if (!position) continue;
      const map = world.maps.get(position.mappa);
      if (!map) continue;
      const canStand = (x: number, y: number) => {
        const index = y * map.width + x;
        return x >= 0 && y >= 0 && x < map.width && y < map.height
          && !map.collision[index] && (!isWater(map.behaviors[index])
            || (map.navigable && fieldItem(data.esplorazione?.navigazione, state.zaino)));
      };
      if (canStand(position.x, position.y)) continue;
      const distance = ({ x, y }: { x: number; y: number }) => Math.abs(x - position.x) + Math.abs(y - position.y);
      const spawn = map.events.filter((event) => event.type === "spawn" && canStand(event.x, event.y))
        .sort((a, b) => distance(a) - distance(b))[0];
      if (spawn) Object.assign(position, { x: spawn.x, y: spawn.y });
    }
    const migrateEmerald = !state.mosseEmerald && Object.values(data.mosse).some((move) => move.emerald);
    for (const creature of [...state.squadra, ...state.box]) {
      const species = data.specie[creature.specie]!;
      if (migrateEmerald && species.pacchetto === "emerald"
          && species.mosse.some(([, id]) => data.mosse[id]?.emerald)
          && !creature.mosse.some(({ id }) => data.mosse[id]?.emerald)) {
        creature.mosse = initialMoves(data, creature.specie, creature.livello);
        continue;
      }
      const validMoves = creature.mosse.filter(({ id }) => Object.hasOwn(data.mosse, id));
      if (validMoves.length === creature.mosse.length) continue;
      const replacements = initialMoves(data, creature.specie, creature.livello)
        .filter(({ id }) => !validMoves.some((slot) => slot.id === id));
      const availableSlots = Math.min(4, creature.mosse.length) - validMoves.length;
      creature.mosse = [...validMoves, ...replacements.slice(Math.max(0, replacements.length - availableSlots))];
    }
    if (migrateEmerald) state.mosseEmerald = true;
    return state;
  } catch {
    return undefined;
  }
}

function saveKey(world: World) {
  return `poketrole/salvataggio/${world.data.nome}`;
}

function fieldItem(item: string | undefined, bag: Record<string, number>) {
  return item !== undefined && (bag[item] ?? 0) > 0;
}

export class Game {
  readonly input: Input;
  readonly context: CanvasRenderingContext2D;
  frame = 0;
  /** Tempo di gioco in millisecondi, avanza a passi fissi. */
  time = 0;
  widgets: Widget[] = [];
  scene!: Scene;
  /** Scene sovrapposte (es. lotta) che sostituiscono il mondo finché sono attive. */
  sceneStack: Scene[] = [];
  state!: SaveState;
  options: Options = { textSpeed: 1, music: true };
  fadeLevel = 0;
  /** Se vero, i widget restano visibili sopra la dissolvenza (messaggi su schermo nero). */
  widgetsAboveFade = false;
  mapMusic: string | undefined;
  fadeColor = "#000000";
  flash = 0;
  /** Immagine a schermo intero e ritratto mostrati dagli script (`immagine`, `ritratto`). */
  overlay: { picture?: Picture; portrait?: Picture } = {};
  private waiters: { frames: number; resolve: () => void }[] = [];
  private frameHooks: (() => void)[] = [];

  constructor(public canvas: HTMLCanvasElement, public world: World) {
    this.context = canvas.getContext("2d", { alpha: false })!;
    this.context.imageSmoothingEnabled = false;
    this.input = new Input(window);
    try {
      const saved = JSON.parse(localStorage.getItem(this.optionsKey) ?? "null") as Partial<Options> | null;
      if (saved) this.options = { ...this.options, ...saved };
    } catch { /* opzioni predefinite */ }
  }

  get saveKey() {
    return saveKey(this.world);
  }

  get optionsKey() {
    return "poketrole/opzioni";
  }

  hasFieldItem(action: "navigazione" | "pesca") {
    return fieldItem(this.world.data.esplorazione?.[action], this.state.zaino);
  }

  saveOptions() {
    try {
      localStorage.setItem(this.optionsKey, JSON.stringify(this.options));
    } catch { /* ignorato */ }
  }

  newState(): SaveState {
    const { data, maps } = this.world;
    const start = data.inizio;
    const map = maps.get(start.mappa) ?? [...maps.values()][0]!;
    const spawn = map.events.find((event) => event.type === "spawn" && event.name === start.spawn) ?? map.events.find((event) => event.type === "spawn");
    const x = spawn?.x ?? Math.floor(map.width / 2);
    const y = spawn?.y ?? Math.floor(map.height / 2);
    return {
      versione: 1,
      nome: data.giocatore.nome,
      posizione: { mappa: map.id, x, y, direzione: parseDirection(start.direzione ?? spawn?.props.direzione, "giu") },
      squadra: [],
      box: [],
      zaino: {},
      soldi: data.giocatore.soldi ?? 3000,
      flag: [],
      visti: [],
      catturati: [],
      tempo: 0,
      cura: { mappa: map.id, x, y },
      mosseEmerald: Object.values(data.mosse).some((move) => move.emerald) ? true : undefined,
    };
  }

  hasSave() {
    try {
      return localStorage.getItem(this.saveKey) !== null;
    } catch {
      return false;
    }
  }

  loadSave(): SaveState | undefined {
    return readSave(this.world);
  }

  writeSave() {
    try {
      localStorage.setItem(this.saveKey, JSON.stringify(this.state));
      return true;
    } catch {
      return false;
    }
  }

  flag(name: string) {
    return this.state.flag.includes(name);
  }

  setFlag(name: string, value = true) {
    const has = this.flag(name);
    if (value && !has) this.state.flag.push(name);
    if (!value && has) this.state.flag = this.state.flag.filter((flag) => flag !== name);
  }

  addItem(id: string, count = 1) {
    this.state.zaino[id] = (this.state.zaino[id] ?? 0) + count;
    if (this.state.zaino[id]! <= 0) delete this.state.zaino[id];
  }

  healParty() {
    for (const creature of this.state.squadra) healCreature(this.world.data, creature);
  }

  /** Aggiunge una creatura alla squadra o al box. Restituisce dove è finita. */
  receiveCreature(creature: Creature): "squadra" | "box" {
    creature.ot ??= this.state.nome;
    if (!this.state.catturati.includes(creature.specie)) this.state.catturati.push(creature.specie);
    if (!this.state.visti.includes(creature.specie)) this.state.visti.push(creature.specie);
    if (this.state.squadra.length < 6) {
      this.state.squadra.push(creature);
      return "squadra";
    }
    this.state.box.push(creature);
    return "box";
  }

  // ———————————————————————————————————————————— Asincronia

  show<T>(widget: Widget & { result: Promise<T> }): Promise<T> {
    this.widgets.push(widget);
    return widget.result;
  }

  say(text: string, options: MessageOptions = {}) {
    return this.show(new Message(text, options));
  }

  /** Mostra una domanda e attende Sì/No; il testo resta visibile sotto la scelta. */
  async ask(text: string, battle = false) {
    const message = new Message(text, { keepOpen: true, style: battle ? "lotta" : "normale" });
    await this.show(message);
    const holder = new StaticWidget((context, game) => message.draw(context, game));
    this.widgets.push(holder);
    const answer = await yesNo(this, battle);
    holder.done = true;
    return answer;
  }

  wait(frames: number) {
    return new Promise<void>((resolve) => this.waiters.push({ frames, resolve }));
  }

  /** Esegue `step` a ogni fotogramma finché restituisce true. */
  animate(step: (frame: number) => boolean | void) {
    return new Promise<void>((resolve) => {
      let frame = 0;
      const hook = () => {
        if (step(frame++) === true) {
          this.frameHooks = this.frameHooks.filter((item) => item !== hook);
          resolve();
        }
      };
      this.frameHooks.push(hook);
    });
  }

  async fade(to: number, frames = 16, color = "#000000") {
    this.fadeColor = color;
    const from = this.fadeLevel;
    await this.animate((frame) => {
      this.fadeLevel = from + ((to - from) * Math.min(frames, frame + 1)) / frames;
      return frame + 1 >= frames;
    });
  }

  pushScene(scene: Scene) {
    this.sceneStack.push(scene);
  }

  popScene(scene: Scene) {
    this.sceneStack = this.sceneStack.filter((item) => item !== scene);
  }

  music(track: string | undefined) {
    playMusic(this.options.music ? track : undefined);
  }

  /** Musica della mappa attuale (ripresa dopo lotte e menu). */
  setMapMusic(track: string | undefined) {
    this.mapMusic = track;
    this.music(track);
  }

  // ———————————————————————————————————————————— Ciclo

  tick() {
    this.input.update();
    this.frame++;
    this.time += 1000 / 60;
    if (this.state) this.state.tempo += 1000 / 60;
    for (const hook of [...this.frameHooks]) hook();
    for (const waiter of this.waiters) waiter.frames--;
    const ready = this.waiters.filter((waiter) => waiter.frames <= 0);
    this.waiters = this.waiters.filter((waiter) => waiter.frames > 0);
    for (const waiter of ready) waiter.resolve();

    this.widgets = this.widgets.filter((widget) => !widget.done);
    const top = [...this.widgets].reverse().find((widget) => !(widget instanceof StaticWidget));
    const scene = this.sceneStack[this.sceneStack.length - 1] ?? this.scene;
    if (top) top.update(this);
    scene?.update(this);
    if (this.flash > 0) this.flash--;
  }

  render() {
    const context = this.context;
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#000";
    context.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const scene = this.sceneStack[this.sceneStack.length - 1] ?? this.scene;
    scene?.draw(context, this);
    this.drawOverlay(context);
    if (!this.widgetsAboveFade) for (const widget of this.widgets) if (!widget.done) widget.draw(context, this);
    if (this.fadeLevel > 0) {
      context.globalAlpha = Math.min(1, this.fadeLevel);
      context.fillStyle = this.fadeColor;
      context.fillRect(0, 0, SCREEN_W, SCREEN_H);
      context.globalAlpha = 1;
    }
    if (this.widgetsAboveFade) for (const widget of this.widgets) if (!widget.done) widget.draw(context, this);
    if (this.flash > 0 && this.flash % 8 < 4) {
      context.fillStyle = "#f8f8f8";
      context.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
  }

  private drawOverlay(context: CanvasRenderingContext2D) {
    const { picture, portrait } = this.overlay;
    if (picture) {
      // Immagine ingrandita a multipli interi, centrata nello spazio sopra i messaggi.
      context.fillStyle = "#101418";
      context.fillRect(0, 0, SCREEN_W, SCREEN_H);
      const area = { w: SCREEN_W, h: SCREEN_H - 48 };
      const scale = Math.max(1, Math.floor(Math.min(area.w / picture.width, area.h / picture.height)));
      const w = Math.min(area.w, picture.width * scale);
      const h = Math.min(area.h, picture.height * scale);
      const x = Math.floor((SCREEN_W - w) / 2);
      const y = Math.floor((area.h - h) / 2) + 2;
      context.drawImage(picture, 0, 0, w / scale, h / scale, x, y, w, h);
      context.strokeStyle = "#f8f0d8";
      context.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
    }
    if (portrait) {
      const size = Math.min(64, portrait.width);
      const x = 6;
      const y = SCREEN_H - 48 - size - 8;
      context.fillStyle = "#283848";
      context.fillRect(x - 3, y - 3, size + 6, size + 6);
      context.fillStyle = "#f8f0d8";
      context.fillRect(x - 1, y - 1, size + 2, size + 2);
      context.drawImage(portrait, 0, 0, size, Math.min(size, portrait.height), x, y, size, Math.min(size, portrait.height));
    }
  }

  start() {
    let last = performance.now();
    let accumulator = 0;
    const step = 1000 / 60;
    const loop = (now: number) => {
      // Il disegno precede l'aggiornamento: così le continuazioni asincrone sono già state eseguite.
      this.render();
      accumulator += Math.min(100, now - last);
      last = now;
      while (accumulator >= step) {
        this.tick();
        accumulator -= step;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

/** Widget che si limita a disegnare (non riceve input). */
export class StaticWidget implements Widget {
  done = false;
  constructor(private painter: (context: CanvasRenderingContext2D, game: Game) => void) {}
  update() {}
  draw(context: CanvasRenderingContext2D, game: Game) {
    this.painter(context, game);
  }
}
