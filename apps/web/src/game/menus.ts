import { STATS, STAT_NAMES, type ItemData } from "../shared/data.ts";
import { computeStats, displayName, expForLevel, maxHp, type Creature } from "../shared/rules.ts";
import { play } from "./audio.ts";
import { drawHpBar, drawStatusBadge } from "./battle.ts";
import { drawMini, drawText, drawTextRight, TEXT_DARK, TEXT_WHITE, textWidth, wrap } from "./font.ts";
import { StaticWidget, type Game } from "./game.ts";
import { ListMenu, PromiseWidget, SCREEN_H, SCREEN_W, drawCursor, drawWindow } from "./ui.ts";

const BLUE_BG = "#305878";

function background(context: CanvasRenderingContext2D, color = BLUE_BG, stripe = "#3a6688") {
  context.fillStyle = color;
  context.fillRect(0, 0, SCREEN_W, SCREEN_H);
  context.fillStyle = stripe;
  for (let y = -SCREEN_W; y < SCREEN_H; y += 12) {
    for (let x = 0; x < SCREEN_W; x += 1) {
      const yy = y + x;
      if (yy >= 0 && yy < SCREEN_H) context.fillRect(x, yy, 1, 5);
    }
  }
}

function header(context: CanvasRenderingContext2D, text: string) {
  context.fillStyle = "#203848";
  context.fillRect(0, 0, SCREEN_W, 16);
  drawText(context, text, 6, 3, TEXT_WHITE);
}

function icon(game: Game, creature: Creature) {
  const art = game.world.creatureArt.get(creature.specie);
  return art?.map ?? art?.front;
}

// ——————————————————————————————————————————— Menu START

export async function startMenu(game: Game) {
  let cursor = 0;
  for (;;) {
    const items = ["DEX", "SQUADRA", "ZAINO", game.state.nome, "SALVA", "OPZIONI", "ESCI"];
    const menu = new ListMenu(items, { x: 160, y: 2, w: 78 }, { start: cursor });
    const choice = await game.show(menu);
    cursor = Math.max(0, choice);
    if (choice < 0 || choice === 6) return;
    if (choice === 0) await game.show(new DexScreen(game));
    if (choice === 1) {
      if (!game.state.squadra.length) {
        await game.say("Non hai ancora nessuna creatura.");
        continue;
      }
      await partyMenu(game);
    }
    if (choice === 2) await bagMenu(game);
    if (choice === 3) await game.show(new TrainerCard(game));
    if (choice === 4) {
      if (await game.ask("Vuoi salvare la partita?")) {
        await game.say("Salvataggio in corso… Non chiudere la pagina.", { auto: 30 });
        const ok = game.writeSave();
        play("save");
        await game.say(ok ? `${game.state.nome} ha salvato la partita.` : "Il browser non permette di salvare.");
      }
      return;
    }
    if (choice === 5) await game.show(new OptionsScreen(game));
  }
}

/** Tiene disegnata una schermata (ferma) dietro ai widget aperti da `run`. */
async function behind<T>(game: Game, screen: { draw(context: CanvasRenderingContext2D, game: Game): void }, run: () => Promise<T>) {
  const holder = new StaticWidget((context, current) => screen.draw(context, current));
  game.widgets.push(holder);
  try {
    return await run();
  } finally {
    holder.done = true;
  }
}

async function partyMenu(game: Game) {
  let cursor = 0;
  for (;;) {
    const screen = new PartyScreen(game, { mode: "menu", active: -1, cursor });
    const index = await game.show(screen);
    if (index < 0) return;
    cursor = index;
    const name = displayName(game.world.data, game.state.squadra[index]!);
    screen.message = `Cosa fare con ${name}?`;
    const action = await behind(game, screen, () => game.show(new ListMenu(["STATO", "SPOSTA", "ANNULLA"], { x: 160, y: 84, w: 78 })));
    if (action === 0) await game.show(new SummaryScreen(game, index));
    if (action === 1) {
      const other = await game.show(new PartyScreen(game, { mode: "sposta", active: index }));
      if (other >= 0 && other !== index) {
        const party = game.state.squadra;
        [party[index], party[other]] = [party[other]!, party[index]!];
        play("select");
      }
    }
  }
}

