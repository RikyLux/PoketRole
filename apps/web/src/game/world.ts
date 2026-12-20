import type { BattleWeather, GameData, SpeciesData } from "../shared/data.ts";
import { frameAt, frameDuration } from "../shared/animation.ts";
import { withWorld } from "../shared/mondo.ts";
import {
  FLIP_MASK, FLIP_H, FLIP_V, FLIP_D, TILE, getBool, getNumber, getProp, getString, joinPath, layerRole, mapIdFromPath, objectCell,
  parseDirection, readBorder, readConnections, readEncounters, tileBehavior, tileRect,
  type BorderRect, type Connection, type Direction, type EncounterTable, type TiledLayer, type TiledMap,
  type TiledTile, type TiledTileset,
} from "../shared/tiled.ts";

export type Picture = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export type Tileset = {
  path: string;
  firstgid: number;
  data: TiledTileset;
  image?: Picture;
  columns: number;
  tiles: Map<number, TiledTile>;
  images: Map<number, Picture>;
  behaviors: Map<number, string>;
  animations: Map<number, { frames: number[]; durations: number[]; total: number }>;
};

export type EventType = "npc" | "allenatore" | "creatura" | "oggetto" | "nascosto" | "cartello" | "trigger" | "warp" | "spawn";

export type MapEvent = {
  uid: string;
  objectId: number;
  name: string;
  type: EventType;
  x: number;
  y: number;
  props: Record<string, unknown>;
  sprite?: string;
  facing: Direction;
  movement: string;
  script: string;
  condition: string;
};

export type GameMap = {
  id: string;
  path: string;
  tiled: TiledMap;
  name: string;
  width: number;
  height: number;
  below: TiledLayer[];
  above: TiledLayer[];
  collision: Uint8Array;
  behaviors: string[];
  tilesets: Tileset[];
  events: MapEvent[];
  connections: Connection[];
  encounters: EncounterTable;
  border?: BorderRect;
  battleBackground: string;
  battleWeather?: BattleWeather;
  navigable?: boolean;
  background: string;
  showName: boolean;
};

export type World = {
  data: GameData;
  maps: Map<string, GameMap>;
  pictures: Map<string, Picture>;
  /** Sprite delle creature per specie (fronte/retro/mappa) già filtrati. */
  creatureArt: Map<string, CreatureArt>;
};

/** `map` è il primo fotogramma dell'icona; `mapFrames` gli eventuali fotogrammi successivi. */
export type CreatureArt = { front: Picture; back: Picture; map?: Picture; mapFrames?: Picture[]; frontFrames?: Picture[] };

/** Ritaglia un fotogramma da una striscia di immagini. */
export function crop(picture: Picture, x: number, y: number, w: number, h: number): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(picture, x, y, w, h, 0, 0, w, h);
  return canvas;
}

/** Fotogrammi quadrati di una striscia verticale (icone delle creature, pose da lotta). */
function verticalFrames(picture: Picture): Picture[] {
  const size = picture.width;
  if (picture.height < size * 2) return [picture];
  const frames: Picture[] = [];
  for (let y = 0; y + size <= picture.height; y += size) frames.push(crop(picture, 0, y, size, size));
  return frames;
}

/** Chiavi in `World.pictures` delle immagini caricate da gioco.json oltre agli sprite. */
export const PICTURE_KEYS = {
  animation: (id: string) => `animazione:${id}`,
  background: (id: string) => `sfondo:${id}`,
  transition: (index: number) => `transizione:${index}`,
  playerBattle: "giocatore:lotta",
};

const BASE = new URL("progetto/", document.baseURI);

export async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(withWorld(new URL(encodeURI(path), BASE)), { cache: "no-store" });
  if (!response.ok) throw new Error(`Impossibile leggere ${path} (${response.status}).`);
  return response.json() as Promise<T>;
}

const imageCache = new Map<string, Promise<Picture>>();

