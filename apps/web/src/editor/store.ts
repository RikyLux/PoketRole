/**
 * Stato dell'editor: progetto caricato, mappe aperte, strumenti, annulla/ripeti e salvataggio.
 * È un semplice oggetto mutabile con un contatore di versione: i componenti React si
 * iscrivono con `useStore()` e vengono ridisegnati a ogni `changed()`.
 */
import { useSyncExternalStore } from "react";
import type { GameData } from "../shared/data.ts";
import {
  FLIP_MASK, OPPOSITE, TILE, getString, joinPath, layerRole, mapIdFromPath, objectCell, placeObject, readConnections,
  relativePath, setProp, tileBehavior, type Connection, type TiledLayer, type TiledMap, type TiledObject, type TiledTile,
  type TiledTileset,
} from "../shared/tiled.ts";
import { buildTileset, fetchJson, loadPicture, type Picture, type Tileset } from "../game/world.ts";
import { withWorld } from "../shared/mondo.ts";
import { catalogScore, generateMap, kindOfElement, readCatalog, type SketchGrid } from "./genera-mappa.ts";

export type Tab = "mappa" | "collisioni" | "eventi" | "intestazione" | "collegamenti" | "incontri" | "tileset";
export type Tool = "pennello" | "secchiello" | "gomma" | "contagocce";

export type TilesetDoc = { path: string; data: TiledTileset; built: Omit<Tileset, "firstgid">; dirty: boolean };
export type MapDoc = { path: string; id: string; map: TiledMap; dirty: boolean; undo: string[]; redo: string[] };

/** Una cella del timbro: tile di un tileset (indipendente dal firstgid della mappa) o vuota. */
export type StampCell = { tileset: string; id: number } | null;
export type Stamp = { w: number; h: number; cells: StampCell[] };
export type Rect = { x: number; y: number; w: number; h: number };

const API = new URL("api/", document.baseURI);
const UNDO_LIMIT = 200;

export class EditorStore {
  version = 0;
  private listeners = new Set<() => void>();

  ready = false;
  error = "";
  status = "";
  data!: GameData;
  gameDirty = false;
  files: string[] = [];
  docs = new Map<string, MapDoc>();
  tilesets = new Map<string, TilesetDoc>();
  pictures = new Map<string, Picture>();
  current?: MapDoc;

  tab: Tab = "mappa";
  tool: Tool = "pennello";
  activeLayer = 0;
  hidden = new Set<number>();
  zoom = 2;
  grid = false;
  showCollision = false;
  showEvents = true;
  stamp: Stamp = { w: 1, h: 1, cells: [null] };
  paletteTileset = "";
  selectedEvent?: number;
  lastRect?: Rect;
  cursorCell?: { x: number; y: number };
  selectedTile?: { tileset: string; id: number };
  newMapOpen = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  say(status: string) {
    this.status = status;
    this.changed();
  }

  // ———————————————————————————————————————————— Caricamento

  async load() {
    try {
      this.data = await fetchJson<GameData>("gioco.json");
      let files: string[] = [];
      try {
        const response = await fetch(withWorld(new URL("file-list", API)), { cache: "no-store" });
        if (response.ok) files = ((await response.json()) as { file: string[] }).file;
      } catch {
        // senza server di sviluppo si usano solo le mappe di gioco.json
      }
      this.files = files;
      // Le mappe del Mondo sono quelle elencate in gioco.json: i .tmj presenti su disco ma non
      // elencati sono sorgenti dei pacchetti (copiati quando si crea un Mondo) e non si aprono qui.
      const maps = new Set(this.data.mappe);
      for (const file of files.filter((name) => name.toLowerCase().endsWith(".tsj"))) await this.loadTileset(file).catch(() => undefined);
      for (const path of maps) {
        try {
          await this.loadMap(path);
        } catch (error) {
          console.warn(error);
        }
      }
      await Promise.all(Object.values(this.data.sprite ?? {}).map(async (sprite) => {
        try {
          this.pictures.set(sprite.immagine, await loadPicture(sprite.immagine));
        } catch {
          // immagine mancante: l'evento verrà mostrato come riquadro
        }
      }));
      const first = this.docs.get(this.data.mappe.find((path) => this.docs.has(path)) ?? "") ?? [...this.docs.values()][0];
      const wanted = new URLSearchParams(location.search).get("mappa");
      const fromUrl = [...this.docs.values()].find((doc) => doc.id === wanted);
      if (fromUrl ?? first) this.open((fromUrl ?? first)!.path);
      this.ready = true;
      this.status = `Progetto “${this.data.nome}” caricato: ${this.docs.size} mappe.`;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    }
    this.changed();
  }