async function bagMenu(game: Game) {
  let cursor = 0;
  for (;;) {
    const bag = new BagScreen(game, { mode: "menu", cursor });
    const id = await game.show(bag);
    if (!id) return;
    cursor = bag.position;
    const item = game.world.data.oggetti[id]!;
    const action = await behind(game, bag, async () => {
      const choice = await game.show(new ListMenu(["USA", "ANNULLA"], { x: 160, y: 100, w: 78 }));
      if (choice === 0 && (item.tipo === "sfera" || item.tipo === "chiave")) {
        await game.say(`Il professore dice sempre: “${game.state.nome}, ogni cosa a suo tempo!”`);
        await game.say("Non è il momento di usarlo.");
        return -1;
      }
      if (choice === 0 && !game.state.squadra.length) {
        await game.say("Non hai creature su cui usarlo.");
        return -1;
      }
      return choice;
    });
    if (action !== 0) continue;
    const party = new PartyScreen(game, { mode: "oggetto", active: -1, item: id });
    const target = await game.show(party);
    if (target < 0) continue;
    await behind(game, party, () => useItemOutside(game, id, item, game.state.squadra[target]!));
  }
}

async function useItemOutside(game: Game, id: string, item: ItemData, creature: Creature) {
  const data = game.world.data;
  const name = displayName(data, creature);
  if (item.tipo === "cura") {
    const max = maxHp(data, creature);
    if (creature.ps <= 0 || creature.ps >= max) {
      await game.say("Non avrebbe alcun effetto.");
      return;
    }
    const before = creature.ps;
    creature.ps = Math.min(max, creature.ps + (item.valore ?? 20));
    game.addItem(id, -1);
    play("heal");
    await game.say(`I PS di ${name} sono aumentati di ${creature.ps - before}.`);
  } else if (item.tipo === "stato") {
    if (!creature.stato) {
      await game.say("Non avrebbe alcun effetto.");
      return;
    }
    delete creature.stato;
    delete creature.sonno;
    delete creature.tossina;
    game.addItem(id, -1);
    play("heal");
    await game.say(`${name} sta di nuovo bene!`);
  } else if (item.tipo === "rianima") {
    if (creature.ps > 0) {
      await game.say("Non avrebbe alcun effetto.");
      return;
    }
    creature.ps = Math.max(1, Math.floor(maxHp(data, creature) / 2));
    game.addItem(id, -1);
    play("heal");
    await game.say(`${name} si è ripreso!`);
  }
}

// ——————————————————————————————————————————— Squadra

type PartyMode = "menu" | "lotta" | "oggetto" | "sposta";

export class PartyScreen extends PromiseWidget<number> {
  private cursor = 0;
  /** Testo che sostituisce la richiesta in basso (es. mentre è aperto un sottomenu). */
  message?: string;
  constructor(private game: Game, private options: { mode: PartyMode; active: number; forced?: boolean; item?: string; cursor?: number }) {
    super();
    this.cursor = Math.max(0, options.mode === "sposta" ? options.active : Math.min(options.cursor ?? 0, Math.max(0, game.state.squadra.length - 1)));
  }

  private get count() {
    return this.game.state.squadra.length;
  }

  update(game: Game) {
    const slots = this.count + (this.options.forced ? 0 : 1);
    const before = this.cursor;
    if (game.input.repeat("down")) this.cursor = (this.cursor + 1) % slots;
    if (game.input.repeat("up")) this.cursor = (this.cursor - 1 + slots) % slots;
    if (game.input.pressed("right") && this.cursor === 0 && this.count > 1) this.cursor = 1;
    if (game.input.pressed("left") && this.cursor > 0 && this.cursor < this.count) this.cursor = 0;
    if (before !== this.cursor) play("cursor");
    if (game.input.pressed("a")) {
      play("select");
      this.finish(this.cursor >= this.count ? -1 : this.cursor);
    } else if (game.input.pressed("b") && !this.options.forced) {
      play("select");
      this.finish(-1);
    }
  }

  private prompt() {
    switch (this.options.mode) {
      case "lotta": return this.options.forced ? "Scegli chi mandare in campo." : "Scegli una creatura.";
      case "oggetto": return "Su quale creatura?";
      case "sposta": return "Con chi vuoi scambiarla?";
      default: return "Scegli una creatura.";
    }
  }

