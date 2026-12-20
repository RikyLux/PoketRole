import { FACING_ROW, WALK_CYCLE, spriteFrame } from "../shared/animation.ts";
import { currentDirection, DELTA, isWater, OPPOSITE, TILE, type Direction, type EncounterTerrain } from "../shared/tiled.ts";
import { art, pixelEllipse } from "./art.ts";
import { play } from "./audio.ts";
import { drawText, textWidth } from "./font.ts";
import type { Game, Scene } from "./game.ts";
import { SCREEN_H, SCREEN_W, drawWindow } from "./ui.ts";
import { drawTile, mapNumber, mapProperty, type GameMap, type MapEvent, type Picture } from "./world.ts";

const BUTTON_DIRECTION = { up: "su", down: "giu", left: "sinistra", right: "destra" } as const;
const PLAYER_SCREEN_X = 112;
const PLAYER_SCREEN_Y = 64;

export class Actor {
  /** Cella occupata (durante un passo è la cella di arrivo). */
  x: number;
  y: number;
  /** Pixel ancora da percorrere verso la cella di arrivo. */
  offset = 0;
  speed = 1;
  facing: Direction;
  step = 0;
  jumping = false;
  jumpLength = 0;
  bumpTimer = 0;
  emote = 0;
  hidden = false;
  running = false;
  origin: { x: number; y: number };
  idle = Math.floor(Math.random() * 120);

  constructor(public sprite: string | undefined, x: number, y: number, facing: Direction, public event?: MapEvent) {
    this.x = x;
    this.y = y;
    this.facing = facing;
    this.origin = { x, y };
  }

  get moving() {
    return this.offset > 0;
  }

  /** Posizione in pixel del vertice in alto a sinistra della cella visualizzata. */
  pixel() {
    const delta = DELTA[this.facing];
    return { x: this.x * TILE - delta.x * this.offset, y: this.y * TILE - delta.y * this.offset };
  }

  begin(direction: Direction, speed: number, distance = 1) {
    this.facing = direction;
    const delta = DELTA[direction];
    this.x += delta.x * distance;
    this.y += delta.y * distance;
    this.offset = TILE * distance;
    this.speed = speed;
    this.step++;
  }

  /** Avanza di un fotogramma; restituisce true quando il passo è completato. */
  advance() {
    if (!this.offset) return false;
    this.offset = Math.max(0, this.offset - this.speed);
    if (!this.offset) {
      this.jumping = false;
      return true;
    }
    return false;
  }

  frameColumn() {
    if (this.moving) {
      const total = this.jumping ? TILE * this.jumpLength : TILE;
      const progress = 1 - this.offset / total;
      if (this.jumping) return 0;
      return WALK_CYCLE[((this.step - 1) % 2) * 2 + (progress >= 0.5 ? 1 : 0)]!;
    }
    if (this.bumpTimer > 0) return Math.floor(this.bumpTimer / 16) % 2 ? (Math.floor(this.bumpTimer / 32) % 2 ? 1 : 2) : 0;
    return 0;
  }

  jumpHeight() {
    if (!this.jumping) return 0;
    const total = TILE * this.jumpLength;
    const progress = 1 - this.offset / total;
    return Math.round(Math.sin(progress * Math.PI) * 10);
  }
}

type MapPopup = { text: string; timer: number };

export class Overworld implements Scene {
  map!: GameMap;
  player!: Actor;
  actors: Actor[] = [];
  busy = false;
  private turnDelay = 0;
  private popup?: MapPopup;
  private stepsSinceEncounter = 0;
  /** Callback esterni (script, lotte, menu) collegati da main.ts. */
  hooks!: {
    runEvent: (event: MapEvent, actor?: Actor, trigger?: "interact" | "enter" | "vista") => Promise<void>;
    wildEncounter: (specie: string, level: number, terrain: EncounterTerrain) => Promise<void>;
    startMenu: () => Promise<void>;
  };

  constructor(private game: Game) {}

  get world() {
    return this.game.world;
  }

