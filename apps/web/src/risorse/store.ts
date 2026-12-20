/**
 * Stato della pagina Risorse: file del progetto, tileset, gioco.json e libreria.
 * Le operazioni sui file (caricamento, spostamento, eliminazione, importazione) sono immediate;
 * le modifiche a tileset e gioco.json restano in memoria finché non si salva (Ctrl+S).
 */
import { useSyncExternalStore } from "react";
import type { FrameAnimationData, GameData, SpriteData } from "../shared/data.ts";
import { joinPath, relativePath, type TiledMap, type TiledTile, type TiledTileset } from "../shared/tiled.ts";
import { withWorld } from "../shared/mondo.ts";

export type Tab = "tileset" | "animazioni" | "sprite" | "immagini" | "libreria";
export type Source = "progetto" | "libreria";
export type LibraryFile = { percorso: string; larghezza?: number; altezza?: number };
export type TilesetDoc = { path: string; data: TiledTileset; dirty: boolean };

/** Richiesta di aprire una risorsa in un'altra scheda (es. “crea sprite da questa immagine”). */
export type Focus =
  | { tab: "tileset"; path?: string; tile?: number; nuovoDa?: string }
  | { tab: "animazioni"; tileset?: string; tile?: number; animazione?: string; nuovaDa?: string }
  | { tab: "sprite"; id?: string; nuovoDa?: string }
  | { tab: "immagini" | "libreria"; path?: string };

const API = new URL("api/", document.baseURI);
const UNDO_LIMIT = 100;

export function sourceUrl(source: Source, path: string, version?: number) {
  const url = new URL(`${source}/${path.split("/").map(encodeURIComponent).join("/")}`, document.baseURI);
  if (version) url.searchParams.set("v", String(version));
  // La libreria è condivisa fra i Mondi; i file del progetto appartengono al Mondo attivo.
  if (source === "progetto") withWorld(url);
  return url.href;
}

const images = new Map<string, Promise<HTMLImageElement>>();

