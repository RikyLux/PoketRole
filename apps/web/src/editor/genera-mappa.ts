/**
 * Generatore di mappe dallo schizzo dello studio AI: ogni cella del disegno diventa terreno,
 * dettagli, chiome e collisioni, scegliendo i tile dal tileset in base alla proprietà `Elemento`.
 *
 * Convenzioni dei nomi (come in `limelume.tsj`):
 * - `prato-N`, `erba-alta-N`, `fiori-…`, `cespuglio…`, `roccia`, `collisione`;
 * - `fiume-<direzioni>` e `sentiero-<direzioni>[-N]`: tile di raccordo. Le direzioni (N, E, S, W, NE, SE, SW, NW)
 *   sono i lati in cui il terreno continua; una diagonale manca solo negli angoli interni;
 * - `albero-<tipo>-<colonna>-<riga>`, `casa-<nome>-<colonna>-<riga>`, `ponte-<colonna>-<riga>`: oggetti su più celle;
 * - `staccionata-start|middle|end`.
 * Modulo puro (niente DOM), così si prova con i test.
 */
import { getString, type TiledTileset } from "../shared/tiled.ts";
import { sketchKindOf, type SketchKind } from "../shared/schizzo.ts";

const TERRAINS: SketchKind[] = ["prato", "alberi", "erba-alta", "acqua", "sentiero", "roccia", "edificio", "legno"];
const WALKABLE: SketchKind[] = ["prato", "sentiero", "erba-alta"];

export type Marker = "evento" | "porta";
/** Lo schizzo letto cella per cella: terreno (o `vuoto`) ed eventuale segnaposto di evento o porta. */
export type SketchGrid = { width: number; height: number; terrain: SketchKind[]; marker: (Marker | undefined)[] };

/** Legge i pixel del disegno: ogni riquadro `cellWidth × cellHeight` diventa una cella della mappa. */
export function readSketch(data: Uint8ClampedArray, pixelWidth: number, pixelHeight: number, cellWidth = 16, cellHeight = cellWidth): SketchGrid {
  const width = Math.floor(pixelWidth / cellWidth);
  const height = Math.floor(pixelHeight / cellHeight);
  const area = cellWidth * cellHeight;
  const terrain: SketchKind[] = [];
  const marker: (Marker | undefined)[] = [];
  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      const counts = new Map<SketchKind, number>();
      for (let py = cy * cellHeight; py < (cy + 1) * cellHeight; py++) {
        for (let px = cx * cellWidth; px < (cx + 1) * cellWidth; px++) {
          const index = (py * pixelWidth + px) * 4;
          const kind = sketchKindOf(data[index]!, data[index + 1]!, data[index + 2]!, data[index + 3]!);
          if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
        }
      }
      const best = (kinds: SketchKind[], minimum: number) => {
        let found: SketchKind | undefined;
        for (const kind of kinds) if ((counts.get(kind) ?? 0) >= minimum && (!found || counts.get(kind)! > counts.get(found)!)) found = kind;
        return found;
      };
      terrain.push(best(TERRAINS, area / 8) ?? "vuoto");
      marker.push(best(["evento", "porta"], area / 16) as Marker | undefined);
    }
  }
  return { width, height, terrain, marker };
}

// ———————————————————————————————————————————— Catalogo dei tile

type Grid = (number | undefined)[][]; // [riga][colonna]
type AutoTile = { id: number; dirs: Set<string> };
export type Catalog = {
  grass: number[]; tallGrass: number[]; bushes: number[]; rock?: number;
  water: AutoTile[]; path: AutoTile[];
  trees: Grid[]; houses: { name: string; grid: Grid; w: number; h: number }[];
  bridge?: Grid; fence: { start?: number; middle?: number; end?: number };
};

const DIRECTION = "(?:NE|SE|SW|NW|N|E|S|W)";
const AUTOTILE = new RegExp(`^(fiume|acqua|sentiero|sabbia)-(${DIRECTION}(?:-${DIRECTION})*)(?:-\\d+)?$`, "i");

function put(grid: Grid, row: number, column: number, id: number) {
  (grid[row - 1] ??= [])[column - 1] = id;
}

function size(grid: Grid) {
  return { w: Math.max(0, ...grid.map((row) => row?.length ?? 0)), h: grid.length };
}

