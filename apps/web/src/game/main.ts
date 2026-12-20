import { loadChiediAI } from "../shared/chiedi-ai.ts";
import { createCreature } from "../shared/rules.ts";
import { parseDirection } from "../shared/tiled.ts";
import { battle } from "./battle.ts";
import { drawText, TEXT_WHITE } from "./font.ts";
import { Game, readSave } from "./game.ts";
import { chooseGame, startOnMap, type HomeChoice } from "./home.ts";
import { startMenu } from "./menus.ts";
import { Overworld } from "./overworld.ts";
import { linkCurrentWorld, showPortal } from "./portal.ts";
import { runEvent, whiteOut } from "./script.ts";
import { SCREEN_H, SCREEN_W } from "./ui.ts";
import { loadWorld } from "./world.ts";

const canvas = document.getElementById("schermo") as HTMLCanvasElement;

// Tasto destro → «Chiedi all'AI» (solo se lo strumento locale Chiedi-AI è avviato).
void loadChiediAI("PoketRole · Gioco");

function resize() {
  const help = document.getElementById("aiuto");
  const reserved = help ? help.offsetHeight + 24 : 24;
  const scale = Math.max(1, Math.floor(Math.min((window.innerWidth - 24) / SCREEN_W, (window.innerHeight - reserved) / SCREEN_H)));
  canvas.style.width = `${SCREEN_W * scale}px`;
  canvas.style.height = `${SCREEN_H * scale}px`;
}
window.addEventListener("resize", resize);

/** Nasconde la home e mostra lo schermo di gioco. */
function showConsole() {
  document.getElementById("portale-nav")!.hidden = true;
  document.getElementById("mondi")!.hidden = true;
  (document.getElementById("home") as HTMLElement).hidden = true;
  (document.getElementById("console") as HTMLElement).hidden = false;
  resize();
}

const params = new URLSearchParams(location.search);
const testRun = Boolean(params.get("prova"));
let loadedWorld: ReturnType<typeof loadWorld> | undefined;

async function play(chooseMap = false) {
  loadedWorld ??= loadWorld().catch((error) => {
    loadedWorld = undefined;
    throw error;
  });
  const world = await loadedWorld;
  if (!world.maps.size) throw new Error("Il mondo non contiene mappe giocabili.");

  const save = readSave(world);
  const choice: HomeChoice | undefined = chooseMap
    ? await chooseGame(world, save)
    : save ? { kind: "continua" } : { kind: "nuova", mappa: world.data.inizio.mappa };
  if (!choice) return;

  const game = new Game(canvas, world);
  (window as unknown as { __poketrole: Game }).__poketrole = game;
  const overworld = new Overworld(game);
  overworld.hooks = {
    runEvent: (event, actor, trigger) => runEvent(game, overworld, event, actor, trigger ?? "interact"),
    wildEncounter: async (specie, level, terrain) => {
      const aquatic = terrain === "acqua" || terrain === "pesca";
      const outcome = await battle(game, {
        kind: "selvatico", enemies: [createCreature(world.data, specie, level)],
        background: aquatic ? "acqua" : overworld.map.battleBackground, weather: overworld.map.battleWeather,
      });
      if (outcome === "perso") await whiteOut(game, overworld);
    },
    startMenu: () => startMenu(game),
  };
  if (testRun) {
    // Avvio rapido dall'editor: posizione scelta, salvataggio di prova separato.
    game.state = save ?? game.newState();
    const map = params.get("mappa") ?? game.state.posizione.mappa;
    if (!world.maps.has(map)) throw new Error(`Mappa ${map} non trovata.`);
    if (params.get("squadra") !== "0" && !game.state.squadra.length) {
      const first = Object.keys(world.data.specie)[0];
      if (first) game.receiveCreature(createCreature(world.data, first, Number(params.get("livello") ?? 8)));
      game.addItem(Object.keys(world.data.oggetti).find((id) => world.data.oggetti[id]!.tipo === "sfera") ?? "", 5);
      game.addItem(Object.keys(world.data.oggetti).find((id) => world.data.oggetti[id]!.tipo === "cura") ?? "", 3);
    }
    game.scene = overworld;
    overworld.enter(map, Number(params.get("x") ?? game.state.posizione.x), Number(params.get("y") ?? game.state.posizione.y), parseDirection(params.get("direzione"), "giu"));
    game.start();
    canvas.focus();
    return;
  }

  const continuing = choice.kind === "continua" && Boolean(save);
  game.state = continuing ? save! : startOnMap(game.newState(), world, choice.kind === "nuova" ? choice.mappa : world.data.inizio.mappa);
  game.fadeLevel = 1;
  game.scene = overworld;
  showConsole();
  game.start();
  canvas.focus();
  const position = game.state.posizione;
  overworld.enter(position.mappa, position.x, position.y, position.direzione, { popup: true });
  if (!continuing) {
    const intro = (world.data as unknown as { intro?: string[] }).intro ?? [];
    game.widgetsAboveFade = true;
    for (const line of intro) await game.say(line.replace(/\{GIOCATORE\}/g, game.state.nome));
    game.widgetsAboveFade = false;
  }
  await game.fade(0, 20);
}

if (testRun) {
  linkCurrentWorld();
  showConsole();
  void play().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#200";
    context.fillRect(0, 0, SCREEN_W, SCREEN_H);
    drawText(context, "Errore nel caricamento:", 6, 6, TEXT_WHITE);
    message.match(/.{1,36}/g)?.forEach((line, i) => drawText(context, line, 6, 24 + i * 14, TEXT_WHITE));
  });
} else {
  void showPortal(params.get("mondo"), play);
}
