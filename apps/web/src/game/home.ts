import { TILE, parseDirection } from "../shared/tiled.ts";
import type { SaveState } from "./game.ts";
import { drawTile, type GameMap, type World } from "./world.ts";

export type HomeChoice = { kind: "nuova"; mappa: string } | { kind: "continua" };

const LAST_MAP_KEY = "poketrole/home/mappa";

const home = () => document.getElementById("home") as HTMLElement;

/** Mostra un messaggio nella home mentre il mondo si carica o se il caricamento fallisce. */
export function homeStatus(message: string, error = false) {
  const status = document.getElementById("home-stato");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("errore", error);
  status.hidden = !message;
}

/** Disegna l'intera mappa (livelli sotto e sopra, senza personaggi) su un canvas a scala 1. */
function renderPreview(map: GameMap): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = map.width * TILE;
  canvas.height = map.height * TILE;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  context.fillStyle = map.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const layers of [map.below, map.above]) {
    for (const layer of layers) {
      if (!layer.data) continue;
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          drawTile(context, map.tilesets, layer.data[y * map.width + x]!, x * TILE, y * TILE, 0);
        }
      }
    }
  }
  return canvas;
}

function describe(map: GameMap) {
  const people = map.events.filter((event) => event.type === "npc" || event.type === "allenatore").length;
  const parts = [`${map.width}×${map.height}`];
  if (people) parts.push(people === 1 ? "1 personaggio" : `${people} personaggi`);
  if (map.encounters.erba.length) parts.push("creature selvatiche");
  return parts.join(" · ");
}

function playTime(ms: number) {
  const minutes = Math.floor(ms / 60000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Riempie la home con le mappe del mondo e attende la scelta del giocatore:
 * una nuova partita sulla mappa selezionata oppure il salvataggio esistente.
 */
export function showHome(world: World, save: SaveState | undefined): Promise<HomeChoice> {
  const root = home();
  const form = root.querySelector<HTMLFormElement>("#home-form")!;
  const list = root.querySelector<HTMLElement>("#home-mappe")!;
  const resume = root.querySelector<HTMLButtonElement>("#home-continua")!;
  const resumeInfo = root.querySelector<HTMLElement>("#home-salvataggio")!;
  root.querySelector("#home-mondo")!.textContent = world.data.nome;

  const maps = world.data.mappe.map((path) => [...world.maps.values()].find((map) => map.path === path)).filter((map): map is GameMap => Boolean(map));
  for (const map of world.maps.values()) if (!maps.includes(map)) maps.push(map);

  let remembered: string | null = null;
  try {
    remembered = localStorage.getItem(LAST_MAP_KEY);
  } catch { /* nessuna preferenza */ }
  const selected = world.maps.has(remembered ?? "") ? remembered! : world.data.inizio.mappa;

  list.replaceChildren(...maps.map((map) => {
    const label = document.createElement("label");
    label.className = "mappa";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "mappa";
    input.value = map.id;
    input.checked = map.id === selected;
    const preview = renderPreview(map);
    preview.className = "anteprima";
    preview.setAttribute("aria-hidden", "true");
    const title = document.createElement("strong");
    title.textContent = map.name;
    const details = document.createElement("small");
    details.textContent = describe(map);
    if (map.id === world.data.inizio.mappa) {
      const badge = document.createElement("em");
      badge.textContent = "Inizio dell'avventura";
      label.append(input, preview, title, badge, details);
    } else {
      label.append(input, preview, title, details);
    }
    label.addEventListener("dblclick", () => form.requestSubmit());
    return label;
  }));
  if (!list.querySelector("input:checked")) list.querySelector<HTMLInputElement>("input")?.click();

  if (save) {
    resume.hidden = false;
    resumeInfo.hidden = false;
    resumeInfo.textContent = `${save.nome} · ${world.maps.get(save.posizione.mappa)?.name ?? save.posizione.mappa} · ${playTime(save.tempo)} · ${save.catturati.length} catturati`;
  }

  homeStatus("");
  form.hidden = false;
  root.hidden = false;
  list.querySelector<HTMLInputElement>("input:checked")?.focus();

  return new Promise((resolve) => {
    const finish = (choice: HomeChoice) => {
      form.removeEventListener("submit", onSubmit);
      resume.removeEventListener("click", onResume);
      root.hidden = true;
      resolve(choice);
    };
    const onSubmit = (event: SubmitEvent) => {
      event.preventDefault();
      const mappa = new FormData(form).get("mappa");
      if (typeof mappa !== "string" || !world.maps.has(mappa)) return;
      try {
        localStorage.setItem(LAST_MAP_KEY, mappa);
      } catch { /* ignorato */ }
      finish({ kind: "nuova", mappa });
    };
    const onResume = () => finish({ kind: "continua" });
    form.addEventListener("submit", onSubmit);
    resume.addEventListener("click", onResume);
  });
}

/** Posizione iniziale per una nuova partita sulla mappa scelta: il punto di arrivo o la cella libera più vicina al centro. */
export function startOnMap(state: SaveState, world: World, mapId: string): SaveState {
  if (mapId === state.posizione.mappa) return state;
  const map = world.maps.get(mapId);
  if (!map) return state;
  const spawn = map.events.find((event) => event.type === "spawn");
  let x = spawn?.x;
  let y = spawn?.y;
  if (x === undefined || y === undefined) {
    const cx = Math.floor(map.width / 2);
    const cy = Math.floor(map.height / 2);
    let best = { x: cx, y: cy, d: Infinity };
    for (let row = 0; row < map.height; row++) {
      for (let column = 0; column < map.width; column++) {
        if (map.collision[row * map.width + column]) continue;
        const d = (column - cx) ** 2 + (row - cy) ** 2;
        if (d < best.d) best = { x: column, y: row, d };
      }
    }
    ({ x, y } = best);
  }
  const direzione = parseDirection(spawn?.props.direzione, "giu");
  return { ...state, posizione: { mappa: map.id, x, y, direzione }, cura: { mappa: map.id, x, y } };
}