  draw(context: CanvasRenderingContext2D, game: Game) {
    background(context, "#285878", "#306488");
    const party = game.state.squadra;
    party.forEach((creature, index) => {
      const selected = index === this.cursor;
      const marked = this.options.mode === "sposta" && index === this.options.active;
      if (index === 0) this.drawBig(context, creature, selected, marked);
      else this.drawSlot(context, creature, index, selected, marked);
    });
    for (let index = Math.max(1, party.length); index < 6; index++) {
      const y = 6 + (index - 1) * 24;
      context.fillStyle = "#284860";
      context.fillRect(92, y, 144, 20);
    }
    drawWindow(context, 2, 128, 172, 30);
    drawText(context, this.message ?? this.prompt(), 10, 136);
    if (!this.options.forced) {
      const selected = this.cursor >= this.count;
      context.fillStyle = selected ? "#f86838" : "#204060";
      context.fillRect(178, 132, 60, 22);
      context.fillStyle = selected ? "#f8b090" : "#5890b8";
      context.fillRect(179, 133, 58, 20);
      drawText(context, "ANNULLA", 186, 138, TEXT_WHITE);
    }
  }

  private plate(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, creature: Creature, selected: boolean, marked: boolean) {
    const fainted = creature.ps <= 0;
    context.fillStyle = selected ? "#f86838" : marked ? "#f8d030" : "#183850";
    context.fillRect(x, y, w, h);
    context.fillStyle = fainted ? "#d08878" : selected ? "#f8c8a0" : "#78b8e0";
    context.fillRect(x + 1, y + 1, w - 2, h - 2);
    context.fillStyle = fainted ? "#e0a090" : selected ? "#f8e0c8" : "#a0d0f0";
    context.fillRect(x + 2, y + 2, w - 4, Math.min(8, h - 4));
  }

  private drawBig(context: CanvasRenderingContext2D, creature: Creature, selected: boolean, marked: boolean) {
    const data = this.game.world.data;
    this.plate(context, 2, 18, 86, 58, creature, selected, marked);
    const picture = icon(this.game, creature);
    if (picture) context.drawImage(picture, 6, 22 - (Math.floor(this.game.frame / 16) % 2 && selected ? 1 : 0));
    drawText(context, displayName(data, creature), 26, 24, TEXT_WHITE);
    drawMini(context, `Lv${creature.livello}`, 28, 36, "#183850");
    if (creature.stato) drawStatusBadge(context, creature.stato, 56, 35);
    const max = maxHp(data, creature);
    drawHpBar(context, 30, 50, creature.ps / max);
    drawMini(context, `${creature.ps}/${max}`, 44, 60, "#183850");
  }

  private drawSlot(context: CanvasRenderingContext2D, creature: Creature, index: number, selected: boolean, marked: boolean) {
    const data = this.game.world.data;
    const y = 6 + (index - 1) * 24;
    this.plate(context, 92, y, 144, 20, creature, selected, marked);
    const picture = icon(this.game, creature);
    if (picture) context.drawImage(picture, 95, y + 2 - (Math.floor(this.game.frame / 16) % 2 && selected ? 1 : 0), 16, 16);
    drawText(context, displayName(data, creature), 114, y + 5, TEXT_WHITE);
    drawMini(context, `Lv${creature.livello}`, 114 + Math.max(44, textWidth(displayName(data, creature)) + 4), y + 8, "#183850");
    const max = maxHp(data, creature);
    drawHpBar(context, 184, y + 4, creature.ps / max);
    drawMini(context, `${creature.ps}/${max}`, 196, y + 12, "#183850");
    if (creature.stato) drawStatusBadge(context, creature.stato, 94, y + 12);
  }
}

// ——————————————————————————————————————————— Riepilogo

export class SummaryScreen extends PromiseWidget<void> {
  private page = 0;
  constructor(private game: Game, private index: number) {
    super();
  }

  update(game: Game) {
    const count = game.state.squadra.length;
    if (game.input.pressed("left") || game.input.pressed("right")) {
      this.page = 1 - this.page;
      play("cursor");
    }
    if (game.input.pressed("up") && count > 1) {
      this.index = (this.index - 1 + count) % count;
      play("cursor");
    }
    if (game.input.pressed("down") && count > 1) {
      this.index = (this.index + 1) % count;
      play("cursor");
    }
    if (game.input.pressed("b") || game.input.pressed("a")) {
      play("select");
      this.finish();
    }
  }

