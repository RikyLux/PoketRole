/** Tipi e funzioni per il formato JSON di Tiled (.tmj / .tsj), usati da gioco ed editor. */

export const TILE = 16;
export const FLIP_MASK = 0x0fffffff;
export const FLIP_H = 0x80000000;
export const FLIP_V = 0x40000000;
export const FLIP_D = 0x20000000;

export type TiledProperty = { name: string; type: string; value: unknown; propertytype?: string };

export type TiledObject = {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  gid?: number;
  point?: boolean;
  properties?: TiledProperty[];
  [key: string]: unknown;
};

export type TiledLayer = {
  id: number;
  name: string;
  type: "tilelayer" | "objectgroup" | "imagelayer" | "group";
  x: number;
  y: number;
  width?: number;
  height?: number;
  opacity: number;
  visible: boolean;
  data?: number[];
  objects?: TiledObject[];
  draworder?: string;
  properties?: TiledProperty[];
  [key: string]: unknown;
};

export type TilesetRef = { firstgid: number; source?: string } & Partial<TiledTileset>;

export type TiledMap = {
  type: "map";
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  layers: TiledLayer[];
  tilesets: TilesetRef[];
  nextlayerid: number;
  nextobjectid: number;
  properties?: TiledProperty[];
  backgroundcolor?: string;
  [key: string]: unknown;
};

export type TiledTile = {
  id: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
  properties?: TiledProperty[];
  animation?: { tileid: number; duration: number }[];
  [key: string]: unknown;
};

export type TiledTileset = {
  type?: "tileset";
  name: string;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
  margin?: number;
  spacing?: number;
  tiles?: TiledTile[];
  properties?: TiledProperty[];
  [key: string]: unknown;
};

export function tileRect(data: TiledTileset, id: number) {
  const columns = Math.max(1, data.columns);
  const margin = data.margin ?? 0;
  const spacing = data.spacing ?? 0;
  const w = data.tilewidth || TILE;
  const h = data.tileheight || TILE;
  return { x: margin + (id % columns) * (w + spacing), y: margin + Math.floor(id / columns) * (h + spacing), w, h };
}

type WithProperties = { properties?: TiledProperty[] };

export function getProp<T = unknown>(owner: WithProperties | undefined, name: string): T | undefined {
  return owner?.properties?.find((property) => property.name === name)?.value as T | undefined;
}

export function getString(owner: WithProperties | undefined, name: string, fallback = ""): string {
  const value = getProp(owner, name);
  return value === undefined || value === null ? fallback : String(value);
}

export function getNumber(owner: WithProperties | undefined, name: string, fallback = 0): number {
  const value = Number(getProp(owner, name));
  return Number.isFinite(value) ? value : fallback;
}

export function getBool(owner: WithProperties | undefined, name: string, fallback = false): boolean {
  const value = getProp(owner, name);
  if (value === undefined) return fallback;
  return value === true || value === "true" || value === 1;
}

export function setProp(owner: WithProperties, name: string, value: unknown, type?: string) {
  const list = owner.properties ?? (owner.properties = []);
  const index = list.findIndex((property) => property.name === name);
  if (value === undefined || value === "" || value === null) {
    if (index >= 0) list.splice(index, 1);
    if (!list.length) delete owner.properties;
    return;
  }
  const kind = type ?? (typeof value === "number" ? (Number.isInteger(value) ? "int" : "float") : typeof value === "boolean" ? "bool" : "string");
  const property: TiledProperty = { name, type: kind, value };
  if (index >= 0) list[index] = property;
  else list.push(property);
}