  async loadTileset(path: string) {
    const existing = this.tilesets.get(path);
    if (existing) return existing;
    const data = await fetchJson<TiledTileset>(path);
    const built = await buildTileset(path, data);
    const doc: TilesetDoc = { path, data, built, dirty: false };
    this.tilesets.set(path, doc);
    return doc;
  }

  async loadMap(path: string) {
    const map = await fetchJson<TiledMap>(path);
    for (const reference of map.tilesets) {
      if (reference.source) await this.loadTileset(joinPath(path, reference.source)).catch(() => undefined);
    }
    const doc: MapDoc = { path, id: mapIdFromPath(path), map, dirty: false, undo: [], redo: [] };
    this.docs.set(path, doc);
    return doc;
  }

  docById(id: string) {
    return [...this.docs.values()].find((doc) => doc.id === id);
  }

  // ———————————————————————————————————————————— Tileset di una mappa

  /** Tileset della mappa con il loro firstgid, pronti per `drawTile`. */
  tilesetsOf(doc: MapDoc): (Tileset & { key: string })[] {
    const list: (Tileset & { key: string })[] = [];
    for (const reference of doc.map.tilesets) {
      if (!reference.source) continue;
      const path = joinPath(doc.path, reference.source);
      const tileset = this.tilesets.get(path);
      if (tileset) list.push({ ...tileset.built, firstgid: reference.firstgid, key: path });
    }
    return list;
  }

  /** Converte un gid della mappa in (tileset, id locale). */
  cellOf(doc: MapDoc, raw: number): StampCell {
    const gid = raw & FLIP_MASK;
    if (!gid) return null;
    let best: { firstgid: number; key: string } | undefined;
    for (const reference of doc.map.tilesets) {
      if (!reference.source || reference.firstgid > gid) continue;
      if (!best || reference.firstgid > best.firstgid) best = { firstgid: reference.firstgid, key: joinPath(doc.path, reference.source) };
    }
    return best ? { tileset: best.key, id: gid - best.firstgid } : null;
  }

  gidOf(doc: MapDoc, cell: StampCell): number | undefined {
    if (!cell) return 0;
    const reference = doc.map.tilesets.find((item) => item.source && joinPath(doc.path, item.source) === cell.tileset);
    return reference ? reference.firstgid + cell.id : undefined;
  }

  tileData(cell: StampCell): TiledTile | undefined {
    if (!cell) return undefined;
    return this.tilesets.get(cell.tileset)?.built.tiles.get(cell.id);
  }

  /** gid della tile usata per segnare le collisioni (Elemento “collisione” o proprietà `collisione`). */
  collisionGid(doc: MapDoc): number {
    const layer = this.layers(doc).find((item) => layerRole(item) === "collisioni");
    const used = layer?.data?.find((gid) => gid);
    if (used) return used;
    for (const tileset of this.tilesetsOf(doc)) {
      for (const [id, tile] of tileset.tiles) {
        if (getString(tile, "Elemento").toLowerCase() === "collisione" || getString(tile, "comportamento") === "collisione") return tileset.firstgid + id;
      }
    }
    return this.tilesetsOf(doc)[0]?.firstgid ?? 1;
  }

  // ———————————————————————————————————————————— Livelli

  layers(doc: MapDoc): TiledLayer[] {
    const out: TiledLayer[] = [];
    const walk = (layers: TiledLayer[]) => {
      for (const layer of layers) {
        if (layer.type === "group") walk((layer.layers as TiledLayer[] | undefined) ?? []);
        else out.push(layer);
      }
    };
    walk(doc.map.layers);
    return out;
  }

  tileLayers(doc: MapDoc) {
    return this.layers(doc).filter((layer) => layer.type === "tilelayer" && layer.data);
  }

  eventLayer(doc: MapDoc, create = false): TiledLayer | undefined {
    let layer = this.layers(doc).find((item) => item.type === "objectgroup");
    if (!layer && create) {
      layer = { id: doc.map.nextlayerid++, name: "Eventi", type: "objectgroup", x: 0, y: 0, opacity: 1, visible: true, draworder: "topdown", objects: [] };
      doc.map.layers.push(layer);
    }
    return layer;
  }

