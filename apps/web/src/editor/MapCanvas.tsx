import { FACING_ROW, spriteFrame } from "../shared/animation.ts";
import { useEffect, useRef, useState } from "react";
import {
  FLIP_MASK, TILE, getProp, getString, joinPath, layerRole, objectCell, readBorder, readConnections, tileBehavior, parseDirection,
  type TiledObject,
} from "../shared/tiled.ts";
import { drawTile, tilesetFor } from "../game/world.ts";
import { store, useStore, type MapDoc, type Rect } from "./store.ts";

/** Margine (in tile) attorno alla mappa: circa mezzo schermo del gioco. */
export const MARGIN_X = 7;
export const MARGIN_Y = 5;

export const EVENT_STYLE: Record<string, { color: string; letter: string; label: string }> = {
  npc: { color: "#3c8ee0", letter: "P", label: "Personaggio" },
  allenatore: { color: "#e0553c", letter: "A", label: "Allenatore" },
  creatura: { color: "#9b5de5", letter: "C", label: "Creatura statica" },
  oggetto: { color: "#e8b730", letter: "O", label: "Oggetto (sfera)" },
  nascosto: { color: "#b08d57", letter: "?", label: "Oggetto nascosto" },
  cartello: { color: "#c07a3a", letter: "T", label: "Cartello" },
  trigger: { color: "#2fbf71", letter: "!", label: "Trigger (al passaggio)" },
  warp: { color: "#e04fb0", letter: "W", label: "Porta / warp" },
  spawn: { color: "#f2f2f2", letter: "S", label: "Punto di arrivo" },
};

export function eventStyle(type: string) {
  return EVENT_STYLE[type] ?? { color: "#888", letter: "E", label: type || "evento" };
}

function drawLayers(context: CanvasRenderingContext2D, doc: MapDoc, ox: number, oy: number, time: number, clip?: Rect, onlyVisible = true) {
  const tilesets = store.tilesetsOf(doc);
  const { width, height } = doc.map;
  for (const layer of store.tileLayers(doc)) {
    if (layerRole(layer) === "collisioni") continue;
    if (onlyVisible && (store.hidden.has(layer.id) && doc === store.current)) continue;
    if (layer.visible === false && doc !== store.current) continue;
    const data = layer.data!;
    context.globalAlpha = layer.opacity ?? 1;
    const x0 = clip ? Math.max(0, clip.x) : 0;
    const y0 = clip ? Math.max(0, clip.y) : 0;
    const x1 = clip ? Math.min(width, clip.x + clip.w) : width;
    const y1 = clip ? Math.min(height, clip.y + clip.h) : height;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const gid = data[y * width + x]!;
        if (gid) drawTile(context, tilesets, gid, (ox + x) * TILE, (oy + y) * TILE, time);
      }
    }
  }
  context.globalAlpha = 1;
}

function drawEvent(context: CanvasRenderingContext2D, doc: MapDoc, object: TiledObject, x: number, y: number, alpha: number, time: number) {
  const style = eventStyle(object.type);
  const px = x * TILE;
  const py = y * TILE;
  context.globalAlpha = alpha;
  let drawn = false;
  const gid = object.gid ? object.gid & FLIP_MASK : 0;
  const tilesets = store.tilesetsOf(doc);
  const tileset = gid ? tilesetFor(tilesets, gid) : undefined;
  const tile = tileset?.tiles.get(gid - tileset.firstgid);
  const spriteId = getString(object, "sprite") || getString(tile, "ID") || getString(tile, "sprite");
  const sprite = spriteId ? store.data.sprite?.[spriteId] : undefined;
  const picture = sprite ? store.pictures.get(sprite.immagine) : undefined;
  if (sprite && picture) {
    const row = FACING_ROW[parseDirection(getProp(object, "direzione"), "giu")];
    const frame = spriteFrame(sprite, picture, time, row);
    if (frame) {
      const { x, y, w, h } = frame;
      context.drawImage(picture, x, y, w, h, px + Math.floor((TILE - w) / 2), py + TILE - h, w, h);
      drawn = true;
    }
  }
  if (!drawn && tileset && object.gid) {
    drawTile(context, tilesets, object.gid, px, py, time);
    drawn = true;
  }
  if (!drawn) {
    context.fillStyle = style.color;
    context.globalAlpha = alpha * 0.55;
    context.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    context.globalAlpha = alpha;
    context.strokeStyle = style.color;
    context.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }
  // etichetta del tipo in un angolo
  context.fillStyle = style.color;
  context.fillRect(px, py, 7, 7);
  context.fillStyle = object.type === "spawn" ? "#222" : "#fff";
  context.font = "bold 7px monospace";
  context.textBaseline = "top";
  context.fillText(style.letter, px + 1, py);
  context.globalAlpha = 1;
}