/** Percorso relativo risolto rispetto al file che lo contiene (con `/`). */
export function joinPath(base: string, relative: string) {
  if (/^([a-z]+:)?\//i.test(relative)) return relative;
  const parts = base.split("/");
  parts.pop();
  for (const part of relative.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

export function relativePath(from: string, to: string) {
  const a = from.split("/");
  a.pop();
  const b = to.split("/");
  while (a.length && b.length && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  return [...a.map(() => ".."), ...b].join("/");
}

export function mapIdFromPath(path: string) {
  return path.split("/").pop()!.replace(/\.tmj$/i, "");
}

export type Direction = "su" | "giu" | "sinistra" | "destra";
export const DIRECTIONS: Direction[] = ["su", "giu", "sinistra", "destra"];
export const DELTA: Record<Direction, { x: number; y: number }> = {
  su: { x: 0, y: -1 }, giu: { x: 0, y: 1 }, sinistra: { x: -1, y: 0 }, destra: { x: 1, y: 0 },
};
export const OPPOSITE: Record<Direction, Direction> = { su: "giu", giu: "su", sinistra: "destra", destra: "sinistra" };

export function parseDirection(value: unknown, fallback: Direction = "giu"): Direction {
  const text = String(value ?? "").toLowerCase();
  if (["su", "up", "nord", "n"].includes(text)) return "su";
  if (["giu", "giù", "down", "sud", "s"].includes(text)) return "giu";
  if (["sinistra", "left", "ovest", "o", "w"].includes(text)) return "sinistra";
  if (["destra", "right", "est", "e"].includes(text)) return "destra";
  return fallback;
}

/** Cella occupata da un oggetto Tiled (gli oggetti tile hanno l'origine in basso a sinistra). */
export function objectCell(object: TiledObject) {
  const centerX = object.x + (object.width || 0) / 2;
  const centerY = object.gid ? object.y - (object.height || TILE) / 2 : object.y + (object.height || 0) / 2;
  return { x: Math.floor(centerX / TILE), y: Math.floor(centerY / TILE) };
}

/** Riposiziona un oggetto Tiled nella cella indicata mantenendo la convenzione di Tiled. */
export function placeObject(object: TiledObject, x: number, y: number) {
  if (object.gid) {
    object.x = x * TILE + Math.round((TILE - (object.width || TILE)) / 2);
    object.y = (y + 1) * TILE;
  } else if (object.point) {
    object.x = x * TILE + TILE / 2;
    object.y = y * TILE + TILE / 2;
  } else {
    object.x = x * TILE;
    object.y = y * TILE;
    object.width = object.width || TILE;
    object.height = object.height || TILE;
  }
}

export type LayerRole = "sotto" | "sopra" | "collisioni" | "eventi" | "altro";

/** Ruolo di un livello: proprietà `ruolo`, altrimenti dedotto dal nome. */
export function layerRole(layer: TiledLayer): LayerRole {
  const declared = getString(layer, "ruolo").toLowerCase();
  if (["sotto", "sopra", "collisioni", "eventi"].includes(declared)) return declared as LayerRole;
  if (layer.type === "objectgroup") return "eventi";
  if (layer.type !== "tilelayer") return "altro";
  const name = layer.name.toLowerCase();
  if (/collision|collisioni|blocchi/.test(name)) return "collisioni";
  if (/chiome|tetti|sopra|overhead|above|top/.test(name)) return "sopra";
  return "sotto";
}

export type Connection = { direzione: Direction; mappa: string; offset: number };

export function readConnections(map: TiledMap): Connection[] {
  const raw = getProp<string>(map, "connessioni");
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as Connection[];
    return Array.isArray(list) ? list.filter((item) => item && item.mappa).map((item) => ({
      direzione: parseDirection(item.direzione), mappa: String(item.mappa), offset: Number(item.offset) || 0,
    })) : [];
  } catch {
    return [];
  }
}

export type EncounterSlot = { specie: string; min: number; max: number; peso: number };
export const ENCOUNTER_TERRAINS = ["erba", "grotta", "acqua", "pesca"] as const;
export type EncounterTerrain = (typeof ENCOUNTER_TERRAINS)[number];
export type EncounterTable = { tasso: number } & Record<EncounterTerrain, EncounterSlot[]>;

export function readEncounters(map: TiledMap): EncounterTable {
  const raw = getProp<string>(map, "incontri");
  const empty: EncounterTable = { tasso: 20, erba: [], grotta: [], acqua: [], pesca: [] };
  if (!raw) return empty;
  try {
    const table = JSON.parse(raw) as Partial<EncounterTable>;
    const result = { ...empty, tasso: Number(table.tasso ?? 20) };
    for (const terrain of ENCOUNTER_TERRAINS) {
      const slots = table[terrain];
      if (Array.isArray(slots)) result[terrain] = slots.map((slot) => {
        const min = Math.max(1, Math.min(100, Math.trunc(Number(slot.min) || 2)));
        const max = Math.min(100, Math.max(min, Math.trunc(Number(slot.max) || min)));
        return { specie: String(slot.specie), min, max, peso: Math.max(1, Number(slot.peso) || 1) };
      });
    }
    return result;
  } catch {
    return empty;
  }
}

export type BorderRect = { x: number; y: number; w: number; h: number };

export function readBorder(map: TiledMap): BorderRect | undefined {
  const raw = getString(map, "bordo");
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return undefined;
  const [x, y, w, h] = parts as [number, number, number, number];
  if (w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > map.width || y + h > map.height) return undefined;
  return { x, y, w, h };
}

/** Comportamento di una tile: proprietà `comportamento`, altrimenti dedotto da `Elemento`. */
export function tileBehavior(tile: TiledTile | undefined): string {
  if (!tile) return "";
  const declared = getString(tile, "comportamento");
  if (declared) return declared;
  const element = getString(tile, "Elemento").toLowerCase();
  if (element.startsWith("erba-alta")) return "erba-alta";
  if (element.startsWith("fiume") || element.startsWith("acqua")) return "acqua";
  // Un ponte disegnato sopra l'acqua la rende calpestabile: il comportamento del livello più in alto vince.
  if (element.startsWith("ponte")) return "ponte";
  return "";
}

export const CURRENT_DIRECTIONS = {
  "corrente-su": "su", "corrente-giu": "giu", "corrente-sinistra": "sinistra", "corrente-destra": "destra",
} as const satisfies Record<string, Direction>;

export function currentDirection(behavior: string): Direction | undefined {
  return Object.hasOwn(CURRENT_DIRECTIONS, behavior) ? CURRENT_DIRECTIONS[behavior as keyof typeof CURRENT_DIRECTIONS] : undefined;
}

export function isWater(behavior: string | undefined) {
  return behavior === "acqua" || (behavior !== undefined && Object.hasOwn(CURRENT_DIRECTIONS, behavior));
}

export const BEHAVIORS = ["", "erba-alta", "grotta", "acqua", ...Object.keys(CURRENT_DIRECTIONS), "ponte", "porta",
  "sporgenza-giu", "sporgenza-sinistra", "sporgenza-destra", "tappeto-uscita"] as const;