/** Carica un'immagine una volta per URL (la versione nell'URL invalida la cache dopo un caricamento). */
export function loadImage(url: string) {
  let promise = images.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Immagine non leggibile: ${url}`));
      image.src = url;
    });
    images.set(url, promise);
    promise.catch(() => images.delete(url));
  }
  return promise;
}

async function request<T = { ok: boolean }>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(withWorld(new URL(path, API)), { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({})) as T & { errore?: string };
  if (!response.ok) throw new Error(data.errore ?? `Errore ${response.status}`);
  return data;
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(sourceUrl("progetto", path), { cache: "no-store" });
  if (!response.ok) throw new Error(`Impossibile leggere ${path} (${response.status}).`);
  return response.json() as Promise<T>;
}

export const isPng = (path: string) => path.toLowerCase().endsWith(".png");
export const baseName = (path: string) => path.split("/").pop() ?? path;
export const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
export const stem = (path: string) => baseName(path).replace(/\.[^.]+$/, "");

/** Converte un nome in un identificatore semplice (minuscole, trattini). */
export function slug(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type Snapshot = { target: string; json: string };

export class AssetStore {
  version = 0;
  private listeners = new Set<() => void>();

  ready = false;
  error = "";
  status = "";
  busy = false;
  root = "";
  files: string[] = [];
  game!: GameData;
  gameDirty = false;
  tilesets = new Map<string, TilesetDoc>();
  maps = new Map<string, TiledMap>();
  library?: { root: string; files: LibraryFile[] };
  /** Versione per immagine, per rileggerla dopo una sostituzione. */
  imageVersion = new Map<string, number>();

  tab: Tab = "tileset";
  focus?: Focus;
  /** Contenuto letto dal disco (JSON normalizzato), per riconoscere le modifiche esterne. */
  private onDisk = new Map<string, string>();
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];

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
      const list = await request<{ radice: string; file: string[] }>("file-list");
      this.root = list.radice;
      this.files = list.file;
      this.game = await readJson<GameData>("gioco.json");
      this.onDisk.set("gioco.json", JSON.stringify(this.game));
      await this.loadDocuments();
      const params = new URLSearchParams(location.search);
      const tab = params.get("scheda") as Tab | null;
      if (tab && ["tileset", "animazioni", "sprite", "immagini", "libreria"].includes(tab)) this.tab = tab;
      const requestedTileset = params.get("tileset");
      if (this.tab === "tileset" && requestedTileset) {
        const doc = this.tilesets.get(requestedTileset)
          ?? [...this.tilesets.values()].find((item) => item.data.name === requestedTileset);
        if (doc) this.focus = { tab: "tileset", path: doc.path };
      }
      this.ready = true;
      this.status = `Progetto “${this.game.nome}”: ${this.tilesets.size} tileset, ${Object.keys(this.game.sprite ?? {}).length} sprite, ${this.files.filter(isPng).length} immagini.`;
    } catch (error) {
      this.error = error instanceof Error
        ? `${error.message}. La pagina Risorse richiede il server locale (npm run play o vite dev).`
        : String(error);
    }
    this.changed();
  }

  private async loadDocuments() {
    for (const path of this.files.filter((file) => file.toLowerCase().endsWith(".tsj"))) {
      if (this.tilesets.get(path)?.dirty) continue;
      try {
        const data = await readJson<TiledTileset>(path);
        this.onDisk.set(path, JSON.stringify(data));
        this.tilesets.set(path, { path, data, dirty: false });
      } catch (error) {
        console.warn(error);
      }
    }
    for (const path of [...this.tilesets.keys()]) if (!this.files.includes(path) && !this.tilesets.get(path)!.dirty) this.tilesets.delete(path);
    this.maps.clear();
    for (const path of this.files.filter((file) => file.toLowerCase().endsWith(".tmj"))) {
      try {
        this.maps.set(path, await readJson<TiledMap>(path));
      } catch (error) {
        console.warn(error);
      }
    }
  }

  async refresh() {
    const list = await request<{ radice: string; file: string[] }>("file-list");
    this.files = list.file;
    await this.loadDocuments();
    this.changed();
  }

  async loadLibrary() {
    if (this.library) return;
    try {
      const data = await request<{ radice: string; file: LibraryFile[] }>("libreria");
      this.library = { root: data.radice, files: data.file };
    } catch (error) {
      this.library = { root: "", files: [] };
      this.say(`Libreria non disponibile: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.changed();
  }

  url(path: string) {
    return sourceUrl("progetto", path, this.imageVersion.get(path));
  }

  open(focus: Focus) {
    this.focus = focus;
    this.tab = focus.tab;
    this.changed();
  }

  setTab(tab: Tab) {
    this.tab = tab;
    this.focus = undefined;
    const url = new URL(location.href);
    url.searchParams.set("scheda", tab);
    history.replaceState(null, "", url);
    this.changed();
  }

  // ———————————————————————————————————————————— Annulla / ripeti

  private serialize(target: string) {
    return target === "gioco.json" ? JSON.stringify(this.game) : JSON.stringify(this.tilesets.get(target)?.data);
  }

  private restore(snapshot: Snapshot) {
    // torna “pulito” se il contenuto coincide di nuovo con quello sul disco
    const dirty = snapshot.json !== this.onDisk.get(snapshot.target);
    if (snapshot.target === "gioco.json") {
      this.game = JSON.parse(snapshot.json) as GameData;
      this.gameDirty = dirty;
    } else {
      const doc = this.tilesets.get(snapshot.target);
      if (doc) {
        doc.data = JSON.parse(snapshot.json) as TiledTileset;
        doc.dirty = dirty || !this.onDisk.has(snapshot.target);
      }
    }
  }

  /** Da chiamare prima di ogni modifica a un tileset (percorso) o a "gioco.json". */
  snapshot(target: string) {
    this.undoStack.push({ target, json: this.serialize(target) });
    if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  undo() {
    const snapshot = this.undoStack.pop();
    if (!snapshot) return this.say("Niente da annullare.");
    this.redoStack.push({ target: snapshot.target, json: this.serialize(snapshot.target) });
    this.restore(snapshot);
    this.say(`Annullata una modifica a ${baseName(snapshot.target)}.`);
  }

  redo() {
    const snapshot = this.redoStack.pop();
    if (!snapshot) return this.say("Niente da ripetere.");
    this.undoStack.push({ target: snapshot.target, json: this.serialize(snapshot.target) });
    this.restore(snapshot);
    this.say(`Ripetuta una modifica a ${baseName(snapshot.target)}.`);
  }

  /** Applica una modifica a un tileset con annulla e segno di “da salvare”. */
  editTileset(path: string, change: (data: TiledTileset) => void) {
    const doc = this.tilesets.get(path);
    if (!doc) return;
    this.snapshot(path);
    change(doc.data);
    doc.dirty = true;
    this.changed();
  }

  editGame(change: (game: GameData) => void) {
    this.snapshot("gioco.json");
    change(this.game);
    this.gameDirty = true;
    this.changed();
  }

  tile(path: string, id: number, create = false): TiledTile | undefined {
    const data = this.tilesets.get(path)?.data;
    if (!data) return undefined;
    let tile = data.tiles?.find((item) => item.id === id);
    if (!tile && create) {
      tile = { id };
      (data.tiles ??= []).push(tile);
      data.tiles.sort((a, b) => a.id - b.id);
    }
    return tile;
  }

  /** Elimina le voci di tile rimaste vuote (nessuna proprietà né animazione). */
  static prune(data: TiledTileset) {
    if (!data.tiles) return;
    data.tiles = data.tiles.filter((tile) => tile.image || tile.properties?.length || tile.animation?.length
      || Object.keys(tile).some((key) => !["id", "properties", "animation"].includes(key)));
    if (!data.tiles.length) delete data.tiles;
  }

  // ———————————————————————————————————————————— Salvataggio

  get dirtyCount() {
    return [...this.tilesets.values()].filter((doc) => doc.dirty).length + (this.gameDirty ? 1 : 0);
  }

  private async writeJson(path: string, value: unknown) {
    await request(`file?path=${encodeURIComponent(path)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: `${JSON.stringify(value, null, 2)}\n`,
    });
  }

  async saveAll() {
    const saved: string[] = [];
    const notes: string[] = [];
    try {
      for (const doc of this.tilesets.values()) {
        if (!doc.dirty) continue;
        const base = this.onDisk.get(doc.path);
        if (base !== undefined) {
          const disk = await readJson<TiledTileset>(doc.path).then(JSON.stringify, () => undefined);
          if (disk !== undefined && disk !== base) {
            notes.push(`${baseName(doc.path)} è cambiato sul disco: non salvato (ricarica la pagina per rileggerlo)`);
            continue;
          }
        }
        await this.writeJson(doc.path, doc.data);
        this.onDisk.set(doc.path, JSON.stringify(doc.data));
        doc.dirty = false;
        saved.push(baseName(doc.path));
        if (!this.files.includes(doc.path)) this.files = [...this.files, doc.path].sort();
      }
      if (this.gameDirty) {
        const base = JSON.parse(this.onDisk.get("gioco.json") ?? "{}") as Record<string, unknown>;
        const disk = await readJson<GameData>("gioco.json");
        let next = this.game;
        if (JSON.stringify(disk) !== JSON.stringify(base)) {
          const conflicts: string[] = [];
          next = merge3(base, this.game as unknown as Record<string, unknown>, disk as unknown as Record<string, unknown>, conflicts) as unknown as GameData;
          notes.push(`gioco.json era cambiato sul disco: unite le modifiche${conflicts.length ? `, tenuta la versione del disco per ${conflicts.join(", ")}` : ""}`);
        }
        await this.writeJson("gioco.json", next);
        this.game = next;
        this.onDisk.set("gioco.json", JSON.stringify(next));
        this.gameDirty = false;
        saved.push("gioco.json");
      }
      const message = saved.length ? `Salvato: ${saved.join(", ")}.` : "Nessuna modifica salvata.";
      this.say([message, ...notes].join(" — "));
      return !notes.some((note) => note.includes("non salvato"));
    } catch (error) {
      this.say(`Salvataggio non riuscito: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  // ———————————————————————————————————————————— File

  private async run<T>(label: string, action: () => Promise<T>): Promise<T | undefined> {
    this.busy = true;
    this.say(`${label}…`);
    try {
      const result = await action();
      return result;
    } catch (error) {
      this.say(`${label} non riuscito: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  bump(path: string) {
    this.imageVersion.set(path, (this.imageVersion.get(path) ?? 0) + 1);
  }

  /** Scrive un PNG nel progetto. Con `overwrite` sostituisce il file esistente (con copia di sicurezza). */
  async upload(path: string, file: Blob, overwrite = false) {
    return this.run(`Caricamento di ${baseName(path)}`, async () => {
      await request(`file?path=${encodeURIComponent(path)}${overwrite ? "&sovrascrivi=1" : ""}`, {
        method: "PUT",
        headers: { "Content-Type": "image/png" },
        body: file,
      });
      this.bump(path);
      if (!this.files.includes(path)) this.files = [...this.files, path].sort();
      this.say(`${overwrite ? "Sostituito" : "Caricato"} ${path}.`);
      return path;
    });
  }

  async remove(path: string) {
    return this.run(`Eliminazione di ${baseName(path)}`, async () => {
      await request(`file?path=${encodeURIComponent(path)}`, { method: "DELETE" });
      this.files = this.files.filter((file) => file !== path);
      this.tilesets.delete(path);
      this.say(`${path} spostato nel cestino (local-data/backup/eliminati).`);
      return true;
    });
  }

  /** Sposta o rinomina un file e aggiorna i riferimenti in tileset, mappe (solo tileset) e gioco.json. */
  async move(from: string, to: string) {
    const moved = await this.run(`Spostamento di ${baseName(from)}`, async () => {
      await request(`sposta?da=${encodeURIComponent(from)}&a=${encodeURIComponent(to)}`, { method: "POST" });
      this.files = [...this.files.filter((file) => file !== from), to].sort();
      return true;
    });
    if (!moved) return false;
    let references = 0;
    if (isPng(from)) {
      for (const doc of this.tilesets.values()) {
        const update = (owner: { image?: string }) => {
          if (owner.image && joinPath(doc.path, owner.image) === from) {
            owner.image = relativePath(doc.path, to);
            references++;
            doc.dirty = true;
          }
        };
        update(doc.data);
        for (const tile of doc.data.tiles ?? []) update(tile);
      }
      const replace = (value: unknown): unknown => {
        if (value === from) {
          references++;
          this.gameDirty = true;
          return to;
        }
        if (Array.isArray(value)) return value.map(replace);
        if (value && typeof value === "object") {
          for (const [key, item] of Object.entries(value)) (value as Record<string, unknown>)[key] = replace(item);
        }
        return value;
      };
      replace(this.game);
    } else {
      const doc = this.tilesets.get(from);
      if (doc) {
        this.tilesets.delete(from);
        doc.path = to;
        for (const owner of [doc.data, ...(doc.data.tiles ?? [])]) {
          if (owner.image) {
            owner.image = relativePath(to, joinPath(from, owner.image));
            doc.dirty = true;
          }
        }
        this.tilesets.set(to, doc);
      }
      const mapsToSave: string[] = [];
      for (const [path, map] of this.maps) {
        for (const reference of map.tilesets) {
          if (reference.source && joinPath(path, reference.source) === from) {
            reference.source = relativePath(path, to);
            references++;
            if (!mapsToSave.includes(path)) mapsToSave.push(path);
          }
        }
      }
      for (const path of mapsToSave) await this.writeJson(path, this.maps.get(path));
    }
    if (this.dirtyCount) await this.saveAll();
    this.say(`Spostato in ${to}${references ? `, aggiornati ${references} riferimenti` : ""}.`);
    return true;
  }

  async importFromLibrary(from: string, to: string) {
    return this.run(`Importazione di ${baseName(from)}`, async () => {
      await request(`importa?da=${encodeURIComponent(from)}&a=${encodeURIComponent(to)}`, { method: "POST" });
      if (!this.files.includes(to)) this.files = [...this.files, to].sort();
      this.bump(to);
      this.say(`Importato ${from} in ${to}.`);
      return to;
    });
  }

  // ———————————————————————————————————————————— Riferimenti

  /** Dove è usato un file del progetto (immagine o tileset). */
  usages(path: string): string[] {
    const found: string[] = [];
    if (isPng(path)) {
      for (const doc of this.tilesets.values()) {
        if (doc.data.image && joinPath(doc.path, doc.data.image) === path) found.push(`tileset ${baseName(doc.path)}`);
        for (const tile of doc.data.tiles ?? []) {
          if (tile.image && joinPath(doc.path, tile.image) === path) found.push(`${baseName(doc.path)} tile #${tile.id}`);
        }
      }
      for (const [id, sprite] of Object.entries(this.game.sprite ?? {})) if (sprite.immagine === path) found.push(`sprite ${id}`);
      for (const [id, animation] of Object.entries(this.game.animazioni ?? {})) if (animation.immagine === path) found.push(`animazione ${id}`);
      for (const [id, species] of Object.entries(this.game.specie ?? {})) {
        for (const key of ["fronte", "retro", "mappa"] as const) if (species[key] === path) found.push(`specie ${id} (${key})`);
      }
      for (const [id, item] of Object.entries(this.game.oggetti ?? {})) if (item.sprite === path) found.push(`oggetto ${id}`);
    } else {
      for (const [mapPath, map] of this.maps) {
        if (map.tilesets.some((reference) => reference.source && joinPath(mapPath, reference.source) === path)) found.push(`mappa ${baseName(mapPath)}`);
      }
    }
    return found;
  }

  /** Insieme di tutte le immagini referenziate (per evidenziare quelle non usate). */
  usedImages() {
    const used = new Set<string>();
    for (const doc of this.tilesets.values()) {
      if (doc.data.image) used.add(joinPath(doc.path, doc.data.image));
      for (const tile of doc.data.tiles ?? []) if (tile.image) used.add(joinPath(doc.path, tile.image));
    }
    const walk = (value: unknown) => {
      if (typeof value === "string" && isPng(value)) used.add(value);
      else if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(this.game);
    return used;
  }

  spriteUsages(id: string) {
    const found: string[] = [];
    if (this.game.giocatore?.sprite === id) found.push("giocatore");
    for (const [path, map] of this.maps) {
      const walk = (layers: TiledMap["layers"]) => {
        for (const layer of layers) {
          if (layer.layers) walk(layer.layers as TiledMap["layers"]);
          for (const object of layer.objects ?? []) {
            if (object.properties?.some((property) => property.name === "sprite" && property.value === id)) found.push(`${baseName(path)}: ${object.name || `#${object.id}`}`);
          }
        }
      };
      walk(map.layers);
    }
    return found;
  }

  // ———————————————————————————————————————————— Sprite e animazioni

  setSprite(id: string, data: SpriteData, previous?: string) {
    this.editGame((game) => {
      game.sprite ??= {};
      if (previous && previous !== id) delete game.sprite[previous];
      game.sprite[id] = data;
    });
  }

  setAnimation(id: string, data: FrameAnimationData, previous?: string) {
    this.editGame((game) => {
      game.animazioni ??= {};
      if (previous && previous !== id) delete game.animazioni[previous];
      game.animazioni[id] = data;
    });
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Unione a tre vie su due livelli (chiave principale, poi voce: es. `sprite.riva`):
 * le voci cambiate solo da noi vincono, quelle cambiate solo sul disco restano,
 * in caso di conflitto resta il disco e la voce finisce in `conflicts`.
 */
export function merge3(base: Record<string, unknown>, mine: Record<string, unknown>, theirs: Record<string, unknown>, conflicts: string[], depth = 0, prefix = "") {
  const out: Record<string, unknown> = { ...theirs };
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    const before = base[key];
    const ours = mine[key];
    const disk = theirs[key];
    if (same(before, ours)) continue;
    if (same(before, disk) || same(ours, disk)) {
      if (ours === undefined) delete out[key];
      else out[key] = ours;
    } else if (depth === 0 && isRecord(before) && isRecord(ours) && isRecord(disk)) {
      out[key] = merge3(before, ours, disk, conflicts, 1, `${key}.`);
    } else {
      conflicts.push(prefix + key);
    }
  }
  return out;
}

export const store = new AssetStore();

export function useStore() {
  useSyncExternalStore(store.subscribe, () => store.version);
  return store;
}

/** Legge le dimensioni di un PNG scelto dall'utente. */
export function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Immagine non leggibile."));
    };
    image.src = url;
  });
}