  activeTileLayer(doc = this.current) {
    if (!doc) return undefined;
    const layers = this.tileLayers(doc);
    return layers.find((layer) => layer.id === this.activeLayer) ?? layers[0];
  }

  collisionLayer(doc: MapDoc, create = false) {
    let layer = this.tileLayers(doc).find((item) => layerRole(item) === "collisioni");
    if (!layer && create) {
      layer = {
        id: doc.map.nextlayerid++, name: "Collisioni", type: "tilelayer", x: 0, y: 0, width: doc.map.width, height: doc.map.height,
        opacity: 0.45, visible: false, data: new Array(doc.map.width * doc.map.height).fill(0),
      };
      const events = doc.map.layers.findIndex((item) => item.type === "objectgroup");
      if (events >= 0) doc.map.layers.splice(events, 0, layer);
      else doc.map.layers.push(layer);
    }
    return layer;
  }

  // ———————————————————————————————————————————— Navigazione

  open(path: string) {
    const doc = this.docs.get(path);
    if (!doc) return;
    this.current = doc;
    const layers = this.tileLayers(doc).filter((layer) => layerRole(layer) !== "collisioni");
    if (!layers.some((layer) => layer.id === this.activeLayer)) this.activeLayer = layers[0]?.id ?? 0;
    const tilesets = this.tilesetsOf(doc).filter((tileset) => tileset.image);
    if (!tilesets.some((tileset) => tileset.key === this.paletteTileset)) this.paletteTileset = tilesets[0]?.key ?? "";
    this.selectedEvent = undefined;
    this.lastRect = undefined;
    const url = new URL(location.href);
    url.searchParams.set("mappa", doc.id);
    history.replaceState(null, "", url);
    this.changed();
  }

  setTab(tab: Tab) {
    this.tab = tab;
    this.changed();
  }

  // ———————————————————————————————————————————— Annulla / ripeti

  /** Da chiamare prima di ogni modifica della mappa corrente. */
  snapshot(doc = this.current) {
    if (!doc) return;
    doc.undo.push(JSON.stringify(doc.map));
    if (doc.undo.length > UNDO_LIMIT) doc.undo.shift();
    doc.redo = [];
  }

  touch(doc = this.current) {
    if (!doc) return;
    doc.dirty = true;
    this.changed();
  }

  undo() {
    const doc = this.current;
    const previous = doc?.undo.pop();
    if (!doc || !previous) return this.say("Niente da annullare.");
    doc.redo.push(JSON.stringify(doc.map));
    doc.map = JSON.parse(previous) as TiledMap;
    doc.dirty = true;
    this.say("Modifica annullata.");
  }

  redo() {
    const doc = this.current;
    const next = doc?.redo.pop();
    if (!doc || !next) return this.say("Niente da ripetere.");
    doc.undo.push(JSON.stringify(doc.map));
    doc.map = JSON.parse(next) as TiledMap;
    doc.dirty = true;
    this.say("Modifica ripetuta.");
  }

  // ———————————————————————————————————————————— Pittura

  paint(x: number, y: number, erase = false) {
    const doc = this.current;
    const layer = this.tab === "collisioni" && doc ? this.collisionLayer(doc, true) : this.activeTileLayer();
    if (!doc || !layer?.data) return false;
    const { width, height } = doc.map;
    let changed = false;
    if (this.tab === "collisioni") {
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      const value = erase ? 0 : this.collisionGid(doc);
      if (layer.data[y * width + x] !== value) {
        layer.data[y * width + x] = value;
        changed = true;
      }
      return changed;
    }
    const stamp = erase ? { w: 1, h: 1, cells: [null] } : this.stamp;
    for (let dy = 0; dy < stamp.h; dy++) {
      for (let dx = 0; dx < stamp.w; dx++) {
        const tx = x + dx;
        const ty = y + dy;
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
        const gid = this.gidOf(doc, stamp.cells[dy * stamp.w + dx] ?? null);
        if (gid === undefined) continue;
        if (layer.data[ty * width + tx] !== gid) {
          layer.data[ty * width + tx] = gid;
          changed = true;
        }
      }
    }
    return changed;
  }