const BEHAVIOR_COLOR: Record<string, string> = {
  "erba-alta": "rgba(60, 200, 80, 0.45)",
  acqua: "rgba(60, 120, 240, 0.5)",
  porta: "rgba(240, 80, 200, 0.5)",
  "tappeto-uscita": "rgba(240, 80, 200, 0.5)",
};

function drawCollision(context: CanvasRenderingContext2D, doc: MapDoc, ox: number, oy: number) {
  const { width, height } = doc.map;
  const layer = store.collisionLayer(doc);
  const tilesets = store.tilesetsOf(doc);
  const tileLayers = store.tileLayers(doc).filter((item) => layerRole(item) === "sotto" || layerRole(item) === "sopra");
  context.font = "bold 9px monospace";
  context.textBaseline = "middle";
  context.textAlign = "center";
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const px = (ox + x) * TILE;
      const py = (oy + y) * TILE;
      let behavior = "";
      let tileBlocks = false;
      for (const item of tileLayers) {
        const gid = (item.data![index] ?? 0) & FLIP_MASK;
        if (!gid) continue;
        const tileset = tilesetFor(tilesets, gid);
        const tile = tileset?.tiles.get(gid - tileset.firstgid);
        behavior = tileBehavior(tile) || behavior;
        if (getProp(tile, "collisione") === true) tileBlocks = true;
      }
      if (layer?.data?.[index]) {
        context.fillStyle = "rgba(230, 40, 40, 0.5)";
        context.fillRect(px, py, TILE, TILE);
        context.strokeStyle = "rgba(255, 210, 210, 0.7)";
        context.beginPath();
        context.moveTo(px + 3, py + 3);
        context.lineTo(px + 13, py + 13);
        context.moveTo(px + 13, py + 3);
        context.lineTo(px + 3, py + 13);
        context.stroke();
      } else if (tileBlocks) {
        context.fillStyle = "rgba(230, 120, 40, 0.45)";
        context.fillRect(px, py, TILE, TILE);
      }
      if (behavior) {
        const color = BEHAVIOR_COLOR[behavior];
        if (color) {
          context.fillStyle = color;
          context.fillRect(px + 4, py + 4, 8, 8);
        } else if (behavior.startsWith("sporgenza-")) {
          const arrow = { giu: "↓", sinistra: "←", destra: "→" }[behavior.slice(10)] ?? "▾";
          context.fillStyle = "#fff";
          context.fillText(arrow, px + 8, py + 8);
        }
      }
    }
  }
  context.textAlign = "start";
}