  draw(context: CanvasRenderingContext2D) {
    const data = this.game.world.data;
    const creature = this.game.state.squadra[this.index]!;
    const species = data.specie[creature.specie]!;
    background(context, "#e8e0c8", "#f0e8d0");
    header(context, this.page === 0 ? "INFO CREATURA" : "MOSSE");
    drawText(context, `${this.page + 1}/2`, 214, 3, TEXT_WHITE);
    // Riquadro immagine.
    context.fillStyle = "#283848";
    context.fillRect(4, 20, 84, 84);
    context.fillStyle = "#a8d0e8";
    context.fillRect(5, 21, 82, 82);
    const art = this.game.world.creatureArt.get(creature.specie)!;
    context.drawImage(art.front, 46 - art.front.width / 2, 62 - art.front.height / 2);
    drawText(context, displayName(data, creature), 6, 108);
    drawMini(context, `Lv${creature.livello}`, 70, 111, "#404040");
    species.tipi.forEach((type, i) => {
      const color = data.tipi[type]?.colore ?? "#a0a0a0";
      context.fillStyle = color;
      context.fillRect(6 + i * 42, 124, 40, 12);
      drawText(context, type.toUpperCase().slice(0, 7), 9 + i * 42, 126, TEXT_WHITE);
    });
    drawMini(context, `ID ${creature.ot ?? "-"}`.toUpperCase().replace(/[^A-Z0-9 /:]/g, ""), 6, 142, "#606060");
    if (creature.stato) drawStatusBadge(context, creature.stato, 64, 142);

    drawWindow(context, 92, 18, 146, 140);
    if (this.page === 0) {
      const stats = computeStats(data, creature);
      STATS.forEach((stat, i) => {
        const y = 26 + i * 15;
        drawText(context, STAT_NAMES[stat], 100, y);
        drawTextRight(context, stat === "ps" ? `${creature.ps}/${stats.ps}` : String(stats[stat]), 230, y);
      });
      const next = creature.livello >= 100 ? 0 : expForLevel(species.crescita, creature.livello + 1) - creature.exp;
      drawText(context, "PUNTI EXP.", 100, 118);
      drawTextRight(context, String(creature.exp), 230, 118);
      drawText(context, "AL PROSSIMO", 100, 134);
      drawTextRight(context, String(next), 230, 134);
    } else {
      creature.mosse.forEach((slot, i) => {
        const move = data.mosse[slot.id];
        const y = 24 + i * 30;
        const color = data.tipi[move?.tipo ?? ""]?.colore ?? "#a0a0a0";
        context.fillStyle = color;
        context.fillRect(100, y + 1, 4, 22);
        drawText(context, (move?.nome ?? slot.id).toUpperCase(), 108, y);
        drawText(context, `PP ${slot.pp}/${move?.pp ?? 0}`, 108, y + 13);
        drawTextRight(context, (move?.tipo ?? "").toUpperCase(), 230, y + 13);
      });
      if (!creature.mosse.length) drawText(context, "Nessuna mossa.", 100, 26);
    }
  }
}

// ——————————————————————————————————————————— Zaino

export class BagScreen extends PromiseWidget<string | undefined> {
  private cursor = 0;
  private scroll = 0;
  constructor(private game: Game, private options: { mode: "menu" | "lotta"; cursor?: number }) {
    super();
    this.cursor = Math.min(options.cursor ?? 0, this.items().length);
    this.scroll = Math.max(0, this.cursor - 4);
  }

  get position() {
    return this.cursor;
  }

  private items() {
    const data = this.game.world.data;
    return Object.entries(this.game.state.zaino)
      .filter(([id, count]) => count > 0 && data.oggetti[id])
      .filter(([id]) => this.options.mode === "menu" || data.oggetti[id]!.tipo !== "chiave")
      .sort(([a], [b]) => Object.keys(data.oggetti).indexOf(a) - Object.keys(data.oggetti).indexOf(b));
  }

  update(game: Game) {
    const count = this.items().length + 1;
    const before = this.cursor;
    if (game.input.repeat("down")) this.cursor = Math.min(count - 1, this.cursor + 1);
    if (game.input.repeat("up")) this.cursor = Math.max(0, this.cursor - 1);
    if (before !== this.cursor) play("cursor");
    if (this.cursor < this.scroll) this.scroll = this.cursor;
    if (this.cursor >= this.scroll + 6) this.scroll = this.cursor - 5;
    if (game.input.pressed("a")) {
      play("select");
      this.finish(this.items()[this.cursor]?.[0]);
    } else if (game.input.pressed("b")) {
      play("select");
      this.finish(undefined);
    }
  }