  fill(x: number, y: number) {
    const doc = this.current;
    const layer = this.tab === "collisioni" && doc ? this.collisionLayer(doc, true) : this.activeTileLayer();
    if (!doc || !layer?.data) return;
    const { width, height } = doc.map;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const data = layer.data;
    const target = data[y * width + x];
    const stamp = this.stamp;
    const valueAt = (tx: number, ty: number) => {
      if (this.tab === "collisioni") return this.tool === "gomma" ? 0 : this.collisionGid(doc);
      const sx = (((tx - x) % stamp.w) + stamp.w) % stamp.w;
      const sy = (((ty - y) % stamp.h) + stamp.h) % stamp.h;
      return this.gidOf(doc, stamp.cells[sy * stamp.w + sx] ?? null);
    };
    const seen = new Uint8Array(width * height);
    const queue = [[x, y]];
    this.snapshot();
    while (queue.length) {
      const [cx, cy] = queue.pop()!;
      if (cx! < 0 || cy! < 0 || cx! >= width || cy! >= height) continue;
      const index = cy! * width + cx!;
      if (seen[index] || data[index] !== target) continue;
      seen[index] = 1;
      const value = valueAt(cx!, cy!);
      if (value !== undefined) data[index] = value;
      queue.push([cx! + 1, cy!], [cx! - 1, cy!], [cx!, cy! + 1], [cx!, cy! - 1]);
    }
    this.touch();
  }