/** Raccoglie dal tileset i tile utili al generatore, riconoscendoli dalla proprietà `Elemento`. */
export function readCatalog(tileset: TiledTileset): Catalog {
  const catalog: Catalog = { grass: [], tallGrass: [], bushes: [], water: [], path: [], trees: [], houses: [], fence: {} };
  const trees = new Map<string, Grid>();
  const houses = new Map<string, Grid>();
  let bridge: Grid | undefined;
  for (const tile of tileset.tiles ?? []) {
    const element = getString(tile, "Elemento").toLowerCase();
    if (!element) continue;
    let match: RegExpMatchArray | null;
    if (/^prato-\d+$/.test(element)) catalog.grass.push(tile.id);
    else if (/^erba-alta-\d+$/.test(element)) catalog.tallGrass.push(tile.id);
    else if (/^cespuglio/.test(element)) catalog.bushes.push(tile.id);
    else if (element === "roccia") catalog.rock = tile.id;
    else if ((match = element.match(AUTOTILE))) {
      const list = match[1] === "fiume" || match[1] === "acqua" ? catalog.water : catalog.path;
      list.push({ id: tile.id, dirs: new Set(match[2]!.toUpperCase().split("-")) });
    } else if ((match = element.match(/^albero-(\d+)-(\d+)-(\d+)$/))) {
      if (!trees.has(match[1]!)) trees.set(match[1]!, []);
      put(trees.get(match[1]!)!, Number(match[3]), Number(match[2]), tile.id);
    } else if ((match = element.match(/^casa-([a-z]+)-(\d+)-(\d+)$/))) {
      if (!houses.has(match[1]!)) houses.set(match[1]!, []);
      put(houses.get(match[1]!)!, Number(match[3]), Number(match[2]), tile.id);
    } else if ((match = element.match(/^ponte-(\d+)-(\d+)$/))) {
      put(bridge ??= [], Number(match[2]), Number(match[1]), tile.id);
    } else if ((match = element.match(/^staccionata-(start|middle|end)$/))) {
      catalog.fence[match[1] as "start" | "middle" | "end"] = tile.id;
    }
  }
  catalog.trees = [...trees.values()].filter((grid) => size(grid).w > 0);
  catalog.houses = [...houses].map(([name, grid]) => ({ name, grid, ...size(grid) })).filter((house) => house.w > 0)
    .sort((a, b) => b.w * b.h - a.w * a.h);
  if (bridge) catalog.bridge = bridge;
  return catalog;
}

/** Quanto il tileset è adatto a generare mappe all'aperto (0 = per niente). */
export function catalogScore(catalog: Catalog) {
  if (!catalog.grass.length) return 0;
  return 1 + (catalog.water.length ? 2 : 0) + (catalog.path.length ? 2 : 0) + catalog.trees.length + catalog.houses.length + (catalog.tallGrass.length ? 1 : 0);
}

// ———————————————————————————————————————————— Raccordi

const OFFSET: Record<string, [number, number]> = {
  N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0], NE: [1, -1], SE: [1, 1], SW: [-1, 1], NW: [-1, -1],
};
const DIAGONALS: [string, string, string][] = [["NE", "N", "E"], ["SE", "S", "E"], ["SW", "S", "W"], ["NW", "N", "W"]];

/** Direzioni in cui il terreno continua, con la convenzione dei nomi: una diagonale manca solo in un angolo interno. */
export function neighbourDirs(same: (dx: number, dy: number) => boolean) {
  const dirs = new Set<string>();
  for (const direction of ["N", "E", "S", "W"]) if (same(...OFFSET[direction]!)) dirs.add(direction);
  for (const [diagonal, a, b] of DIAGONALS) if (!(dirs.has(a) && dirs.has(b)) || same(...OFFSET[diagonal]!)) dirs.add(diagonal);
  return dirs;
}

/** Il tile di raccordo più simile: prima contano i lati, poi gli angoli interni. */
export function pickAutotile(tiles: AutoTile[], dirs: Set<string>) {
  let best: AutoTile | undefined;
  let bestCost = Infinity;
  for (const tile of tiles) {
    let cost = 0;
    for (const direction of Object.keys(OFFSET)) {
      if (tile.dirs.has(direction) === dirs.has(direction)) continue;
      cost += direction.length === 1 ? 10 : tile.dirs.has(direction) ? 2 : 3;
    }
    if (cost < bestCost) {
      best = tile;
      bestCost = cost;
    }
  }
  return best?.id;
}