  enter(mapId: string, x: number, y: number, facing: Direction, options: { popup?: boolean } = {}) {
    const map = this.world.maps.get(mapId);
    if (!map) throw new Error(`Mappa inesistente: ${mapId}`);
    const previous = this.map;
    this.map = map;
    if (!this.player) this.player = new Actor(this.world.data.giocatore.sprite, x, y, facing);
    this.player.x = x;
    this.player.y = y;
    this.player.facing = facing;
    this.player.offset = 0;
    this.player.jumping = false;
    this.loadActors();
    this.syncState();
    this.onMapChanged(previous, options.popup ?? true);
  }

  private onMapChanged(previous: GameMap | undefined, popup: boolean) {
    this.game.setMapMusic(String(mapProperty(this.map, "musica") ?? "borgo"));
    if (popup && this.map.showName && previous?.name !== this.map.name) this.popup = { text: this.map.name, timer: 0 };
  }

  visible(event: MapEvent) {
    if (this.game.flag(`nascosto:${event.uid}`)) return false;
    return this.condition(event.condition);
  }

  condition(expression: string) {
    const text = expression.trim();
    if (!text) return true;
    return text.split(/\s*&&\s*|\s+e\s+/).every((part) => {
      const negate = part.startsWith("!");
      const name = negate ? part.slice(1).trim() : part.trim();
      let value: boolean;
      if (name === "ha_creature") value = this.game.state.squadra.length > 0;
      else if (name.startsWith("oggetto:")) value = (this.game.state.zaino[name.slice(8)] ?? 0) > 0;
      else value = this.game.flag(name);
      return negate ? !value : value;
    });
  }

  loadActors() {
    this.actors = [];
    for (const event of this.map.events) {
      if (!["npc", "allenatore", "creatura", "oggetto"].includes(event.type)) continue;
      const actor = new Actor(event.sprite, event.x, event.y, event.facing, event);
      actor.hidden = !this.visible(event);
      this.actors.push(actor);
    }
  }

  refreshVisibility() {
    for (const actor of this.actors) if (actor.event) actor.hidden = !this.visible(actor.event);
  }

  syncState() {
    this.game.state.posizione = { mappa: this.map.id, x: this.player.x, y: this.player.y, direzione: this.player.facing };
  }

  // ——————————————————————————————————— Geometria e connessioni

  /** Restituisce la mappa e le coordinate locali di una cella espressa nelle coordinate della mappa attuale. */
  resolve(x: number, y: number): { map: GameMap; x: number; y: number; border?: boolean } | undefined {
    const map = this.map;
    if (x >= 0 && y >= 0 && x < map.width && y < map.height) return { map, x, y };
    for (const connection of map.connections) {
      const target = this.world.maps.get(connection.mappa);
      if (!target) continue;
      const { offset } = connection;
      let lx = 0, ly = 0;
      switch (connection.direzione) {
        case "su": lx = x - offset; ly = y + target.height; break;
        case "giu": lx = x - offset; ly = y - map.height; break;
        case "sinistra": lx = x + target.width; ly = y - offset; break;
        case "destra": lx = x - map.width; ly = y - offset; break;
      }
      const side = connection.direzione;
      const beyond = side === "su" ? y < 0 : side === "giu" ? y >= map.height : side === "sinistra" ? x < 0 : x >= map.width;
      if (beyond && lx >= 0 && ly >= 0 && lx < target.width && ly < target.height) return { map: target, x: lx, y: ly };
    }
    if (map.border) {
      const { x: bx, y: by, w, h } = map.border;
      return { map, x: bx + (((x % w) + w) % w), y: by + (((y % h) + h) % h), border: true };
    }
    return undefined;
  }

  eventsAt(x: number, y: number) {
    return this.map.events.filter((event) => event.x === x && event.y === y && this.visible(event));
  }

  actorAt(x: number, y: number, except?: Actor) {
    return this.actors.find((actor) => actor !== except && !actor.hidden && (
      (actor.x === x && actor.y === y) || (actor.moving && actor.x - DELTA[actor.facing].x === x && actor.y - DELTA[actor.facing].y === y)
    ));
  }

