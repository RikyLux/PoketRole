import { z } from "zod";

export const TILE_SIZE = 16;
export const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/).max(100);
const name = z.string().trim().min(1);
export const point = z.object({ x: z.int().nonnegative(), y: z.int().nonnegative() });
export const direction = z.enum(["up", "down", "left", "right"]);
export const spawn = point.extend({ id });
export const warp = point.extend({ id, toMap: id, toWarp: id, elevation: z.int().min(0).max(15) });
export const connection = z.object({ direction, offset: z.int(), toMap: id });
export const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("dialogue"), dialogueId: id }),
  z.object({ type: z.literal("give-item"), itemId: id }),
  z.object({ type: z.literal("encounter"), encounterId: id }),
]);
export const event = point.extend({
  id,
  kind: z.enum(["npc", "item", "encounter", "trigger"]),
  on: z.enum(["interact", "enter"]),
  spriteId: id.optional(),
  actions: z.array(action).min(1),
});
export const content = z.object({
  dialogues: z.array(z.object({ id, lines: z.array(name).min(1) })).default([]),
  items: z.array(z.object({ id, name, spriteId: id.optional() })).default([]),
  encounters: z.array(z.object({ id, name, spriteId: id.optional() })).default([]),
});
const cell = z.object({
  metatile: z.int().min(0).max(1023),
  collision: z.int().min(0).max(3),
  elevation: z.int().min(0).max(15),
  behavior: z.int().min(0).max(255),
});
export const mapData = z.object({
  id,
  name,
  width: z.int().positive(),
  height: z.int().positive(),
  border: z.object({ width: z.int().positive(), height: z.int().positive(), cells: z.array(cell) }),
  cells: z.array(cell),
  spawns: z.array(spawn),
  warps: z.array(warp),
  connections: z.array(connection),
  events: z.array(event),
  sourceEvents: z.array(point.extend({
    id,
    group: z.enum(["object_events", "coord_events", "bg_events"]),
    data: z.record(z.string(), z.unknown()),
  })),
  sourceConnections: z.array(z.object({ direction: z.string(), offset: z.int(), map: id })),
  animations: z.array(z.object({
    index: z.int().positive(),
    frames: z.array(z.object({ tileid: z.int().nonnegative(), duration: z.int().positive() })).min(2),
  })).default([]),
}).superRefine((map, ctx) => {
  for (const [path, { width, height, cells }] of [["cells", map], ["border", map.border]] as const) {
    if (cells.length !== width * height) {
      ctx.addIssue({ code: "custom", path: [path], message: "Il numero di celle non corrisponde alle dimensioni." });
    }
  }
});
export const manifest = z.object({
  schemaVersion: z.literal(1),
  id,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  tileSize: z.literal(TILE_SIZE),
  entry: z.object({ mapId: id, spawnId: id, spriteId: id }),
  maps: z.array(z.object({ id, map: name, data: name, atlas: name })).min(1),
  sprites: z.object({ atlas: name, frames: name }),
  content: name,
});

export type Point = z.infer<typeof point>;
export type Direction = z.infer<typeof direction>;
export type Connection = z.infer<typeof connection>;
export type Event = z.infer<typeof event>;
export type MapData = z.infer<typeof mapData>;
export type Manifest = z.infer<typeof manifest>;
export type Content = z.infer<typeof content>;