/** Numero pseudo-casuale stabile per cella: rigenerare lo stesso disegno dà la stessa mappa. */
function noise(x: number, y: number, salt: number) {
  let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 1442695041);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

function choose<T>(list: T[], x: number, y: number, salt: number): T | undefined {
  return list[Math.floor(noise(x, y, salt) * list.length)];
}

// ———————————————————————————————————————————— Generazione

export type GeneratedEvent = { type: "npc" | "spawn"; x: number; y: number };
/** Tile locali del tileset scelto (`null` = cella vuota) per i livelli della mappa. */
export type GeneratedMap = {
  width: number;
  height: number;
  below: (number | null)[];
  details: (number | null)[];
  above: (number | null)[];
  collision: boolean[];
  /** Celle da scrivere: tutte in una mappa nuova, solo quelle disegnate quando si modifica una mappa. */
  touched: boolean[];
  events: GeneratedEvent[];
  warnings: string[];
  counts: { alberi: number; case: number; ponti: number; eventi: number };
};

export type GenerateOptions = {
  /** Terreno già presente nella mappa da modificare (fiumi e sentieri si raccordano anche con quello). */
  existing?: (x: number, y: number) => SketchKind | undefined;
};

export function generateMap(grid: SketchGrid, catalog: Catalog, options: GenerateOptions = {}): GeneratedMap {
  const { width, height } = grid;
  const total = width * height;
  const editing = Boolean(options.existing);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const terrain = [...grid.terrain];
  const warnings = new Set<string>();

  // Un evento o una porta disegnati da soli prendono il terreno calpestabile intorno (in una mappa nuova).
  if (!editing) {
    grid.marker.forEach((marker, index) => {
      if (!marker || terrain[index] !== "vuoto") return;
      const x = index % width;
      const y = Math.floor(index / width);
      const around = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => inside(x + dx!, y + dy!) ? grid.terrain[(y + dy!) * width + x + dx!]! : "vuoto")
        .filter((kind) => WALKABLE.includes(kind));
      terrain[index] = around.sort((a, b) => around.filter((k) => k === b).length - around.filter((k) => k === a).length)[0] ?? "prato";
    });
    terrain.forEach((kind, index) => { if (kind === "vuoto") terrain[index] = "prato"; });
  }
  const touched = terrain.map((kind) => kind !== "vuoto");

  /** Terreno della cella, anche fuori dal disegno; `undefined` fuori dalla mappa. */
  const kindAt = (x: number, y: number): SketchKind | undefined => {
    if (!inside(x, y)) return undefined;
    const index = y * width + x;
    return touched[index] ? terrain[index] : options.existing?.(x, y);
  };
  // Ponti: una fila di legno che attraversa l'acqua (acqua da un lato, acqua o altro legno dall'altro)
  // è tutta ponte, rive comprese; sotto c'è acqua. Il legno lungo una riva resta staccionata.
  const isWood = (x: number, y: number) => kindAt(x, y) === "legno";
  const crosses = (x: number, y: number, dx: number, dy: number) => {
    const a = kindAt(x - dx, y - dy);
    const b = kindAt(x + dx, y + dy);
    return (a === "acqua" && (b === "acqua" || b === "legno")) || (b === "acqua" && (a === "acqua" || a === "legno"));
  };
  const bridge = new Array<boolean>(total).fill(false);
  const markRun = (x: number, y: number, dx: number, dy: number) => {
    let sx = x;
    let sy = y;
    while (isWood(sx - dx, sy - dy) && touched[(sy - dy) * width + sx - dx]) { sx -= dx; sy -= dy; }
    const run: number[] = [];
    for (let cx = sx, cy = sy; isWood(cx, cy) && touched[cy * width + cx]; cx += dx, cy += dy) run.push(cy * width + cx);
    // Fila orizzontale: attraversa un fiume verticale (acqua sopra e sotto); fila verticale: il contrario.
    if (run.some((index) => crosses(index % width, Math.floor(index / width), dy, dx))) for (const index of run) bridge[index] = true;
  };
  terrain.forEach((kind, index) => {
    if (kind !== "legno" || !touched[index]) return;
    markRun(index % width, Math.floor(index / width), 1, 0);
    markRun(index % width, Math.floor(index / width), 0, 1);
  });
  const isBridge = (x: number, y: number) => inside(x, y) && touched[y * width + x]! && bridge[y * width + x]!;
  const isWater = (x: number, y: number) => kindAt(x, y) === "acqua" || isBridge(x, y);
  // Fuori dalla mappa il terreno continua: un fiume che esce dal bordo non ha la riva.
  const sameAs = (test: (x: number, y: number) => boolean, x: number, y: number) =>
    (dx: number, dy: number) => !inside(x + dx, y + dy) || test(x + dx, y + dy);

  const below = new Array<number | null>(total).fill(null);
  const details = new Array<number | null>(total).fill(null);
  const above = new Array<number | null>(total).fill(null);
  const collision = new Array<boolean>(total).fill(false);
  const used = new Array<boolean>(total).fill(false);
  const counts = { alberi: 0, case: 0, ponti: 0, eventi: 0 };
  const grass = (x: number, y: number) => choose(catalog.grass, x, y, 1) ?? null;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (!touched[index]) continue;
      const kind = terrain[index]!;
      below[index] = grass(x, y);
      if (kind === "acqua" || bridge[index]) {
        if (catalog.water.length) below[index] = pickAutotile(catalog.water, neighbourDirs(sameAs(isWater, x, y))) ?? null;
        else {
          warnings.add("Il tileset non ha tile d'acqua (fiume-…): l'acqua è diventata prato bloccato.");
          collision[index] = !bridge[index];
        }
      } else if (kind === "sentiero") {
        if (catalog.path.length) below[index] = pickAutotile(catalog.path, neighbourDirs(sameAs((cx, cy) => kindAt(cx, cy) === "sentiero" || isBridge(cx, cy), x, y))) ?? null;
        else warnings.add("Il tileset non ha tile di sentiero: il sentiero è diventato prato.");
      }
      if (kind === "erba-alta") {
        details[index] = choose(catalog.tallGrass, x, y, 2) ?? null;
        if (!catalog.tallGrass.length) warnings.add("Il tileset non ha erba alta (erba-alta-N).");
      } else if (kind === "roccia") {
        details[index] = catalog.rock ?? choose(catalog.bushes, x, y, 3) ?? null;
        collision[index] = true;
      } else if (kind === "legno" && bridge[index]) {
        counts.ponti++;
        if (!catalog.bridge) {
          warnings.add("Il tileset non ha un ponte (ponte-colonna-riga): sull'acqua il legno è rimasto acqua.");
          continue;
        }
        const { w, h } = size(catalog.bridge);
        let start = x;
        while (isBridge(start - 1, y)) start--;
        let end = x;
        while (isBridge(end + 1, y)) end++;
        const length = end - start + 1;
        const position = x - start;
        const column = length === 1 || w < 3 ? Math.ceil(w / 2) : position === 0 ? 1 : position === length - 1 ? w : 2 + ((position - 1) % (w - 2));
        const row = h > 1 && isBridge(x, y - 1) ? 2 : 1;
        details[index] = catalog.bridge[row - 1]?.[column - 1] ?? null;
      } else if (kind === "legno") {
        const left = kindAt(x - 1, y) === "legno" && !isBridge(x - 1, y);
        const right = kindAt(x + 1, y) === "legno" && !isBridge(x + 1, y);
        const { start, middle, end } = catalog.fence;
        details[index] = (left && right ? middle : left ? end ?? middle : right ? start ?? middle : middle) ?? catalog.rock ?? null;
        collision[index] = true;
      }
    }
  }

  // Alberi: blocchi interi dove c'è spazio, cespugli nelle celle che avanzano.
  const isTrees = (x: number, y: number) => inside(x, y) && touched[y * width + x]! && terrain[y * width + x] === "alberi";
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isTrees(x, y) || used[y * width + x]) continue;
      const tree = choose(catalog.trees, x, y, 4);
      const { w, h } = tree ? size(tree) : { w: 0, h: 0 };
      let fits = Boolean(tree);
      for (let r = 0; fits && r < h; r++) for (let c = 0; fits && c < w; c++) fits = isTrees(x + c, y + r) && !used[(y + r) * width + x + c];
      if (!fits || !tree) continue;
      counts.alberi++;
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const index = (y + r) * width + x + c;
          used[index] = true;
          const id = tree[r]?.[c] ?? null;
          if (r === h - 1) details[index] = id;
          else above[index] = id;
          // Si passa dietro le chiome della prima fila; dentro un bosco si resta bloccati.
          collision[index] = r === h - 1 || kindAt(x + c, y - 1) === "alberi";
        }
      }
    }
  }
  terrain.forEach((kind, index) => {
    if (kind !== "alberi" || !touched[index] || used[index]) return;
    details[index] = choose(catalog.bushes, index % width, Math.floor(index / width), 5) ?? catalog.rock ?? null;
    collision[index] = true;
  });

  // Edifici: case intere allineate in basso nella zona disegnata, da sinistra a destra.
  const seen = new Array<boolean>(total).fill(false);
  for (let start = 0; start < total; start++) {
    if (seen[start] || !touched[start] || terrain[start] !== "edificio") continue;
    const zone = new Set<number>();
    const stack = [start];
    seen[start] = true;
    while (stack.length) {
      const index = stack.pop()!;
      zone.add(index);
      const x = index % width;
      const y = Math.floor(index / width);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const next = (y + dy) * width + x + dx;
        if (inside(x + dx, y + dy) && !seen[next] && touched[next] && terrain[next] === "edificio") {
          seen[next] = true;
          stack.push(next);
        }
      }
    }
    const xs = [...zone].map((index) => index % width);
    const ys = [...zone].map((index) => Math.floor(index / width));
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
    const free = (house: Catalog["houses"][number], left: number, top: number) => {
      for (let r = 0; r < house.h; r++) for (let c = 0; c < house.w; c++) if (!zone.has((top + r) * width + left + c) || used[(top + r) * width + left + c]) return false;
      return true;
    };
    let placed = 0;
    for (let left = box.x; left < box.x + box.w;) {
      const top = (house: Catalog["houses"][number]) => box.y + box.h - house.h;
      const fitting = catalog.houses.filter((house) => top(house) >= box.y && free(house, left, top(house)));
      const area = fitting[0] ? fitting[0].w * fitting[0].h : 0;
      const biggest = fitting.filter((house) => house.w * house.h === area);
      const house = choose(biggest, left, box.y, 6);
      if (!house) {
        left++;
        continue;
      }
      const y0 = top(house);
      for (let r = 0; r < house.h; r++) {
        for (let c = 0; c < house.w; c++) {
          const index = (y0 + r) * width + left + c;
          used[index] = true;
          const id = house.grid[r]?.[c];
          if (id === undefined) continue;
          // Le ultime due file (muri e porta) stanno sotto i personaggi e bloccano; il tetto sta sopra.
          if (r >= house.h - 2) {
            details[index] = id;
            collision[index] = true;
          } else above[index] = id;
        }
      }
      placed++;
      counts.case++;
      left += house.w + 1;
    }
    if (!placed) {
      const smallest = catalog.houses.at(-1);
      warnings.add(smallest
        ? `Edificio troppo piccolo in (${box.x}, ${box.y}): una casa occupa almeno ${smallest.w}×${smallest.h} celle.`
        : "Il tileset non ha case (casa-nome-colonna-riga): gli edifici sono diventati prato.");
    }
  }

  const events: GeneratedEvent[] = [];
  grid.marker.forEach((marker, index) => {
    if (!marker) return;
    events.push({ type: marker === "porta" ? "spawn" : "npc", x: index % width, y: Math.floor(index / width) });
    counts.eventi++;
  });

  return { width, height, below, details, above, collision, touched, events, warnings: [...warnings], counts };
}

/** Terreno di un tile già presente nella mappa, letto dal suo `Elemento`. */
export function kindOfElement(element: string): SketchKind | undefined {
  const value = element.toLowerCase();
  if (!value) return undefined;
  if (/^(fiume|acqua)/.test(value) || value.startsWith("ponte")) return "acqua";
  if (/^(sentiero|sabbia)/.test(value)) return "sentiero";
  return "prato";
}