  /** Verifica se `actor` può entrare nella cella (x, y) della mappa attuale andando in `direction`. */
  passable(x: number, y: number, direction: Direction, actor: Actor): "si" | "no" | "salto" {
    const cell = this.resolve(x, y);
    if (!cell || cell.border) return "no";
    const index = cell.y * cell.map.width + cell.x;
    const behavior = cell.map.behaviors[index];
    if (actor === this.player && cell.map === this.map
        && this.eventsAt(x, y).some((event) => event.type === "warp" && event.props.attivazione !== "interagisci")) return "si";
    if (behavior?.startsWith("sporgenza-")) {
      const ledge = behavior.slice("sporgenza-".length);
      return ledge === direction ? "salto" : "no";
    }
    if (cell.map.collision[index]) return "no";
    if (isWater(behavior) && (actor !== this.player || !cell.map.navigable || !this.game.hasFieldItem("navigazione"))) return "no";
    if (cell.map === this.map) {
      if (this.actorAt(x, y, actor)) return "no";
      if (actor !== this.player && this.player.x === x && this.player.y === y) return "no";
      if (actor !== this.player && this.player.moving && this.player.x - DELTA[this.player.facing].x === x && this.player.y - DELTA[this.player.facing].y === y) return "no";
    }
    return "si";
  }

  behaviorAt(x: number, y: number) {
    const cell = this.resolve(x, y);
    return cell ? cell.map.behaviors[cell.y * cell.map.width + cell.x] ?? "" : "";
  }

  // ——————————————————————————————————— Aggiornamento

  update(game: Game) {
    // NPC e attori si animano anche quando il giocatore è occupato.
    for (const actor of this.actors) this.updateActor(actor);
    if (this.popup) {
      this.popup.timer++;
      if (this.popup.timer > 160) this.popup = undefined;
    }
    let justStepped = false;
    if (this.player.moving) {
      const wasJumping = this.player.jumping;
      if (!this.player.advance()) return;
      if (this.onStepComplete(wasJumping)) return;
      justStepped = true;
    }
    if (this.busy || game.widgets.length || game.sceneStack.length) {
      this.player.bumpTimer = 0;
      return;
    }
    const input = game.input;
    if (input.pressed("start")) {
      play("menu");
      void this.runBusy(() => this.hooks.startMenu());
      return;
    }
    if (input.pressed("a")) {
      void this.interact();
      return;
    }
    const button = input.direction();
    if (!button) {
      this.player.bumpTimer = 0;
      this.turnDelay = 0;
      return;
    }
    const direction = BUTTON_DIRECTION[button];
    if (!justStepped && direction !== this.player.facing && !this.player.bumpTimer && input.heldFrames(button) < 6) {
      this.player.facing = direction;
      this.turnDelay = 6;
      return;
    }
    if (this.turnDelay > 0) {
      this.turnDelay--;
      if (this.turnDelay > 0) return;
    }
    this.player.facing = direction;
    this.tryMove(direction, input.isHeld("b"));
  }

  private tryMove(direction: Direction, running: boolean) {
    const player = this.player;
    const delta = DELTA[direction];
    const nx = player.x + delta.x;
    const ny = player.y + delta.y;
    const result = this.passable(nx, ny, direction, player);
    if (result === "no") {
      if (player.bumpTimer % 32 === 0) play("bump");
      player.bumpTimer++;
      return;
    }
    player.bumpTimer = 0;
    if (result === "salto") {
      const landing = this.passable(nx + delta.x, ny + delta.y, direction, player);
      if (landing !== "si") return;
      play("jump");
      player.jumping = true;
      player.jumpLength = 2;
      player.begin(direction, 1, 2);
    } else {
      player.running = running && !isWater(this.behaviorAt(nx, ny)) && !isWater(this.behaviorAt(player.x, player.y));
      player.begin(direction, player.running ? 2 : 1);
    }
    this.crossConnection();
    if (this.behaviorAt(player.x, player.y) === "erba-alta") play("grass");
  }

