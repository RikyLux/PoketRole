import { createCreature, displayName } from "../shared/rules.ts";
import { DELTA, OPPOSITE, parseDirection, type Direction } from "../shared/tiled.ts";
import { play, cry } from "./audio.ts";
import { battle, type BattleOutcome } from "./battle.ts";
import { drawText } from "./font.ts";
import { StaticWidget, type Game } from "./game.ts";
import { ListMenu, drawWindow } from "./ui.ts";
import type { Actor, Overworld } from "./overworld.ts";
import { loadPicture, type MapEvent } from "./world.ts";

export { parseScript, ScriptError, type ScriptNode } from "../shared/script-syntax.ts";
import { parseScript, ScriptError, type ScriptNode } from "../shared/script-syntax.ts";

type Context = {
  game: Game;
  overworld: Overworld;
  event?: MapEvent;
  actor?: Actor;
  answer: boolean;
  outcome?: BattleOutcome;
  stopped: boolean;
};

function itemName(game: Game, id: string) {
  return (game.world.data.oggetti[id]?.nome ?? id).toUpperCase();
}

function speciesName(game: Game, id: string) {
  return (game.world.data.specie[id]?.nome ?? id).toUpperCase();
}

export function format(game: Game, text: string) {
  const lead = game.state.squadra[0];
  return text
    .replace(/\{GIOCATORE\}/g, game.state.nome)
    .replace(/\{SOLDI\}/g, String(game.state.soldi))
    .replace(/\{CREATURA\}/g, lead ? displayName(game.world.data, lead) : "")
    .replace(/\\n/g, "\n");
}

function check(context: Context, expression: string): boolean {
  const { game } = context;
  return expression.split(/\s*&&\s*|\s+e\s+/).every((part) => {
    const negate = part.startsWith("!");
    const term = (negate ? part.slice(1) : part).trim();
    let value: boolean;
    const comparison = /^(soldi|esito|squadra)\s*(>=|<=|=|>|<)\s*(\S+)$/.exec(term);
    if (term === "risposta" || term === "si") value = context.answer;
    else if (term === "ha_creature") value = game.state.squadra.length > 0;
    else if (term.startsWith("oggetto:")) value = (game.state.zaino[term.slice(8)] ?? 0) > 0;
    else if (term.startsWith("creatura:")) value = game.state.squadra.some((creature) => creature.specie === term.slice(9));
    else if (comparison) {
      const [, left, operator, right] = comparison;
      if (left === "esito") value = context.outcome === right;
      else {
        const amount = left === "soldi" ? game.state.soldi : game.state.squadra.length;
        const target = Number(right);
        value = operator === ">=" ? amount >= target : operator === "<=" ? amount <= target : operator === ">" ? amount > target : operator === "<" ? amount < target : amount === target;
      }
    } else value = game.flag(term);
    return negate ? !value : value;
  });
}

async function walk(context: Context, actor: Actor, direction: Direction, steps: number) {
  for (let i = 0; i < steps; i++) {
    actor.facing = direction;
    actor.begin(direction, 1);
    await context.game.animate(() => !actor.moving);
  }
}

