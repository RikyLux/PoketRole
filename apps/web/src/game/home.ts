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
function renderPreview(canvas: HTMLCanvasElement, map: GameMap) {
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
  const search = root.querySelector<HTMLInputElement>("#home-cerca")!;
  const empty = root.querySelector<HTMLElement>("#home-nessun-risultato")!;
  const count = root.querySelector<HTMLElement>("#home-numero-mappe")!;
  const start = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  root.querySelector("#home-mondo")!.textContent = world.data.nome;
  root.querySelector<HTMLElement>("#home-progetto")!.hidden = false;

  const byPath = new Map([...world.maps.values()].map((map) => [map.path, map]));
  const maps = [...new Set([...world.data.mappe.flatMap((path) => byPath.get(path) ?? []), ...world.maps.values()])];

  let remembered: string | null = null;
  try {
    remembered = localStorage.getItem(LAST_MAP_KEY);
  } catch { /* nessuna preferenza */ }
  const selected = world.maps.has(remembered ?? "") ? remembered! : world.data.inizio.mappa;

  const previews = new Map<HTMLCanvasElement, GameMap>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      const canvas = target as HTMLCanvasElement;
      renderPreview(canvas, previews.get(canvas)!);
      observer.unobserve(canvas);
    }
  }, { rootMargin: "160px" });
  const cards = maps.map((map) => {
    const label = document.createElement("label");
    label.className = "mappa";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "mappa";
    input.value = map.id;
    input.checked = map.id === selected;
    const preview = document.createElement("canvas");
    preview.width = map.width * TILE;
    preview.height = map.height * TILE;
    preview.className = "anteprima";
    preview.setAttribute("aria-hidden", "true");
    previews.set(preview, map);
    observer.observe(preview);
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
    return { label, input, name: map.name, query: `${map.name} ${map.id}`.toLocaleLowerCase("it") };
  });
  list.replaceChildren(...cards.map(({ label }) => label));
  if (!cards.some(({ input }) => input.checked) && cards[0]) cards[0].input.checked = true;

  const updateSelection = () => {
    const choice = cards.find(({ input, label }) => input.checked && !label.hidden);
    start.disabled = !choice;
    if (choice) start.title = `Inizia da ${choice.name}`;
    else start.removeAttribute("title");
  };
  const filterMaps = () => {
    const query = search.value.trim().toLocaleLowerCase("it");
    const visible = cards.filter(({ label, query: text }) => {
      label.hidden = !text.includes(query);
      return !label.hidden;
    });
    count.textContent = visible.length === 1 ? "1 mappa" : `${visible.length} mappe`;
    count.hidden = false;
    empty.hidden = visible.length > 0;
    updateSelection();
  };
  search.addEventListener("input", filterMaps);
  list.addEventListener("change", updateSelection);
  filterMaps();

  if (save) {
    resume.hidden = false;
    resumeInfo.hidden = false;
    resumeInfo.textContent = `${save.nome} · ${world.maps.get(save.posizione.mappa)?.name ?? save.posizione.mappa} · ${playTime(save.tempo)} · ${save.catturati.length} catturati`;
  }

  homeStatus("");
  form.hidden = false;
  root.hidden = false;

  return new Promise((resolve) => {
    const finish = (choice: HomeChoice) => {
      form.removeEventListener("submit", onSubmit);
      resume.removeEventListener("click", onResume);
      search.removeEventListener("input", filterMaps);
      list.removeEventListener("change", updateSelection);
      observer.disconnect();
      root.hidden = true;
      resolve(choice);
    };
    const onSubmit = (event: SubmitEvent) => {
      event.preventDefault();
      const mappa = new FormData(form).get("mappa");
      if (start.disabled || typeof mappa !== "string" || !world.maps.has(mappa)) return;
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