  draw(context: CanvasRenderingContext2D) {
    const data = this.game.world.data;
    background(context, "#c87838", "#d08848");
    // Borsa disegnata.
    context.fillStyle = "#583018";
    context.fillRect(18, 30, 60, 56);
    context.fillStyle = "#a85828";
    context.fillRect(20, 32, 56, 52);
    context.fillStyle = "#d88848";
    context.fillRect(20, 32, 56, 18);
    context.fillStyle = "#f8d058";
    context.fillRect(44, 48, 8, 8);
    context.fillStyle = "#583018";
    context.fillRect(30, 20, 36, 4);
    context.fillRect(28, 22, 4, 10);
    context.fillRect(64, 22, 4, 10);
    drawWindow(context, 4, 92, 88, 26);
    drawText(context, "OGGETTI", 22, 100);

    const items = this.items();
    const selected = items[this.cursor];
    const iconId = selected ? data.oggetti[selected[0]]!.sprite : undefined;
    const icon = iconId ? this.game.world.pictures.get(iconId) : undefined;
    if (icon) {
      // L'icona dell'oggetto scelto appare davanti alla borsa.
      drawWindow(context, 26, 38, 44, 44);
      const w = Math.min(32, icon.width);
      const h = Math.min(32, icon.height);
      context.drawImage(icon, 0, 0, w, h, 48 - w / 2, 60 - h / 2, w, h);
    }

    drawWindow(context, 96, 2, 142, 112);
    const rows = [...items.map(([id, count]) => ({ label: data.oggetti[id]!.nome.toUpperCase(), count })), { label: "CHIUDI ZAINO", count: 0 }];
    rows.slice(this.scroll, this.scroll + 6).forEach((row, i) => {
      const index = this.scroll + i;
      const y = 10 + i * 16;
      drawText(context, row.label, 112, y);
      if (row.count) drawTextRight(context, `×${row.count}`, 230, y);
      if (index === this.cursor) drawCursor(context, 103, y);
    });
    if (this.scroll > 0) drawText(context, "▲", 162, 3);
    if (this.scroll + 6 < rows.length) drawText(context, "▼", 162, 104);

    context.fillStyle = "#283848";
    context.fillRect(0, 120, SCREEN_W, 40);
    const current = items[this.cursor];
    const description = current ? data.oggetti[current[0]]!.descrizione ?? "" : "Chiudi lo zaino.";
    wrap(description, 220).slice(0, 2).forEach((line, i) => drawText(context, line, 10, 126 + i * 16, TEXT_WHITE));
  }
}

// ——————————————————————————————————————————— Dex, scheda, opzioni

class DexScreen extends PromiseWidget<void> {
  private cursor = 0;
  private scroll = 0;
  constructor(private game: Game) {
    super();
  }

  update(game: Game) {
    const count = Object.keys(game.world.data.specie).length;
    const before = this.cursor;
    if (game.input.repeat("down")) this.cursor = Math.min(count - 1, this.cursor + 1);
    if (game.input.repeat("up")) this.cursor = Math.max(0, this.cursor - 1);
    if (before !== this.cursor) play("cursor");
    if (this.cursor < this.scroll) this.scroll = this.cursor;
    if (this.cursor >= this.scroll + 8) this.scroll = this.cursor - 7;
    if (game.input.pressed("b") || game.input.pressed("a")) {
      play("select");
      this.finish();
    }
  }

  draw(context: CanvasRenderingContext2D) {
    const data = this.game.world.data;
    const state = this.game.state;
    background(context, "#c83838", "#d04848");
    header(context, `DEX   VISTI ${state.visti.length}   PRESI ${state.catturati.length}`);
    const ids = Object.keys(data.specie);
    drawWindow(context, 120, 18, 118, 140);
    ids.slice(this.scroll, this.scroll + 8).forEach((id, i) => {
      const index = this.scroll + i;
      const y = 25 + i * 16;
      const seen = state.visti.includes(id);
      const caught = state.catturati.includes(id);
      const art = this.game.world.creatureArt.get(id)?.map;
      if (caught && art) context.drawImage(art, 222, y - 2, 12, 12);
      drawText(context, `${String(index + 1).padStart(3, "0")} ${seen ? data.specie[id]!.nome.toUpperCase() : "-----"}`, 134, y);
      if (index === this.cursor) drawCursor(context, 125, y);
    });
    const id = ids[this.cursor]!;
    const species = data.specie[id]!;
    context.fillStyle = "#f8f0e0";
    context.fillRect(6, 22, 108, 88);
    context.fillStyle = "#283848";
    context.strokeStyle = "#283848";
    context.strokeRect(6.5, 22.5, 107, 87);
    if (state.visti.includes(id)) {
      const front = this.game.world.creatureArt.get(id)!.front;
      context.drawImage(front, 60 - front.width / 2, 64 - front.height / 2);
      if (state.catturati.includes(id)) {
        drawWindow(context, 2, 112, 116, 46);
        // descrizione a pagine di due righe che si alternano da sole
        const lines = wrap(species.descrizione ?? "", 102);
        const pages = Math.max(1, Math.ceil(lines.length / 2));
        const page = Math.floor(this.game.frame / 180) % pages;
        lines.slice(page * 2, page * 2 + 2).forEach((line, i) => drawText(context, line, 9, 119 + i * 16));
      }
    } else {
      drawText(context, "?", 57, 60);
    }
  }
}