  /** Se il giocatore è entrato in una mappa collegata, la rende la mappa attuale. */
  private crossConnection() {
    const player = this.player;
    if (player.x >= 0 && player.y >= 0 && player.x < this.map.width && player.y < this.map.height) return;
    const cell = this.resolve(player.x, player.y);
    if (!cell || cell.map === this.map) return;
    const previous = this.map;
    this.map = cell.map;
    player.x = cell.x;
    player.y = cell.y;
    this.loadActors();
    this.onMapChanged(previous, true);
  }

  /** Controlli di fine passo. Restituisce true se è partito un evento (il giocatore si ferma). */
  private onStepComplete(jumped: boolean): boolean {
    this.syncState();
    const player = this.player;
    if (jumped) play("bump");
    const events = this.eventsAt(player.x, player.y);
    const warp = events.find((event) => event.type === "warp" && event.props.attivazione !== "interagisci");
    if (warp) {
      void this.runBusy(() => this.warp(warp));
      return true;
    }
    const trigger = events.find((event) => event.type === "trigger");
    if (trigger) {
      void this.runBusy(() => this.hooks.runEvent(trigger, undefined, "enter"));
      return true;
    }
    const behavior = this.behaviorAt(player.x, player.y);
    const current = currentDirection(behavior);
    if (current) {
      this.tryMove(current, false);
      if (player.moving) return true;
    }
    if (this.checkTrainers()) return true;
    if (behavior === "erba-alta") return this.checkWildEncounter("erba");
    if (behavior === "grotta") return this.checkWildEncounter("grotta");
    return isWater(behavior) && this.checkWildEncounter("acqua");
  }