async function execute(context: Context, nodes: ScriptNode[]): Promise<void> {
  const { game, overworld } = context;
  for (const node of nodes) {
    if (context.stopped) return;
    const [first = "", second = ""] = node.args;
    switch (node.command) {
      case "dici": case "testo": case "msg":
        await game.say(format(game, node.text));
        break;
      case "cartello":
        await game.say(format(game, node.text), { style: "cartello" });
        break;
      case "chiedi":
        context.answer = await game.ask(format(game, node.text));
        break;
      case "se":
        await execute(context, check(context, node.text) ? node.then! : node.otherwise ?? []);
        break;
      case "flag":
        game.setFlag(first);
        break;
      case "togli_flag":
        game.setFlag(first, false);
        break;
      case "dai_oggetto": {
        const count = Number(second || 1);
        game.addItem(first, count);
        play("item");
        await game.say(`${game.state.nome} ha ottenuto ${count > 1 ? `${count} × ` : ""}${itemName(game, first)}!`);
        await game.say(`${game.state.nome} mette ${itemName(game, first)} nella tasca dello ZAINO.`);
        break;
      }
      case "prendi_oggetto":
        game.addItem(first, -Number(second || 1));
        break;
      case "dai_creatura": {
        const creature = createCreature(game.world.data, first, Number(second || 5), Math.random, game.state.nome);
        const where = game.receiveCreature(creature);
        play("caught");
        await game.say(`${game.state.nome} ha ricevuto ${speciesName(game, first)}!`);
        if (where === "box") await game.say(`${speciesName(game, first)} è stato inviato al BOX.`);
        break;
      }
      case "scegli_creatura": {
        const level = Number(first || 5);
        const options = node.args.slice(1).filter((id) => game.world.data.specie[id]);
        if (!options.length) break;
        for (;;) {
          const art = game.world.creatureArt;
          const menu = new ListMenu(options.map((id) => speciesName(game, id)), { x: 150, y: 8, w: 86 }, {
            cancel: false,
            extra: (canvas, index) => {
              const picture = art.get(options[index]!)?.front;
              if (!picture) return;
              canvas.fillStyle = "#f8f8f8";
              canvas.fillRect(70, 20, 64, 64);
              canvas.strokeStyle = "#384850";
              canvas.strokeRect(70.5, 20.5, 63, 63);
              canvas.drawImage(picture, 70 + (64 - picture.width) / 2, 20 + (64 - picture.height) / 2);
            },
          });
          const index = await game.show(menu);
          const id = options[index]!;
          cry(id);
          if (await game.ask(`Vuoi ${speciesName(game, id)}, la creatura di tipo ${game.world.data.specie[id]!.tipi.join("/").toUpperCase()}?`)) {
            const creature = createCreature(game.world.data, id, level, Math.random, game.state.nome);
            game.receiveCreature(creature);
            play("caught");
            await game.say(`${game.state.nome} ha ricevuto ${speciesName(game, id)}!`);
            game.setFlag(`scelto:${id}`);
            break;
          }
        }
        break;
      }
      case "lotta": {
        const level = Number(second || 5);
        if (!game.state.squadra.some((creature) => creature.ps > 0)) {
          await game.say("Non hai creature in grado di lottare!");
          context.outcome = "fuga";
          break;
        }
        const enemy = createCreature(game.world.data, first, level);
        context.outcome = await battle(game, {
          kind: "selvatico", enemies: [enemy], background: overworld.map.battleBackground, weather: overworld.map.battleWeather,
        });
        if (context.outcome === "perso") {
          await whiteOut(game, overworld);
          context.stopped = true;
        }
        break;
      }
      case "allenatore":
        if (context.event) context.outcome = await trainerBattle(context, context.event);
        break;
      case "cura":
        await game.fade(1, 12, "#f8f8f8");
        game.healParty();
        play("heal");
        await game.wait(70);
        await game.fade(0, 12, "#f8f8f8");
        break;
      case "punto_cura":
        game.state.cura = { mappa: overworld.map.id, x: overworld.player.x, y: overworld.player.y };
        break;
      case "soldi":
        game.state.soldi = Math.max(0, game.state.soldi + Number(first || 0));
        break;
      case "nascondi": {
        const target = first ? overworld.map.events.find((event) => event.name === first) : context.event;
        if (target) game.setFlag(`nascosto:${target.uid}`);
        overworld.refreshVisibility();
        break;
      }
      case "mostra": {
        const target = overworld.map.events.find((event) => event.name === first);
        if (target) game.setFlag(`nascosto:${target.uid}`, false);
        overworld.refreshVisibility();
        break;
      }
      case "guarda":
        if (context.actor) context.actor.facing = OPPOSITE[overworld.player.facing];
        break;
      case "gira":
        if (context.actor) context.actor.facing = parseDirection(first);
        break;
      case "gira_giocatore":
        overworld.player.facing = parseDirection(first);
        break;
      case "muovi":
        if (context.actor) await walk(context, context.actor, parseDirection(first), Number(second || 1));
        break;
      case "muovi_giocatore":
        await walk(context, overworld.player, parseDirection(first), Number(second || 1));
        overworld.syncState();
        break;
      case "teletrasporta": {
        const map = game.world.maps.get(first);
        const spawn = map?.events.find((event) => event.name === second);
        if (map) await overworld.teleport(map.id, spawn?.x ?? 0, spawn?.y ?? 0, spawn?.facing ?? overworld.player.facing);
        break;
      }
      case "suono":
        play(first as Parameters<typeof play>[0]);
        break;
      case "musica":
        game.music(first || undefined);
        break;
      case "attendi":
        await game.wait(Number(first || 30));
        break;
      case "immagine":
        game.overlay.picture = first ? await loadPicture(first) : undefined;
        break;
      case "ritratto":
        game.overlay.portrait = first ? await loadPicture(first) : undefined;
        break;
      case "togli_immagine":
        game.overlay = {};
        break;
      case "negozio":
        await shop(game, node.args.filter((id) => game.world.data.oggetti[id]));
        break;
      case "esci":
        context.stopped = true;
        return;
      default:
        throw new ScriptError(`Riga ${node.line}: comando sconosciuto "${node.command}".`);
    }
  }
}