class TrainerCard extends PromiseWidget<void> {
  constructor(private game: Game) {
    super();
  }
  update(game: Game) {
    if (game.input.pressed("a") || game.input.pressed("b")) {
      play("select");
      this.finish();
    }
  }
  draw(context: CanvasRenderingContext2D) {
    const state = this.game.state;
    background(context, "#2860a8", "#3070b8");
    context.fillStyle = "#f8f0d8";
    context.fillRect(14, 14, 212, 132);
    context.fillStyle = "#d8c8a0";
    context.fillRect(14, 14, 212, 20);
    drawText(context, "SCHEDA ALLENATORE", 22, 18);
    drawText(context, `NOME: ${state.nome}`, 24, 44);
    drawText(context, `SOLDI: ${state.soldi} $`, 24, 62);
    drawText(context, `DEX: ${state.catturati.length}`, 24, 80);
    const minutes = Math.floor(state.tempo / 60000);
    drawText(context, `TEMPO: ${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`, 24, 98);
    drawText(context, `SQUADRA: ${state.squadra.length}  BOX: ${state.box.length}`, 24, 116);
    const picture = this.game.world.pictures.get(this.game.world.data.giocatore.sprite);
    const info = this.game.world.data.sprite[this.game.world.data.giocatore.sprite];
    if (picture && info) {
      const w = info.larghezza ?? picture.width / 3;
      const h = info.altezza ?? picture.height / 4;
      context.drawImage(picture, 0, 0, w, h, 170, 50, w * 3, h * 3);
    }
  }
}

class OptionsScreen extends PromiseWidget<void> {
  private cursor = 0;
  constructor(private game: Game) {
    super();
  }
  update(game: Game) {
    const before = this.cursor;
    if (game.input.repeat("down")) this.cursor = Math.min(2, this.cursor + 1);
    if (game.input.repeat("up")) this.cursor = Math.max(0, this.cursor - 1);
    if (before !== this.cursor) play("cursor");
    const options = game.options;
    if (game.input.pressed("left") || game.input.pressed("right")) {
      const delta = game.input.pressed("right") ? 1 : -1;
      if (this.cursor === 0) options.textSpeed = Math.max(0.5, Math.min(2, options.textSpeed + delta * 0.5));
      if (this.cursor === 1) {
        options.music = !options.music;
        game.music(options.music ? game.mapMusic : undefined);
      }
      play("cursor");
      game.saveOptions();
    }
    if (game.input.pressed("b") || (game.input.pressed("a") && this.cursor === 2)) {
      play("select");
      game.saveOptions();
      this.finish();
    }
  }
  draw(context: CanvasRenderingContext2D) {
    background(context, "#405060", "#485868");
    drawWindow(context, 10, 10, 220, 90);
    drawText(context, "OPZIONI", 20, 18, TEXT_DARK);
    const speed = this.game.options.textSpeed;
    const rows = [
      ["VELOCITÀ TESTO", speed <= 0.5 ? "LENTA" : speed >= 2 ? "VELOCE" : "MEDIA"],
      ["MUSICA", this.game.options.music ? "SÌ" : "NO"],
      ["FINE", ""],
    ];
    rows.forEach(([label, value], i) => {
      const y = 38 + i * 18;
      drawText(context, label!, 30, y);
      if (value) drawText(context, value, 150, y, { color: "#e03820", shadow: "#f8c8b0" });
      if (i === this.cursor) drawCursor(context, 20, y);
    });
  }
}