  /** Copia nel timbro le tile del rettangolo (dal livello attivo). */
  pick(rect: Rect) {
    const doc = this.current;
    const layer = this.activeTileLayer();
    if (!doc || !layer?.data) return;
    const cells: StampCell[] = [];
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const inside = x >= 0 && y >= 0 && x < doc.map.width && y < doc.map.height;
        cells.push(inside ? this.cellOf(doc, layer.data[y * doc.map.width + x] ?? 0) : null);
      }
    }
    this.stamp = { w: rect.w, h: rect.h, cells };
    this.lastRect = rect;
    const first = cells.find(Boolean);
    if (first) this.paletteTileset = first.tileset;
    this.changed();
  }

  // ———————————————————————————————————————————— Eventi

  objects(doc = this.current): TiledObject[] {
    return doc ? (this.eventLayer(doc)?.objects ?? []) : [];
  }

  selected(): TiledObject | undefined {
    return this.objects().find((object) => object.id === this.selectedEvent);
  }

  objectAt(x: number, y: number) {
    return [...this.objects()].reverse().find((object) => {
      const cell = objectCell(object);
      return cell.x === x && cell.y === y;
    });
  }

  addEvent(type: string, x: number, y: number) {
    const doc = this.current;
    if (!doc) return;
    this.snapshot();
    this.selectedEvent = this.createEvent(doc, type, x, y).id;
    this.touch();
  }

  /** Crea un evento con le proprietà predefinite del suo tipo (senza annulla né ridisegno). */
  private createEvent(doc: MapDoc, type: string, x: number, y: number, name?: string) {
    const layer = this.eventLayer(doc, true)!;
    const id = doc.map.nextobjectid++;
    const object: TiledObject = { id, name: name ?? `${type}-${id}`, type, x: 0, y: 0, width: TILE, height: TILE, rotation: 0, visible: true };
    const sprites = this.spriteTiles(doc);
    const defaultSprite = (wanted: string[]) => sprites.find((sprite) => wanted.some((word) => sprite.label.includes(word))) ?? sprites[0];
    if (type === "npc" || type === "allenatore") {
      const sprite = defaultSprite(type === "npc" ? ["nereo", "alba", "mamma"] : ["leo", "gaia"]);
      if (sprite) Object.assign(object, { gid: sprite.gid, width: sprite.width, height: sprite.height });
      setProp(object, "direzione", "giu");
      if (type === "npc") setProp(object, "script", "dici Ciao!");
      else {
        setProp(object, "nome", "Allenatore");
        setProp(object, "squadra", `${Object.keys(this.data.specie)[0] ?? "muscorno"}:5`);
        setProp(object, "vista", 3, "int");
        setProp(object, "sfida", "Facciamo una lotta!");
        setProp(object, "sconfitta", "Ho perso…");
        setProp(object, "ricompensa", 100, "int");
      }
    } else if (type === "oggetto") {
      const sprite = defaultSprite(["lumisfera", "semi"]);
      if (sprite) Object.assign(object, { gid: sprite.gid, width: sprite.width, height: sprite.height });
      setProp(object, "oggetto", Object.keys(this.data.oggetti)[0] ?? "pozione");
    } else if (type === "nascosto") {
      setProp(object, "oggetto", Object.keys(this.data.oggetti)[0] ?? "pozione");
    } else if (type === "creatura") {
      const species = Object.keys(this.data.specie)[0] ?? "muscorno";
      const sprite = sprites.find((item) => item.label.startsWith(species));
      if (sprite) Object.assign(object, { gid: sprite.gid, width: sprite.width, height: sprite.height });
      setProp(object, "specie", species);
      setProp(object, "livello", 5, "int");
    } else if (type === "cartello") {
      setProp(object, "testo", "Scritta del cartello.");
    } else if (type === "trigger") {
      setProp(object, "script", "dici Qualcosa succede…");
      setProp(object, "solo_una_volta", true, "bool");
    } else if (type === "warp") {
      const other = [...this.docs.values()].find((item) => item !== doc);
      setProp(object, "mappa", other?.id ?? doc.id);
      setProp(object, "arrivo", "");
    } else if (type === "spawn") {
      setProp(object, "direzione", "giu");
    }
    placeObject(object, x, y);
    layer.objects!.push(object);
    return object;
  }

  moveEvent(object: TiledObject, x: number, y: number) {
    placeObject(object, x, y);
  }

  deleteEvent() {
    const doc = this.current;
    const layer = doc && this.eventLayer(doc);
    if (!doc || !layer?.objects || this.selectedEvent === undefined) return;
    this.snapshot();
    layer.objects = layer.objects.filter((object) => object.id !== this.selectedEvent);
    this.selectedEvent = undefined;
    this.touch();
  }

  duplicateEvent() {
    const doc = this.current;
    const object = this.selected();
    const layer = doc && this.eventLayer(doc);
    if (!doc || !object || !layer?.objects) return;
    this.snapshot();
    const copy = JSON.parse(JSON.stringify(object)) as TiledObject;
    copy.id = doc.map.nextobjectid++;
    copy.name = `${object.name}-copia`;
    const cell = objectCell(object);
    placeObject(copy, Math.min(doc.map.width - 1, cell.x + 1), cell.y);
    layer.objects.push(copy);
    this.selectedEvent = copy.id;
    this.touch();
  }

  /** Tile‑immagine (sprite) disponibili nella mappa, per l'aspetto degli eventi. */
  spriteTiles(doc: MapDoc) {
    const list: { gid: number; label: string; picture: Picture; width: number; height: number }[] = [];
    for (const tileset of this.tilesetsOf(doc)) {
      if (tileset.image) continue;
      for (const [id, picture] of tileset.images) {
        const tile = tileset.tiles.get(id);
        const label = getString(tile, "ID") || (tile?.image ?? `${id}`).split("/").pop()!.replace(/\.png$/i, "");
        list.push({ gid: tileset.firstgid + id, label, picture, width: picture.width, height: picture.height });
      }
    }
    return list.sort((a, b) => a.label.localeCompare(b.label));
  }

  // ———————————————————————————————————————————— Collegamenti (sempre simmetrici)

  setConnections(doc: MapDoc, list: Connection[]) {
    const before = readConnections(doc.map);
    this.snapshot(doc);
    setProp(doc.map, "connessioni", list.length ? JSON.stringify(list) : undefined);
    doc.dirty = true;
    // aggiorna il collegamento inverso sulle mappe coinvolte
    const touched = new Set([...before, ...list].map((item) => item.mappa));
    for (const id of touched) {
      const other = this.docById(id);
      if (!other || other === doc) continue;
      const mine = list.filter((item) => item.mappa === id);
      const theirs = readConnections(other.map).filter((item) => item.mappa !== doc.id);
      for (const item of mine) theirs.push({ direzione: OPPOSITE[item.direzione], mappa: doc.id, offset: -item.offset });
      const next = theirs.length ? JSON.stringify(theirs) : undefined;
      if (next !== getString(other.map, "connessioni") && (next || getString(other.map, "connessioni"))) {
        this.snapshot(other);
        setProp(other.map, "connessioni", next);
        other.dirty = true;
      }
    }
    this.changed();
  }

  // ———————————————————————————————————————————— Tileset

  setTileProperty(cell: { tileset: string; id: number }, name: string, value: unknown, type?: string) {
    const doc = this.tilesets.get(cell.tileset);
    if (!doc) return;
    const tiles = doc.data.tiles ?? (doc.data.tiles = []);
    let tile = tiles.find((item) => item.id === cell.id);
    if (!tile) {
      tile = { id: cell.id };
      tiles.push(tile);
      tiles.sort((a, b) => a.id - b.id);
    }
    setProp(tile, name, value, type);
    doc.built.tiles.set(cell.id, tile);
    const behavior = tileBehavior(tile);
    if (behavior) doc.built.behaviors.set(cell.id, behavior);
    else doc.built.behaviors.delete(cell.id);
    doc.dirty = true;
    this.changed();
  }

  // ———————————————————————————————————————————— Mappe

  resize(doc: MapDoc, width: number, height: number, anchorX: number, anchorY: number) {
    if (width < 1 || height < 1 || width > 256 || height > 256) return this.say("Dimensioni non valide (1–256).");
    this.snapshot(doc);
    const { width: oldW, height: oldH } = doc.map;
    const shiftX = Math.round((width - oldW) * anchorX);
    const shiftY = Math.round((height - oldH) * anchorY);
    for (const layer of this.layers(doc)) {
      if (layer.type === "tilelayer" && layer.data) {
        const data = new Array(width * height).fill(0);
        for (let y = 0; y < oldH; y++) {
          for (let x = 0; x < oldW; x++) {
            const nx = x + shiftX;
            const ny = y + shiftY;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height) data[ny * width + nx] = layer.data[y * oldW + x] ?? 0;
          }
        }
        layer.data = data;
        layer.width = width;
        layer.height = height;
      } else if (layer.type === "objectgroup") {
        for (const object of layer.objects ?? []) {
          object.x += shiftX * TILE;
          object.y += shiftY * TILE;
        }
      }
    }
    doc.map.width = width;
    doc.map.height = height;
    this.touch(doc);
  }

  createMap(options: { id: string; name: string; width: number; height: number; tilesets: string[]; fill?: StampCell; music: string; background: string }) {
    const path = `tiled/${options.id}.tmj`;
    if (this.docs.has(path)) return this.say(`Esiste già una mappa “${options.id}”.`);
    const references: { firstgid: number; source: string }[] = [];
    let next = 1;
    for (const tileset of options.tilesets) {
      const doc = this.tilesets.get(tileset);
      if (!doc) continue;
      references.push({ firstgid: next, source: relativePath(path, tileset) });
      next = Math.ceil((next + (doc.data.tilecount || 1)) / 500) * 500 + 1;
    }
    const size = options.width * options.height;
    const blank = () => new Array(size).fill(0);
    const map: TiledMap = {
      type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
      width: options.width, height: options.height, tilewidth: TILE, tileheight: TILE, nextlayerid: 6, nextobjectid: 1,
      layers: [
        { id: 1, name: "Terreno", type: "tilelayer", x: 0, y: 0, width: options.width, height: options.height, opacity: 1, visible: true, data: blank() },
        { id: 2, name: "Dettagli", type: "tilelayer", x: 0, y: 0, width: options.width, height: options.height, opacity: 1, visible: true, data: blank() },
        { id: 3, name: "Chiome e tetti", type: "tilelayer", x: 0, y: 0, width: options.width, height: options.height, opacity: 1, visible: true, data: blank() },
        { id: 4, name: "Collisioni", type: "tilelayer", x: 0, y: 0, width: options.width, height: options.height, opacity: 0.45, visible: false, data: blank() },
        { id: 5, name: "Eventi", type: "objectgroup", x: 0, y: 0, opacity: 1, visible: true, draworder: "topdown", objects: [] },
      ],
      tilesets: references,
      properties: [],
    };
    setProp(map, "nome", options.name);
    if (options.music) setProp(map, "musica", options.music);
    setProp(map, "sfondo_lotta", options.background);
    const doc: MapDoc = { path, id: options.id, map, dirty: true, undo: [], redo: [] };
    if (options.fill) {
      const gid = this.gidOf(doc, options.fill) ?? 0;
      map.layers[0]!.data!.fill(gid);
    }
    this.docs.set(path, doc);
    if (!this.data.mappe.includes(path)) {
      this.data.mappe.push(path);
      this.gameDirty = true;
    }
    this.newMapOpen = false;
    this.open(path);
    this.say(`Mappa “${options.id}” creata. Ricorda di salvare (Ctrl+S).`);
  }

  addToGame(path: string) {
    if (this.data.mappe.includes(path)) return;
    this.data.mappe.push(path);
    this.gameDirty = true;
    this.changed();
  }

  // ———————————————————————————————————————————— Mappa dallo schizzo (studio AI)

  /** Il tileset più adatto al generatore: tra quelli della mappa se ce n'è uno, altrimenti tra tutti. */
  private terrainTileset(doc?: MapDoc) {
    const best = (paths: string[]) => paths
      .filter((path) => this.tilesets.get(path)?.data.image)
      .map((path) => {
        const catalog = readCatalog(this.tilesets.get(path)!.data);
        return { path, catalog, score: catalogScore(catalog) };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)[0];
    return (doc && best(this.tilesetsOf(doc).map((tileset) => tileset.key))) || best([...this.tilesets.keys()]);
  }

  /** Aggiunge il riferimento al tileset se la mappa non lo usa ancora; restituisce il suo firstgid. */
  private ensureTileset(doc: MapDoc, path: string) {
    const existing = doc.map.tilesets.find((item) => item.source && joinPath(doc.path, item.source) === path);
    if (existing) return existing.firstgid;
    const next = Math.max(1, ...doc.map.tilesets.map((item) => {
      const source = item.source ? this.tilesets.get(joinPath(doc.path, item.source))?.data : undefined;
      return item.firstgid + (source?.tilecount ?? item.tilecount ?? 1);
    }));
    const firstgid = Math.ceil(next / 500) * 500 + 1;
    doc.map.tilesets.push({ firstgid, source: relativePath(doc.path, path) });
    return firstgid;
  }

  private addTileLayer(doc: MapDoc, name: string, before?: TiledLayer) {
    const layer: TiledLayer = {
      id: doc.map.nextlayerid++, name, type: "tilelayer", x: 0, y: 0, width: doc.map.width, height: doc.map.height,
      opacity: 1, visible: true, data: new Array(doc.map.width * doc.map.height).fill(0),
    };
    const index = before ? doc.map.layers.indexOf(before) : -1;
    if (index >= 0) doc.map.layers.splice(index, 0, layer);
    else doc.map.layers.push(layer);
    return layer;
  }

  /**
   * Trasforma lo schizzo in una mappa: nuova (`tiled/<id>.tmj`, aggiunta a gioco.json) o sulla mappa aperta,
   * dove cambiano solo le celle disegnate. Restituisce l'esito da mostrare all'utente.
   */
  generateFromSketch(grid: SketchGrid, target: { mode: "nuova"; id: string; name: string } | { mode: "aperta" }): { ok: boolean; message: string } {
    const fail = (message: string) => ({ ok: false, message });
    if (!grid.width || !grid.height) return fail("Il disegno è più piccolo di una cella.");
    let doc = target.mode === "aperta" ? this.current : undefined;
    if (target.mode === "aperta" && !doc) return fail("Non c'è nessuna mappa aperta.");
    const chosen = this.terrainTileset(doc);
    if (!chosen) return fail("Nessun tileset ha i tile che servono al generatore (Elemento prato-N, fiume-…, sentiero-…, come limelume.tsj).");

    if (target.mode === "nuova") {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(target.id)) return fail("L'id della mappa può avere solo lettere minuscole, numeri e trattini.");
      if (grid.width > 256 || grid.height > 256) return fail(`Il disegno vale ${grid.width}×${grid.height} celle: il massimo è 256×256.`);
      if (this.docById(target.id) || this.docs.has(`tiled/${target.id}.tmj`)) return fail(`Esiste già una mappa «${target.id}».`);
      // Per gli sprite degli eventi servono i tileset a immagini di una mappa che usa lo stesso tileset.
      const usesTerrain = (item: MapDoc) => this.tilesetsOf(item).some((tileset) => tileset.key === chosen.path);
      const model = this.current && usesTerrain(this.current) ? this.current : [...this.docs.values()].find(usesTerrain);
      const sprites = model ? this.tilesetsOf(model).filter((tileset) => !tileset.image).map((tileset) => tileset.key) : [];
      this.createMap({
        id: target.id, name: target.name, width: grid.width, height: grid.height, tilesets: [chosen.path, ...sprites],
        music: model ? getString(model.map, "musica") : "", background: model ? getString(model.map, "sfondo_lotta", "prato") : "prato",
      });
      doc = this.docs.get(`tiled/${target.id}.tmj`);
      if (!doc) return fail(this.status);
    } else if (grid.width !== doc!.map.width || grid.height !== doc!.map.height) {
      return fail(`Il disegno vale ${grid.width}×${grid.height} celle, la mappa ${doc!.map.width}×${doc!.map.height}: usa la griglia da 16×16.`);
    } else {
      this.snapshot(doc);
    }
    const map = doc!.map;
    const firstgid = this.ensureTileset(doc!, chosen.path);

    const under = this.tileLayers(doc!).filter((layer) => layerRole(layer) === "sotto");
    const below = under[0] ?? this.addTileLayer(doc!, "Terreno", this.eventLayer(doc!));
    const details = under[1] ?? this.addTileLayer(doc!, "Dettagli", doc!.map.layers[doc!.map.layers.indexOf(below) + 1]);
    const above = this.tileLayers(doc!).find((layer) => layerRole(layer) === "sopra") ?? this.addTileLayer(doc!, "Chiome e tetti", this.collisionLayer(doc!));
    const collision = this.collisionLayer(doc!, true)!;

    const elementAt = (layer: TiledLayer, index: number) => getString(this.tileData(this.cellOf(doc!, layer.data![index] ?? 0)), "Elemento");
    const existing = target.mode === "aperta"
      ? (x: number, y: number) => {
        const index = y * map.width + x;
        return kindOfElement(elementAt(details, index).startsWith("ponte") ? "ponte" : elementAt(below, index));
      }
      : undefined;
    const result = generateMap(grid, chosen.catalog, { existing });

    const blocking = this.collisionGid(doc!);
    const gid = (id: number | null) => (id === null ? 0 : firstgid + id);
    result.touched.forEach((touched, index) => {
      if (!touched) return;
      below.data![index] = gid(result.below[index]!);
      details.data![index] = gid(result.details[index]!);
      above.data![index] = gid(result.above[index]!);
      collision.data![index] = result.collision[index] ? blocking : 0;
    });
    const names = new Set(this.objects(doc).map((object) => object.name));
    let entrance = 1;
    for (const event of result.events) {
      let name: string | undefined;
      if (event.type === "spawn") {
        while (names.has(`ingresso-${entrance}`)) entrance++;
        name = `ingresso-${entrance}`;
        names.add(name);
      }
      this.createEvent(doc!, event.type, event.x, event.y, name);
    }
    this.touch(doc);

    const { alberi, case: houses, ponti, eventi } = result.counts;
    const parts = [alberi && `${alberi} alberi`, houses && `${houses} case`, ponti && `${ponti} celle di ponte`, eventi && `${eventi} eventi`].filter(Boolean);
    const message = `${target.mode === "nuova" ? `Mappa «${doc!.id}» creata` : `Mappa «${doc!.id}» modificata`} dal disegno`
      + `${parts.length ? `: ${parts.join(", ")}` : ""}. Controlla e salva (Ctrl+S).`
      + (result.warnings.length ? ` Attenzione: ${result.warnings.join(" ")}` : "");
    this.say(message);
    return { ok: true, message };
  }

  // ———————————————————————————————————————————— Salvataggio

  get dirtyCount() {
    return [...this.docs.values()].filter((doc) => doc.dirty).length
      + [...this.tilesets.values()].filter((doc) => doc.dirty).length + (this.gameDirty ? 1 : 0);
  }

  private async write(path: string, value: unknown) {
    const response = await fetch(withWorld(new URL(`file?path=${encodeURIComponent(path)}`, API)), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: `${JSON.stringify(value, null, 2)}\n`,
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({})) as { errore?: string };
      throw new Error(detail.errore ?? `Errore ${response.status} salvando ${path}`);
    }
  }

  async saveAll() {
    const saved: string[] = [];
    try {
      for (const doc of this.docs.values()) {
        if (!doc.dirty) continue;
        await this.write(doc.path, doc.map);
        doc.dirty = false;
        saved.push(doc.id);
      }
      for (const doc of this.tilesets.values()) {
        if (!doc.dirty) continue;
        await this.write(doc.path, doc.data);
        doc.dirty = false;
        saved.push(doc.path.split("/").pop()!);
      }
      if (this.gameDirty) {
        await this.write("gioco.json", this.data);
        this.gameDirty = false;
        saved.push("gioco.json");
      }
      this.say(saved.length ? `Salvato: ${saved.join(", ")}.` : "Nessuna modifica da salvare.");
    } catch (error) {
      this.say(`Salvataggio non riuscito: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export const store = new EditorStore();

export function useStore() {
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}

/** Converte una cella in testo leggibile (per la barra di stato). */
export function describeCell(cell: StampCell) {
  if (!cell) return "vuota";
  const tile = store.tileData(cell);
  const element = getString(tile, "Elemento");
  const behavior = tileBehavior(tile);
  return `${cell.tileset.split("/").pop()} #${cell.id}${element ? ` ${element}` : ""}${behavior ? ` [${behavior}]` : ""}`;
}