export function renderMap(context: CanvasRenderingContext2D, doc: MapDoc, time: number, overlay: {
  hover?: { x: number; y: number };
  picking?: Rect;
}) {
  const { width, height } = doc.map;
  const W = width + MARGIN_X * 2;
  const H = height + MARGIN_Y * 2;
  context.imageSmoothingEnabled = false;
  context.fillStyle = "#15171c";
  context.fillRect(0, 0, W * TILE, H * TILE);

  // — dintorni: bordo ripetuto e mappe collegate
  const border = readBorder(doc.map);
  if (border) {
    const tilesets = store.tilesetsOf(doc);
    for (let y = -MARGIN_Y; y < height + MARGIN_Y; y++) {
      for (let x = -MARGIN_X; x < width + MARGIN_X; x++) {
        if (x >= 0 && y >= 0 && x < width && y < height) continue;
        const bx = border.x + (((x % border.w) + border.w) % border.w);
        const by = border.y + (((y % border.h) + border.h) % border.h);
        for (const layer of store.tileLayers(doc)) {
          if (layerRole(layer) === "collisioni") continue;
          const gid = layer.data![by * width + bx];
          if (gid) drawTile(context, tilesets, gid, (x + MARGIN_X) * TILE, (y + MARGIN_Y) * TILE, time);
        }
      }
    }
  }
  for (const connection of readConnections(doc.map)) {
    const other = store.docById(connection.mappa);
    if (!other) continue;
    let ox = 0, oy = 0;
    switch (connection.direzione) {
      case "su": ox = connection.offset; oy = -other.map.height; break;
      case "giu": ox = connection.offset; oy = height; break;
      case "sinistra": ox = -other.map.width; oy = connection.offset; break;
      case "destra": ox = width; oy = connection.offset; break;
    }
    // area visibile dell'altra mappa, in coordinate dell'altra mappa
    const clip = { x: -MARGIN_X - ox, y: -MARGIN_Y - oy, w: W, h: H };
    context.save();
    context.beginPath();
    context.rect(0, 0, W * TILE, H * TILE);
    context.rect(MARGIN_X * TILE, MARGIN_Y * TILE, width * TILE, height * TILE);
    context.clip("evenodd");
    context.fillStyle = "#000";
    context.fillRect((ox + MARGIN_X) * TILE, (oy + MARGIN_Y) * TILE, other.map.width * TILE, other.map.height * TILE);
    drawLayers(context, other, ox + MARGIN_X, oy + MARGIN_Y, time, clip, false);
    context.strokeStyle = "rgba(120, 200, 255, 0.9)";
    context.setLineDash([4, 3]);
    context.strokeRect((ox + MARGIN_X) * TILE + 0.5, (oy + MARGIN_Y) * TILE + 0.5, other.map.width * TILE - 1, other.map.height * TILE - 1);
    context.setLineDash([]);
    context.restore();
  }
  // velo scuro sui dintorni
  context.fillStyle = "rgba(10, 12, 20, 0.5)";
  context.fillRect(0, 0, W * TILE, MARGIN_Y * TILE);
  context.fillRect(0, (MARGIN_Y + height) * TILE, W * TILE, MARGIN_Y * TILE);
  context.fillRect(0, MARGIN_Y * TILE, MARGIN_X * TILE, height * TILE);
  context.fillRect((MARGIN_X + width) * TILE, MARGIN_Y * TILE, MARGIN_X * TILE, height * TILE);

  // — la mappa
  context.fillStyle = doc.map.backgroundcolor ?? "#000";
  context.fillRect(MARGIN_X * TILE, MARGIN_Y * TILE, width * TILE, height * TILE);
  drawLayers(context, doc, MARGIN_X, MARGIN_Y, time);

  if (store.tab === "collisioni" || store.showCollision) drawCollision(context, doc, MARGIN_X, MARGIN_Y);

  // — eventi
  if (store.showEvents || store.tab === "eventi") {
    const alpha = store.tab === "eventi" ? 1 : 0.7;
    for (const object of store.objects(doc)) {
      const cell = objectCell(object);
      drawEvent(context, doc, object, cell.x + MARGIN_X, cell.y + MARGIN_Y, alpha, time);
    }
    const selected = store.selected();
    if (selected && store.tab === "eventi") {
      const cell = objectCell(selected);
      context.strokeStyle = "#ffe14d";
      context.lineWidth = 2;
      context.strokeRect((cell.x + MARGIN_X) * TILE + 1, (cell.y + MARGIN_Y) * TILE + 1, TILE - 2, TILE - 2);
      context.lineWidth = 1;
      // collegamento visivo per warp e linea di vista degli allenatori
      if (selected.type === "allenatore") {
        const range = Number(getProp(selected, "vista") ?? 3);
        const direction = String(getProp(selected, "direzione") ?? "giu");
        const d = { su: [0, -1], giu: [0, 1], sinistra: [-1, 0], destra: [1, 0] }[direction] ?? [0, 1];
        context.fillStyle = "rgba(255, 225, 77, 0.25)";
        for (let i = 1; i <= range; i++) context.fillRect((cell.x + d[0]! * i + MARGIN_X) * TILE, (cell.y + d[1]! * i + MARGIN_Y) * TILE, TILE, TILE);
      }
    }
  }

  // — griglia
  if (store.grid) {
    context.strokeStyle = "rgba(0, 0, 0, 0.18)";
    context.beginPath();
    for (let x = 0; x <= width; x++) {
      context.moveTo((x + MARGIN_X) * TILE + 0.5, MARGIN_Y * TILE);
      context.lineTo((x + MARGIN_X) * TILE + 0.5, (MARGIN_Y + height) * TILE);
    }
    for (let y = 0; y <= height; y++) {
      context.moveTo(MARGIN_X * TILE, (y + MARGIN_Y) * TILE + 0.5);
      context.lineTo((MARGIN_X + width) * TILE, (y + MARGIN_Y) * TILE + 0.5);
    }
    context.stroke();
  }

  // contorno della mappa e del bordo
  context.strokeStyle = "rgba(255, 255, 255, 0.35)";
  context.strokeRect(MARGIN_X * TILE - 0.5, MARGIN_Y * TILE - 0.5, width * TILE + 1, height * TILE + 1);
  if (border && store.tab === "intestazione") {
    context.strokeStyle = "#4de1ff";
    context.setLineDash([3, 2]);
    context.strokeRect((border.x + MARGIN_X) * TILE + 0.5, (border.y + MARGIN_Y) * TILE + 0.5, border.w * TILE - 1, border.h * TILE - 1);
    context.setLineDash([]);
  }

  // — anteprima dello strumento
  const hover = overlay.hover;
  if (overlay.picking) {
    const rect = overlay.picking;
    context.strokeStyle = "#4de1ff";
    context.lineWidth = 2;
    context.strokeRect((rect.x + MARGIN_X) * TILE + 1, (rect.y + MARGIN_Y) * TILE + 1, rect.w * TILE - 2, rect.h * TILE - 2);
    context.lineWidth = 1;
  } else if (hover && (store.tab === "mappa" || store.tab === "collisioni")) {
    const px = (hover.x + MARGIN_X) * TILE;
    const py = (hover.y + MARGIN_Y) * TILE;
    if (store.tab === "mappa" && store.tool === "pennello") {
      const stamp = store.stamp;
      context.globalAlpha = 0.6;
      const tilesets = store.tilesetsOf(doc);
      stamp.cells.forEach((cell, index) => {
        const gid = store.gidOf(doc, cell);
        if (gid) drawTile(context, tilesets, gid, px + (index % stamp.w) * TILE, py + Math.floor(index / stamp.w) * TILE, time);
      });
      context.globalAlpha = 1;
      context.strokeStyle = "#fff";
      context.strokeRect(px + 0.5, py + 0.5, stamp.w * TILE - 1, stamp.h * TILE - 1);
    } else {
      context.strokeStyle = store.tool === "gomma" ? "#ff6b6b" : "#fff";
      context.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    }
  } else if (hover && store.tab === "eventi") {
    context.strokeStyle = "rgba(255, 255, 255, 0.6)";
    context.strokeRect((hover.x + MARGIN_X) * TILE + 0.5, (hover.y + MARGIN_Y) * TILE + 0.5, TILE - 1, TILE - 1);
  }
  if (store.tab === "eventi" && store.cursorCell && !store.selected()) {
    const { x, y } = store.cursorCell;
    context.strokeStyle = "#ffe14d";
    context.setLineDash([2, 2]);
    context.strokeRect((x + MARGIN_X) * TILE + 0.5, (y + MARGIN_Y) * TILE + 0.5, TILE - 1, TILE - 1);
    context.setLineDash([]);
  }
}