/** Bancone di un negozio: si compra un oggetto alla volta finché non si esce. */
async function shop(game: Game, items: string[]) {
  if (!items.length) return;
  const data = game.world.data;
  game.overlay = {};
  const money = new StaticWidget((canvas) => {
    drawWindow(canvas, 2, 2, 84, 26);
    drawText(canvas, `${game.state.soldi} $`, 10, 9);
  });
  game.widgets.push(money);
  try {
    let cursor = 0;
    for (;;) {
      const labels = items.map((id) => `${data.oggetti[id]!.nome.toUpperCase().slice(0, 16).padEnd(16)} ${data.oggetti[id]!.prezzo ?? 0}`);
      const menu = new ListMenu([...labels, "ESCI"], { x: 66, y: 2, w: 172 }, {
        start: cursor,
        extra: (canvas, index) => {
          const id = items[index];
          const icon = id && data.oggetti[id]!.sprite ? game.world.pictures.get(data.oggetti[id]!.sprite!) : undefined;
          if (icon) {
            drawWindow(canvas, 2, 30, 36, 36);
            canvas.drawImage(icon, 0, 0, Math.min(24, icon.width), Math.min(24, icon.height), 8, 36, Math.min(24, icon.width), Math.min(24, icon.height));
          }
        },
      });
      const index = await game.show(menu);
      if (index < 0 || index >= items.length) break;
      cursor = index;
      const id = items[index]!;
      const price = data.oggetti[id]!.prezzo ?? 0;
      if (game.state.soldi < price) {
        await game.say("Non hai abbastanza soldi.");
        continue;
      }
      if (await game.ask(`${itemName(game, id)} costa ${price} $. Lo compri?`)) {
        game.state.soldi -= price;
        game.addItem(id);
        play("item");
        await game.say(`Ecco a te! ${itemName(game, id)} è nello ZAINO.`);
      }
    }
  } finally {
    money.done = true;
  }
  await game.say("Grazie e a presto!");
}

export async function runScript(game: Game, overworld: Overworld, source: string, event?: MapEvent, actor?: Actor) {
  const context: Context = { game, overworld, event, actor, answer: false, stopped: false };
  await execute(context, parseScript(source));
  return context;
}

/** Testo semplice: righe separate da a capo o da "|" diventano messaggi consecutivi. */
function textScript(text: string) {
  return text.split(/\n|\|/).map((line) => line.trim()).filter(Boolean).map((line) => `dici ${line}`).join("\n");
}

function parseTeam(game: Game, text: string) {
  return text.split(/[,;]/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const [specie = "", level = "5"] = part.split(/[:\s]+/);
    return createCreature(game.world.data, specie, Number(level) || 5);
  }).filter((creature) => game.world.data.specie[creature.specie]);
}

async function trainerBattle(context: Context, event: MapEvent): Promise<BattleOutcome> {
  const { game, overworld } = context;
  const enemies = parseTeam(game, String(event.props.squadra ?? ""));
  if (!enemies.length) {
    await game.say("(Questo allenatore non ha una squadra: imposta la proprietà \"squadra\".)");
    return "fuga";
  }
  if (!game.state.squadra.some((creature) => creature.ps > 0)) {
    await game.say("Non hai creature in grado di lottare!");
    return "fuga";
  }
  const name = String(event.props.nome ?? event.name).toUpperCase();
  const outcome = await battle(game, {
    kind: "allenatore",
    enemies,
    background: overworld.map.battleBackground,
    weather: overworld.map.battleWeather,
    trainer: {
      name,
      sprite: event.sprite,
      reward: Number(event.props.ricompensa ?? enemies.reduce((max, creature) => Math.max(max, creature.livello), 1) * 20),
      defeatText: format(game, String(event.props.sconfitta ?? "Non ci credo… Hai vinto tu!")),
    },
  });
  if (outcome === "vinto") game.setFlag(`sconfitto:${event.uid}`);
  if (outcome === "perso") {
    await whiteOut(game, overworld);
    context.stopped = true;
  }
  return outcome;
}

