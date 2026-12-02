import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { content, event, id, point, spawn } from "@poketrole/map-format";

const file = z.string().min(1);
const size = z.int().min(1).max(256);
const elevation = z.int().min(0).max(15);
const metatileId = z.int().min(0).max(511);
const externalId = z.union([id, z.int().nonnegative()]).transform(String);

export const sourcePackage = z.object({
  schemaVersion: z.literal(1),
  format: z.literal("porymap-emerald"),
  id,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  layouts: file,
  entry: z.object({ mapId: id, spawnId: id, spriteId: id }),
  maps: z.array(z.object({
    file,
    title: z.string().trim().min(1).optional(),
    spawns: z.array(spawn).default([]),
    events: z.array(event).default([]),
  })).min(1),
  tilesets: z.array(z.object({
    id,
    image: file,
    metatiles: file,
    attributes: file,
    palettes: z.record(z.string().regex(/^(?:[0-9]|1[0-2])$/), file),
    animations: z.array(z.object({
      metatile: metatileId,
      frames: z.array(z.object({ metatile: metatileId, duration: z.int().min(1).max(60_000) })).min(2),
    })).default([]),
  })).min(1),
  sprites: z.array(z.object({ id, image: file })).min(1),
  behaviors: z.record(z.string().regex(/^(0|[1-9]\d?|1\d\d|2[0-4]\d|25[0-5])$/), id).default({ "0": "plain" }),
  content: content.default({ dialogues: [], items: [], encounters: [] }),
});

export const layoutsFile = z.object({ layouts: z.array(z.object({
  id,
  width: size,
  height: size,
  border_width: size.default(2),
  border_height: size.default(2),
  primary_tileset: id,
  secondary_tileset: id,
  border_filepath: file,
  blockdata_filepath: file,
})) });

const eventSource = point.extend({
  local_id: externalId.optional(),
  elevation: elevation.default(0),
  script: z.string().optional(),
}).passthrough();
export const sourceMap = z.object({
  id,
  name: z.string().trim().min(1),
  layout: id,
  connections: z.array(z.object({
    direction: z.string(),
    offset: z.int().default(0),
    map: id,
  })).nullish(),
  object_events: z.array(eventSource).default([]),
  coord_events: z.array(eventSource).default([]),
  bg_events: z.array(eventSource).default([]),
  warp_events: z.array(point.extend({
    local_id: externalId.optional(),
    elevation: elevation.default(0),
    dest_map: id,
    dest_warp_id: externalId,
  })).default([]),
});

export interface Diagnostic {
  severity: "error" | "warning";
  path: string;
  id?: string;
  message: string;
}

export class ImportError extends Error {
  readonly diagnostics: Diagnostic[];

  constructor(diagnostics: Diagnostic[]) {
    super(diagnostics.map(({ path, id, message }) => `${path}${id ? ` (${id})` : ""}: ${message}`).join("\n"));
    this.diagnostics = diagnostics;
  }
}

export function fail(path: string, message: string, id?: string): never {
  throw new ImportError([{ severity: "error", path, id, message }]);
}

export function indexById<T extends { id: string }>(entries: T[], path: string): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of entries) {
    if (index.has(entry.id)) fail(path, "ID duplicato.", entry.id);
    index.set(entry.id, entry);
  }
  return index;
}

export function validate<T>(schema: z.ZodType<T>, value: unknown, path: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ImportError(result.error.issues.map((issue) => ({
      severity: "error",
      path: [path, ...issue.path].join(":"),
      message: issue.message,
    })));
  }
  return result.data;
}

export class PackageReader {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async read(path: string): Promise<Buffer> {
    if (!path.split("/").every((part) => part && part !== "." && part !== ".." && !/[\\:\x00-\x1f]/.test(part))) {
      fail(path, "Usare un percorso relativo interno al pacchetto.");
    }

    try {
      const location = await realpath(resolve(this.root, path));
      const suffix = relative(this.root, location);
      if (suffix === ".." || suffix.startsWith(`..${sep}`) || isAbsolute(suffix)) {
        fail(path, "Il percorso risolve fuori dal pacchetto.");
      }
      return await readFile(location);
    } catch (error) {
      if (error instanceof ImportError) throw error;
      fail(path, `Risorsa mancante o illeggibile (${(error as NodeJS.ErrnoException).code ?? "errore di lettura"}).`);
    }
  }

  async json<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const bytes = await this.read(path);
    let value: unknown;
    try {
      value = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
    } catch {
      fail(path, "JSON non valido.");
    }
    return validate(schema, value, path);
  }
}

export type SourcePackage = z.infer<typeof sourcePackage>;
export type SourceMap = z.infer<typeof sourceMap>;
export type Layout = z.infer<typeof layoutsFile>["layouts"][number];
export type Tileset = SourcePackage["tilesets"][number];