type Drag =
  | { kind: "paint"; erase: boolean; changed: boolean; last: string }
  | { kind: "pick"; start: { x: number; y: number }; rect: Rect }
  | { kind: "event"; object: TiledObject; moved: boolean; from: { x: number; y: number } };

export function MapCanvas() {
  const editor = useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | undefined>(undefined);
  const [hover, setHover] = useState<{ x: number; y: number } | undefined>();
  const [picking, setPicking] = useState<Rect | undefined>();
  const doc = editor.current;

  // ridisegno: a ogni modifica e periodicamente (tile animate)
  useEffect(() => {
    const draw = () => {
      const element = canvas.current;
      const current = store.current;
      if (!element || !current) return;
      const w = (current.map.width + MARGIN_X * 2) * TILE;
      const h = (current.map.height + MARGIN_Y * 2) * TILE;
      if (element.width !== w || element.height !== h) {
        element.width = w;
        element.height = h;
      }
      renderMap(element.getContext("2d")!, current, performance.now(), { hover, picking });
    };
    draw();
    const timer = window.setInterval(draw, 120);
    return () => window.clearInterval(timer);
  }, [editor.version, hover, picking, doc]);

  if (!doc) return <div className="vuoto">Nessuna mappa aperta.</div>;

  const cellFromEvent = (event: React.MouseEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    const scale = rect.width / canvas.current!.width;
    return {
      x: Math.floor((event.clientX - rect.left) / scale / TILE) - MARGIN_X,
      y: Math.floor((event.clientY - rect.top) / scale / TILE) - MARGIN_Y,
    };
  };
  const inside = (cell: { x: number; y: number }) => cell.x >= 0 && cell.y >= 0 && cell.x < doc.map.width && cell.y < doc.map.height;
  const rectOf = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1,
  });

  const onDown = (event: React.MouseEvent) => {
    event.preventDefault();
    const cell = cellFromEvent(event);
    const tab = store.tab;
    if (tab === "mappa" || tab === "collisioni" || tab === "intestazione") {
      if (event.button === 2 && tab !== "collisioni") {
        const rect = rectOf(cell, cell);
        drag.current = { kind: "pick", start: cell, rect };
        setPicking(rect);
        return;
      }
      if (tab === "intestazione") return;
      if (event.button !== 0 && event.button !== 2) return;
      const erase = event.button === 2 || store.tool === "gomma";
      if (store.tool === "secchiello" && !erase) {
        store.fill(cell.x, cell.y);
        return;
      }
      if (store.tool === "contagocce" && tab === "mappa") {
        store.pick(rectOf(cell, cell));
        store.tool = "pennello";
        store.changed();
        return;
      }
      store.snapshot();
      const changed = store.paint(cell.x, cell.y, erase);
      drag.current = { kind: "paint", erase, changed, last: `${cell.x},${cell.y}` };
      if (changed) store.changed();
      return;
    }
    if (tab === "eventi" && event.button === 0) {
      const object = store.objectAt(cell.x, cell.y);
      if (object) {
        store.selectedEvent = object.id;
        drag.current = { kind: "event", object, moved: false, from: cell };
      } else {
        store.selectedEvent = undefined;
        store.cursorCell = inside(cell) ? cell : undefined;
      }
      store.changed();
    }
  };

  const onMove = (event: React.MouseEvent) => {
    const cell = cellFromEvent(event);
    if (!hover || hover.x !== cell.x || hover.y !== cell.y) {
      setHover(cell);
      store.cursorCell = store.tab === "eventi" ? store.cursorCell : cell;
      hoverListeners.forEach((listener) => listener(cell));
    }
    const current = drag.current;
    if (!current) return;
    if (current.kind === "pick") {
      current.rect = rectOf(current.start, cell);
      setPicking(current.rect);
    } else if (current.kind === "paint") {
      const key = `${cell.x},${cell.y}`;
      if (key === current.last) return;
      current.last = key;
      if (store.paint(cell.x, cell.y, current.erase)) {
        current.changed = true;
        store.changed();
      }
    } else if (current.kind === "event") {
      if (!inside(cell)) return;
      const now = objectCell(current.object);
      if (now.x === cell.x && now.y === cell.y) return;
      if (!current.moved) {
        store.snapshot();
        current.moved = true;
        // dopo lo snapshot l'oggetto va ritrovato (gli eventi sono gli stessi riferimenti)
      }
      store.moveEvent(current.object, cell.x, cell.y);
      store.touch();
    }
  };

  const onUp = () => {
    const current = drag.current;
    drag.current = undefined;
    if (!current) return;
    if (current.kind === "pick") {
      setPicking(undefined);
      store.pick(current.rect);
      if (store.tab === "intestazione") store.say(`Selezione ${current.rect.w}×${current.rect.h} in (${current.rect.x}, ${current.rect.y}).`);
    } else if (current.kind === "paint") {
      if (current.changed) store.touch();
      else store.current?.undo.pop();
    }
  };

  const onDouble = (event: React.MouseEvent) => {
    const cell = cellFromEvent(event);
    if (inside(cell)) {
      // doppio clic su un warp: apri la destinazione e seleziona il punto di arrivo
      const object = store.tab === "eventi" ? store.objectAt(cell.x, cell.y) : undefined;
      const target = object?.type === "warp" ? store.docById(getString(object, "mappa")) : undefined;
      if (!target) return;
      const arrival = getString(object, "arrivo");
      store.open(target.path);
      const landing = store.objects(target).find((item) => item.name === arrival)
        ?? store.objects(target).find((item) => item.type === "spawn" || item.type === "warp");
      store.selectedEvent = landing?.id;
      store.changed();
      return;
    }
    // doppio clic su una mappa collegata: aprila
    for (const connection of readConnections(doc.map)) {
      const other = store.docById(connection.mappa);
      if (!other) continue;
      const beyond = connection.direzione === "su" ? cell.y < 0 : connection.direzione === "giu" ? cell.y >= doc.map.height
        : connection.direzione === "sinistra" ? cell.x < 0 : cell.x >= doc.map.width;
      if (beyond) {
        store.open(other.path);
        return;
      }
    }
  };

  const onWheel = (event: React.WheelEvent) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    store.zoom = Math.max(1, Math.min(6, store.zoom + (event.deltaY < 0 ? 1 : -1)));
    store.changed();
  };

  const cursor = store.tab === "eventi" ? "default" : store.tab === "intestazione" ? "crosshair"
    : store.tool === "contagocce" ? "copy" : store.tool === "secchiello" ? "cell" : "crosshair";
  const w = (doc.map.width + MARGIN_X * 2) * TILE;
  const h = (doc.map.height + MARGIN_Y * 2) * TILE;
  return (
    <canvas
      ref={canvas}
      className="mappa"
      style={{ width: w * editor.zoom, height: h * editor.zoom, cursor }}
      onMouseDown={onDown}
      onMouseMove={onMove}
      onMouseUp={onUp}
      onMouseLeave={() => {
        onUp();
        setHover(undefined);
      }}
      onDoubleClick={onDouble}
      onWheel={onWheel}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}

/** Chi vuole sapere su quale cella si trova il mouse (barra di stato) senza ridisegnare tutto. */
export const hoverListeners = new Set<(cell: { x: number; y: number }) => void>();

export function tilesetLabel(path: string, name?: string) {
  return name?.trim() || path.split("/").pop()!.replace(/\.tsj$/i, "");
}

export function resolveTileset(docPath: string, source: string) {
  return joinPath(docPath, source);
}