export async function whiteOut(game: Game, overworld: Overworld) {
  game.fadeLevel = 1;
  game.widgetsAboveFade = true;
  try {
    await game.say(`${game.state.nome} non ha più creature in grado di lottare!`);
    const lost = Math.floor(game.state.soldi / 2);
    game.state.soldi -= lost;
    await game.say(`Nella confusione, ${game.state.nome} perde ${lost} $…`);
    await game.say("… … … …");
  } finally {
    game.widgetsAboveFade = false;
  }
  game.healParty();
  const { mappa, x, y } = game.state.cura;
  overworld.enter(mappa, x, y, "giu");
  await game.wait(10);
  await game.fade(0, 16);
  await game.say("Le tue creature sono state curate. Riposati un po’ prima di ripartire!");
}

/** Esegue l'evento secondo il suo tipo; le proprietà semplici evitano di scrivere script. */
export async function runEvent(game: Game, overworld: Overworld, event: MapEvent, actor: Actor | undefined, trigger: "interact" | "enter" | "vista") {
  try {
    await dispatchEvent(game, overworld, event, actor, trigger);
  } finally {
    // Immagini e ritratti restano solo per la durata dell'evento.
    game.overlay = {};
  }
}

async function dispatchEvent(game: Game, overworld: Overworld, event: MapEvent, actor: Actor | undefined, trigger: "interact" | "enter" | "vista") {
  const props = event.props;
  const script = event.script.trim();
  switch (event.type) {
    case "oggetto":
    case "nascosto": {
      if (script) {
        await runScript(game, overworld, script, event, actor);
        break;
      }
      const id = String(props.oggetto ?? props.item ?? "");
      if (!game.world.data.oggetti[id]) {
        await game.say(`(Oggetto "${id}" non presente in gioco.json.)`);
        break;
      }
      const count = Number(props.quantita ?? 1);
      game.addItem(id, count);
      game.setFlag(`nascosto:${event.uid}`);
      overworld.refreshVisibility();
      play("item");
      await game.say(`${game.state.nome} ha trovato ${count > 1 ? `${count} × ` : ""}${itemName(game, id)}!`);
      await game.say(`${game.state.nome} mette ${itemName(game, id)} nella tasca dello ZAINO.`);
      break;
    }
    case "creatura": {
      if (script) {
        await runScript(game, overworld, script, event, actor);
        break;
      }
      const specie = String(props.specie ?? event.sprite?.replace(/-mappa$/, "") ?? "");
      if (!game.world.data.specie[specie]) {
        await game.say(`(Specie "${specie}" non presente in gioco.json.)`);
        break;
      }
      cry(specie);
      await game.say(String(props.testo ?? `${speciesName(game, specie)}: Grrrah!`));
      const result = await runScript(game, overworld, `lotta ${specie} ${Number(props.livello ?? 5)}`, event, actor);
      if (result.outcome === "vinto" || result.outcome === "catturato") {
        game.setFlag(`nascosto:${event.uid}`);
        overworld.refreshVisibility();
      }
      break;
    }
    case "allenatore": {
      const context: Context = { game, overworld, event, actor, answer: false, stopped: false };
      if (game.flag(`sconfitto:${event.uid}`)) {
        await execute(context, parseScript(script || textScript(String(props.dopo ?? "Che lotta! Mi alleno ancora un po’."))));
        break;
      }
      if (trigger !== "vista" && actor) actor.facing = OPPOSITE[overworld.player.facing];
      await execute(context, parseScript(textScript(String(props.sfida ?? "Ehi! I nostri sguardi si sono incrociati: lottiamo!"))));
      await trainerBattle(context, event);
      break;
    }
    case "cartello":
      await runScript(game, overworld, script || textScript(String(props.testo ?? "")).replace(/^dici /gm, "cartello "), event, actor);
      break;
    case "warp":
      await overworld.warp(event);
      break;
    default: {
      const source = script || textScript(String(props.testo ?? "…"));
      await runScript(game, overworld, source, event, actor);
      if (props.solo_una_volta === true || props.solo_una_volta === "true") {
        game.setFlag(`nascosto:${event.uid}`);
        overworld.refreshVisibility();
      }
    }
  }
}

export function facingTile(overworld: Overworld) {
  const delta = DELTA[overworld.player.facing];
  return { x: overworld.player.x + delta.x, y: overworld.player.y + delta.y };
}