export function loadPicture(path: string): Promise<Picture> {
  let promise = imageCache.get(path);
  if (!promise) {
    promise = new Promise<Picture>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Immagine non trovata: ${path}`));
      image.src = withWorld(new URL(encodeURI(path), BASE)).href;
    });
    imageCache.set(path, promise);
  }
  return promise;
}

const tilesetCache = new Map<string, Promise<Omit<Tileset, "firstgid">>>();

async function loadTileset(path: string): Promise<Omit<Tileset, "firstgid">> {
  let promise = tilesetCache.get(path);
  if (!promise) {
    promise = (async () => {
      const data = await fetchJson<TiledTileset>(path);
      return buildTileset(path, data);
    })();
    tilesetCache.set(path, promise);
  }
  return promise;
}

export async function buildTileset(path: string, data: TiledTileset): Promise<Omit<Tileset, "firstgid">> {
  const tiles = new Map<number, TiledTile>();
  const images = new Map<number, Picture>();
  const behaviors = new Map<number, string>();
  const animations: Tileset["animations"] = new Map();
  const validIds = new Set((data.tiles ?? []).map((tile) => tile.id));
  await Promise.all((data.tiles ?? []).map(async (tile) => {
    tiles.set(tile.id, tile);
    const behavior = tileBehavior(tile);
    if (behavior) behaviors.set(tile.id, behavior);
    const sequence = tile.animation?.filter(({ tileid }) => Number.isInteger(tileid) && tileid >= 0
      && (data.image ? tileid < data.tilecount : validIds.has(tileid)));
    if (sequence?.length) {
      const durations = sequence.map(({ duration }) => frameDuration(duration));
      animations.set(tile.id, { frames: sequence.map(({ tileid }) => tileid), durations, total: durations.reduce((sum, duration) => sum + duration, 0) });
    }
    if (tile.image) images.set(tile.id, await loadPicture(joinPath(path, tile.image)));
  }));
  const image = data.image ? await loadPicture(joinPath(path, data.image)) : undefined;
  return { path, data, image, columns: data.columns || 1, tiles, images, behaviors, animations };
}

export function tilesetFor(tilesets: Tileset[], gid: number): Tileset | undefined {
  let found: Tileset | undefined;
  for (const tileset of tilesets) if (tileset.firstgid <= gid && (!found || tileset.firstgid > found.firstgid)) found = tileset;
  return found;
}

/** Disegna la tile `gid` (con animazione) nella posizione indicata. */
export function drawTile(context: CanvasRenderingContext2D, tilesets: Tileset[], rawGid: number, x: number, y: number, time: number, clip?: { sy: number; h: number }) {
  const gid = rawGid & FLIP_MASK;
  if (!gid) return;
  const tileset = tilesetFor(tilesets, gid);
  if (!tileset) return;
  let local = gid - tileset.firstgid;
  const animation = tileset.animations.get(local);
  if (animation) local = animation.frames[frameAt(animation.durations, time, true, animation.total)]!;
  const picture = tileset.image ?? tileset.images.get(local);
  if (!picture || (tileset.image && local >= tileset.data.tilecount)) return;
  const rect = tileset.image ? tileRect(tileset.data, local) : { x: 0, y: 0, w: picture.width, h: picture.height };
  const top = TILE - rect.h;
  const flags = rawGid & (FLIP_H | FLIP_V | FLIP_D);
  if (!flags) {
    const start = clip ? Math.max(top, clip.sy) : top;
    const end = clip ? Math.min(TILE, clip.sy + clip.h) : TILE;
    if (end > start) context.drawImage(picture, rect.x, rect.y + start - top, rect.w, end - start, x, y + start, rect.w, end - start);
    return;
  }
  context.save();
  if (clip) {
    context.beginPath();
    context.rect(x, y + clip.sy, TILE, clip.h);
    context.clip();
  }
  const horizontal = flags & FLIP_H ? -1 : 1;
  const vertical = flags & FLIP_V ? -1 : 1;
  context.translate(x + rect.w / 2, y + top + rect.h / 2);
  if (flags & FLIP_D) context.transform(0, vertical, horizontal, 0, 0, 0);
  else context.scale(horizontal, vertical);
  context.drawImage(picture, rect.x, rect.y, rect.w, rect.h, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
  context.restore();
}

function normalizeType(type: string, props: Record<string, unknown>): EventType {
  const value = type.toLowerCase();
  switch (value) {
    case "npc": case "persona": return "npc";
    case "allenatore": case "trainer": return "allenatore";
    case "creatura": case "encounter": return "creatura";
    case "oggetto": case "item": return "oggetto";
    case "nascosto": case "hidden": return "nascosto";
    case "cartello": case "sign": return "cartello";
    case "warp": case "porta": return "warp";
    case "spawn": case "arrivo": return "spawn";
    case "trigger":
      return String(props.Attivazione ?? props.attivazione ?? "enter") === "interact" ? "cartello" : "trigger";
    default:
      return "npc";
  }
}

export async function loadMap(path: string): Promise<GameMap> {
  const tiled = await fetchJson<TiledMap>(path);
  return buildMap(path, tiled);
}

export async function buildMap(path: string, tiled: TiledMap): Promise<GameMap> {
  const id = mapIdFromPath(path);
  const tilesets: Tileset[] = await Promise.all(tiled.tilesets.map(async (reference) => {
    if (reference.source) return { ...(await loadTileset(joinPath(path, reference.source))), firstgid: reference.firstgid };
    const embedded = await buildTileset(path, reference as unknown as TiledTileset);
    return { ...embedded, firstgid: reference.firstgid };
  }));
  const size = tiled.width * tiled.height;
  const below: TiledLayer[] = [];
  const above: TiledLayer[] = [];
  const collision = new Uint8Array(size);
  const behaviors: string[] = new Array(size).fill("");
  const events: MapEvent[] = [];

  const walk = (layers: TiledLayer[]) => {
    for (const layer of layers) {
      if (layer.type === "group") {
        walk((layer.layers as TiledLayer[] | undefined) ?? []);
        continue;
      }
      const role = layerRole(layer);
      if (role === "collisioni" && layer.data) {
        layer.data.forEach((gid, index) => { if (gid & FLIP_MASK) collision[index] = 1; });
      } else if ((role === "sotto" || role === "sopra") && layer.data) {
        if (layer.visible !== false) (role === "sotto" ? below : above).push(layer);
        layer.data.forEach((raw, index) => {
          const gid = raw & FLIP_MASK;
          if (!gid) return;
          const tileset = tilesetFor(tilesets, gid);
          const behavior = tileset?.behaviors.get(gid - tileset.firstgid);
          if (behavior) behaviors[index] = behavior;
          const blocks = tileset && getBool(tileset.tiles.get(gid - tileset.firstgid), "collisione");
          if (blocks) collision[index] = 1;
        });
      } else if (role === "eventi" && layer.objects) {
        for (const object of layer.objects) {
          const props: Record<string, unknown> = {};
          for (const property of object.properties ?? []) props[property.name] = property.value;
          const { x, y } = objectCell(object);
          let sprite = props.sprite ? String(props.sprite) : undefined;
          if (!sprite && object.gid) {
            const gid = object.gid & FLIP_MASK;
            const tileset = tilesetFor(tilesets, gid);
            const tile = tileset?.tiles.get(gid - tileset.firstgid);
            sprite = getString(tile, "ID") || getString(tile, "sprite") || undefined;
            if (!sprite && tile?.image) sprite = tile.image.split("/").pop()!.replace(/(-fermo)?\.png$/i, "");
          }
          events.push({
            uid: `${id}/${object.id}`,
            objectId: object.id,
            name: object.name || `evento-${object.id}`,
            type: normalizeType(object.type || String(object.class ?? ""), props),
            x, y, props, sprite,
            facing: parseDirection(props.direzione, "giu"),
            movement: String(props.movimento ?? "fermo"),
            script: String(props.script ?? ""),
            condition: String(props.condizione ?? ""),
          });
        }
      }
    }
  };
  walk(tiled.layers);

  const weather = getString(tiled, "meteo");
  return {
    id, path, tiled,
    name: getString(tiled, "nome", id.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())),
    width: tiled.width,
    height: tiled.height,
    below, above, collision, behaviors, tilesets, events,
    connections: readConnections(tiled),
    encounters: readEncounters(tiled),
    border: readBorder(tiled),
    battleBackground: getString(tiled, "sfondo_lotta", "prato"),
    battleWeather: weather === "pioggia" || weather === "sole" || weather === "sabbia" || weather === "grandine" ? weather : undefined,
    navigable: getBool(tiled, "navigabile"),
    background: tiled.backgroundcolor ?? "#000000",
    showName: getBool(tiled, "mostra_nome", true),
  };
}

/** Applica un filtro HSL a un'immagine (per varianti cromatiche delle creature). */
export function tint(picture: Picture, options: SpeciesData["tinta"]): Picture {
  if (!options) return picture;
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(picture, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { rotazione = 0, saturazione = 1, luminosita = 1 } = options;
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    let r = data[i]! / 255, g = data[i + 1]! / 255, b = data[i + 2]! / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    h = (h + rotazione / 360 + 1) % 1;
    s = Math.min(1, s * saturazione);
    const l2 = Math.min(1, l * luminosita);
    const hue = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    if (s === 0) r = g = b = l2;
    else {
      const q = l2 < 0.5 ? l2 * (1 + s) : l2 + s - l2 * s;
      const p = 2 * l2 - q;
      r = hue(p, q, h + 1 / 3);
      g = hue(p, q, h);
      b = hue(p, q, h - 1 / 3);
    }
    data[i] = Math.round(r * 255);
    data[i + 1] = Math.round(g * 255);
    data[i + 2] = Math.round(b * 255);
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

export async function loadWorld(): Promise<World> {
  const data = await fetchJson<GameData>("gioco.json");
  const maps = new Map<string, GameMap>();
  for (const map of await Promise.all(data.mappe.map(loadMap))) {
    if (maps.has(map.id)) throw new Error(`ID mappa duplicato: ${map.id} (${map.path}).`);
    maps.set(map.id, map);
  }
  const pictures = new Map<string, Picture>();
  await Promise.all(Object.entries(data.sprite).map(async ([id, sprite]) => {
    pictures.set(id, await loadPicture(sprite.immagine));
  }));
  const optional = async (key: string, path: string | undefined) => {
    if (!path) return;
    try {
      pictures.set(key, await loadPicture(path));
    } catch (error) {
      console.warn(error);
    }
  };
  await Promise.all([
    ...Object.entries(data.animazioni ?? {}).map(([id, animation]) => optional(PICTURE_KEYS.animation(id), animation.immagine)),
    ...Object.entries(data.sfondi ?? {}).map(([id, background]) => optional(PICTURE_KEYS.background(id), background.immagine)),
    ...(data.transizioni ?? []).map((path, index) => optional(PICTURE_KEYS.transition(index), path)),
    optional(PICTURE_KEYS.playerBattle, data.giocatore.lotta),
  ]);
  const creatureArt = new Map<string, CreatureArt>();
  await Promise.all(Object.entries(data.specie).map(async ([id, species]) => {
    const [front, back, map, motion] = await Promise.all([
      loadPicture(species.fronte), loadPicture(species.retro), species.mappa ? loadPicture(species.mappa) : undefined,
      species.movimento ? loadPicture(species.movimento).catch(() => undefined) : undefined,
    ]);
    const mapFrames = map ? verticalFrames(tint(map, species.tinta)) : undefined;
    const frontFrames = motion ? verticalFrames(tint(motion, species.tinta)) : undefined;
    creatureArt.set(id, {
      front: tint(front, species.tinta), back: tint(back, species.tinta), map: mapFrames?.[0], mapFrames,
      frontFrames: frontFrames && frontFrames.length > 1 ? frontFrames : undefined,
    });
  }));
  return { data, maps, pictures, creatureArt };
}

export function mapProperty(map: GameMap, name: string) {
  return getProp(map.tiled, name);
}

export function mapNumber(map: GameMap, name: string, fallback: number) {
  return getNumber(map.tiled, name, fallback);
}