  async runBusy(task: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    try {
      await task();
    } catch (error) {
      console.error(error);
      await this.game.say(`Errore nello script: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.busy = false;
      this.refreshVisibility();
    }
  }

  private checkWildEncounter(terrain: Exclude<EncounterTerrain, "pesca">): boolean {
    if (!this.map.encounters[terrain].length) return false;
    if (!this.game.state.squadra.some((creature) => creature.ps > 0)) return false;
    this.stepsSinceEncounter++;
    // Come su GBA: nessun incontro nei primissimi passi dopo una lotta.
    if (this.stepsSinceEncounter < 3) return false;
    const chance = Math.min(1, this.encounterRate() / 180);
    if (Math.random() >= chance) return false;
    const encounter = this.selectEncounter(terrain);
    if (!encounter) return false;
    this.stepsSinceEncounter = 0;
    void this.runBusy(() => this.hooks.wildEncounter(encounter.specie, encounter.level, terrain));
    return true;
  }

  private selectEncounter(terrain: EncounterTerrain) {
    const slots = this.map.encounters[terrain].filter(({ specie }) => Object.hasOwn(this.world.data.specie, specie));
    const total = slots.reduce((sum, slot) => sum + slot.peso, 0);
    let pick = Math.random() * total;
    const slot = slots.find((candidate) => (pick -= candidate.peso) < 0);
    if (slot) return { specie: slot.specie, level: slot.min + Math.floor(Math.random() * (slot.max - slot.min + 1)) };
  }

  /** Controlla se un allenatore vede il giocatore; in tal caso avvia la sfida. */
  private checkTrainers(): boolean {
    for (const actor of this.actors) {
      const event = actor.event;
      if (!event || event.type !== "allenatore" || actor.hidden) continue;
      if (this.game.flag(`sconfitto:${event.uid}`)) continue;
      const range = Number(event.props.vista ?? 4);
      const delta = DELTA[actor.facing];
      let seen = false;
      for (let distance = 1; distance <= range; distance++) {
        const x = actor.x + delta.x * distance;
        const y = actor.y + delta.y * distance;
        if (isWater(this.behaviorAt(x, y))) break;
        if (x === this.player.x && y === this.player.y) {
          seen = true;
          break;
        }
        const cell = this.resolve(x, y);
        if (!cell || cell.map.collision[cell.y * cell.map.width + cell.x] || this.actorAt(x, y, actor)) break;
      }
      if (!seen) continue;
      void this.runBusy(async () => {
        play("exclaim");
        actor.emote = 40;
        await this.game.wait(40);
        // L'allenatore si avvicina fino alla cella accanto al giocatore.
        while (Math.abs(actor.x - this.player.x) + Math.abs(actor.y - this.player.y) > 1) {
          actor.begin(actor.facing, 1);
          await this.game.animate(() => !actor.moving);
        }
        this.player.facing = OPPOSITE[actor.facing];
        await this.hooks.runEvent(event, actor, "vista");
      });
      return true;
    }
    return false;
  }

  private async interact() {
    const delta = DELTA[this.player.facing];
    const x = this.player.x + delta.x;
    const y = this.player.y + delta.y;
    const actor = this.actorAt(x, y);
    if (actor?.event) {
      await this.runBusy(async () => {
        if (actor.event!.type === "npc" || actor.event!.type === "allenatore") {
          if (String(actor.event!.props.movimento ?? "") !== "fisso") actor.facing = OPPOSITE[this.player.facing];
        }
        await this.hooks.runEvent(actor.event!, actor, "interact");
      });
      return;
    }
    const ahead = this.eventsAt(x, y);
    const passages = [...ahead, ...this.eventsAt(this.player.x, this.player.y)];
    const warp = passages.find((event) => event.type === "warp" && event.props.attivazione === "interagisci");
    if (warp) return this.runBusy(() => this.warp(warp));
    const event = ahead.find((candidate) => candidate.type === "cartello" || candidate.type === "nascosto");
    if (event) return this.runBusy(() => this.hooks.runEvent(event, undefined, "interact"));
    if (this.map.encounters.pesca.length && isWater(this.behaviorAt(x, y))) await this.runBusy(() => this.fish());
  }

  private async fish() {
    if (!this.game.hasFieldItem("pesca")) {
      await this.game.say("Qui puoi pescare con una canna.");
      return;
    }
    if (!this.game.state.squadra.some((creature) => creature.ps > 0)) {
      await this.game.say("Ti serve una creatura in grado di lottare.");
      return;
    }
    await this.game.say("Lanci la lenza e aspetti…");
    const encounter = Math.random() < 0.8 ? this.selectEncounter("pesca") : undefined;
    if (encounter) {
      await this.game.say("Ha abboccato!");
      await this.hooks.wildEncounter(encounter.specie, encounter.level, "pesca");
    } else await this.game.say("Nessuna abboccata.");
  }

  async warp(event: MapEvent) {
    const destination = String(event.props.mappa ?? event.props.destinazione ?? "");
    const arrival = String(event.props.arrivo ?? "");
    const map = this.world.maps.get(destination);
    if (!map) {
      await this.game.say(`Il passaggio non porta da nessuna parte (${destination || "destinazione mancante"}).`);
      return;
    }
    const target = map.events.find((candidate) => candidate.name === arrival && (candidate.type === "spawn" || candidate.type === "warp"))
      ?? map.events.find((candidate) => candidate.type === "spawn");
    play("door");
    await this.game.fade(1, 14);
    const facing = target ? (target.props.direzione ? target.facing : this.player.facing) : this.player.facing;
    this.enter(map.id, target?.x ?? 0, target?.y ?? 0, facing);
    await this.game.wait(4);
    await this.game.fade(0, 14);
    if (target?.type === "warp") {
      // Arrivati su una porta, si fa un passo fuori.
      const exit = (target.props.uscita as Direction | undefined) ?? "giu";
      this.player.begin(exit, 1);
      await this.game.animate(() => !this.player.moving);
      this.syncState();
    }
  }

  async teleport(mapId: string, x: number, y: number, facing: Direction) {
    await this.game.fade(1, 14);
    this.enter(mapId, x, y, facing);
    await this.game.wait(4);
    await this.game.fade(0, 14);
  }

  private updateActor(actor: Actor) {
    if (actor.emote > 0) actor.emote--;
    if (actor.moving) {
      actor.advance();
      return;
    }
    if (this.busy || actor.hidden || !actor.event) return;
    const movement = actor.event.movement;
    actor.idle--;
    if (actor.idle > 0) return;
    actor.idle = 60 + Math.floor(Math.random() * 120);
    const directions: Direction[] = ["su", "giu", "sinistra", "destra"];
    const direction = directions[Math.floor(Math.random() * 4)]!;
    if (movement === "gira" || movement === "guarda") {
      actor.facing = direction;
    } else if (movement === "vaga") {
      const radius = Number(actor.event.props.raggio ?? 2);
      const delta = DELTA[direction];
      const nx = actor.x + delta.x;
      const ny = actor.y + delta.y;
      actor.facing = direction;
      if (Math.abs(nx - actor.origin.x) <= radius && Math.abs(ny - actor.origin.y) <= radius
        && nx >= 0 && ny >= 0 && nx < this.map.width && ny < this.map.height
        && this.passable(nx, ny, direction, actor) === "si"
        && !this.eventsAt(nx, ny).some((event) => event.type === "warp" || event.type === "trigger")) {
        actor.begin(direction, 1);
      }
    }
  }

  // ——————————————————————————————————— Disegno

  camera() {
    const pixel = this.player.pixel();
    return { x: pixel.x - PLAYER_SCREEN_X, y: pixel.y - PLAYER_SCREEN_Y };
  }

  draw(context: CanvasRenderingContext2D, game: Game) {
    const camera = this.camera();
    context.fillStyle = this.map.background;
    context.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const firstX = Math.floor(camera.x / TILE);
    const firstY = Math.floor(camera.y / TILE);
    const columns = Math.ceil(SCREEN_W / TILE) + 1;
    const rows = Math.ceil(SCREEN_H / TILE) + 1;
    const time = game.time;
    const cells: { sx: number; sy: number; cell: NonNullable<ReturnType<Overworld["resolve"]>>; wx: number; wy: number }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const wx = firstX + column;
        const wy = firstY + row;
        const cell = this.resolve(wx, wy);
        if (!cell) continue;
        cells.push({ sx: wx * TILE - camera.x, sy: wy * TILE - camera.y, cell, wx, wy });
      }
    }
    for (const { sx, sy, cell } of cells) {
      const index = cell.y * cell.map.width + cell.x;
      for (const layer of cell.map.below) drawTile(context, cell.map.tilesets, layer.data![index]!, sx, sy, time);
    }

    const sprites: { y: number; draw: () => void }[] = [];
    for (const actor of this.actors) {
      if (actor.hidden) continue;
      sprites.push({ y: actor.pixel().y, draw: () => this.drawActor(context, actor, camera, time) });
    }
    sprites.push({ y: this.player.pixel().y, draw: () => this.drawActor(context, this.player, camera, time) });
    sprites.sort((a, b) => a.y - b.y);
    for (const sprite of sprites) sprite.draw();

    for (const { sx, sy, cell } of cells) {
      const index = cell.y * cell.map.width + cell.x;
      for (const layer of cell.map.above) drawTile(context, cell.map.tilesets, layer.data![index]!, sx, sy, time);
    }
    for (const actor of [...this.actors, this.player]) {
      if (actor.emote > 0 && !actor.hidden) {
        const pixel = actor.pixel();
        const bounce = actor.emote > 32 ? (40 - actor.emote) : 8;
        context.drawImage(art().exclaim, pixel.x - camera.x + 2, pixel.y - camera.y - 22 - Math.min(8, bounce) + 8);
      }
    }
    this.drawPopup(context);
  }

  private spriteFor(id: string | undefined, actor: Actor, time: number): { picture?: Picture; walking: boolean; w: number; h: number; sx: number; sy: number } {
    const none = { walking: false, w: 16, h: 16, sx: 0, sy: 0 };
    if (!id) return none;
    const data = this.world.data.sprite[id];
    const picture = this.world.pictures.get(id);
    if (data && picture) {
      const frame = spriteFrame(data, picture, time, FACING_ROW[actor.facing], actor.frameColumn());
      if (frame) return { picture, walking: data.camminata === true, w: frame.w, h: frame.h, sx: frame.x, sy: frame.y };
    }
    const creature = this.world.creatureArt.get(id.replace(/-mappa$/, ""));
    if (creature?.map) {
      const frames = creature.mapFrames ?? [creature.map];
      const frame = frames[Math.floor(time / 260) % frames.length]!;
      return { picture: frame, walking: false, w: frame.width, h: frame.height, sx: 0, sy: 0 };
    }
    return none;
  }

  private drawActor(context: CanvasRenderingContext2D, actor: Actor, camera: { x: number; y: number }, time: number) {
    const pixel = actor.pixel();
    const x = pixel.x - camera.x;
    const y = pixel.y - camera.y;
    if (x < -32 || y < -48 || x > SCREEN_W + 16 || y > SCREEN_H + 32) return;
    const event = actor.event;
    let spriteId = actor.sprite;
    if (event?.type === "creatura" && !spriteId) spriteId = `${String(event.props.specie ?? "")}-mappa`;
    const running = this.world.data.giocatore.corsa;
    if (actor === this.player && actor.running && actor.moving && running && this.world.pictures.has(running)) spriteId = running;
    const info = this.spriteFor(spriteId, actor, time);
    const lift = actor.jumpHeight();
    if (actor === this.player && isWater(this.behaviorAt(actor.x, actor.y))) {
      pixelEllipse(context, x + 8, y + 13, 9, 4, "#40658d");
      pixelEllipse(context, x + 8, y + 13, 6, 2, "#c1e9f4");
    }
    if (actor.jumping) pixelEllipse(context, x + 8, y + 14, 6, 2, "rgba(0,0,0,0.35)");
    if (!info.picture) {
      if (event?.type === "oggetto" || !event || event.type === "npc") context.drawImage(art().itemBall, x + 2, y + 3);
      return;
    }
    if (info.walking) {
      context.drawImage(info.picture, info.sx, info.sy, info.w, info.h, x + Math.floor((TILE - info.w) / 2), y + TILE - info.h - lift, info.w, info.h);
    } else {
      const bob = event?.type === "creatura" ? (Math.floor(time / 400) % 2) : 0;
      const flip = event?.type === "creatura" && actor.facing === "destra";
      // Le icone grandi delle creature (32 px) poggiano sulla cella e sporgono ai lati.
      const top = y + TILE - info.h - bob - lift + (event?.type === "creatura" && info.h > TILE ? Math.floor(info.h / 8) : 0);
      context.save();
      if (flip) {
        context.translate(x + TILE, 0);
        context.scale(-1, 1);
        context.drawImage(info.picture, info.sx, info.sy, info.w, info.h, Math.floor((TILE - info.w) / 2), top, info.w, info.h);
      } else {
        context.drawImage(info.picture, info.sx, info.sy, info.w, info.h, x + Math.floor((TILE - info.w) / 2), top, info.w, info.h);
      }
      context.restore();
    }
    // L'erba alta copre la parte bassa di chi ci sta sopra.
    if (actor.offset < 8 && !actor.jumping && this.behaviorAt(actor.x, actor.y) === "erba-alta") {
      const cell = this.resolve(actor.x, actor.y)!;
      const index = cell.y * cell.map.width + cell.x;
      const tx = actor.x * TILE - camera.x;
      const ty = actor.y * TILE - camera.y;
      for (const layer of cell.map.below) {
        const gid = layer.data![index]!;
        if (gid) drawTile(context, cell.map.tilesets, gid, tx, ty, time, { sy: 9, h: 7 });
      }
    }
  }

  private drawPopup(context: CanvasRenderingContext2D) {
    if (!this.popup) return;
    const { timer, text } = this.popup;
    const slide = timer < 16 ? timer * 2 - 32 : timer > 144 ? -(timer - 144) * 2 : 0;
    const width = Math.max(80, textWidth(text) + 24);
    drawWindow(context, 4, slide + 2, width, 26, "cartello");
    drawText(context, text, 4 + Math.floor((width - textWidth(text)) / 2), slide + 10, { color: "#503818", shadow: "#d8c098" });
  }

  encounterRate() {
    return mapNumber(this.map, "tasso_incontri", this.map.encounters.tasso);
  }
}
