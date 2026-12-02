import { realpath } from "node:fs/promises";
import { cellAt, edgeOverlap, inside } from "@poketrole/game-engine";
import { direction, mapData, manifest, TILE_SIZE, type MapData, type Manifest } from "@poketrole/map-format";
import { getMetatile, readTileset, spriteAtlas, words, type TilesetPair } from "./graphics.ts";
import {
  fail, indexById, layoutsFile, PackageReader, sourceMap, sourcePackage, validate,
  type Diagnostic, type Layout, type SourceMap, type SourcePackage,
} from "./source.ts";
import { tiledMap } from "./tiled.ts";

export { ImportError } from "./source.ts";
const descriptor = "poketrole.json";
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

async function readMap(
  reader: PackageReader, config: SourcePackage["maps"][number], input: SourceMap,
  layout: Layout, pair: TilesetPair, behaviors: SourcePackage["behaviors"], diagnostics: Diagnostic[],
) {
  const warning = (path: string, message: string, id = input.id) =>
    diagnostics.push({ severity: "warning", path, message, id });
  const unknown = new Set<number>();
  function decodeBlocks(blocks: number[], path: string) {
    return blocks.map((word) => {
      const metatile = word & 0x03ff;
      const { behavior } = getMetatile(pair, metatile, path, input.id);
      if (!Object.hasOwn(behaviors, behavior) && !unknown.has(behavior)) {
        unknown.add(behavior);
        warning(path, `Comportamento ${behavior} sconosciuto nel metatile ${metatile}.`);
      }
      return { metatile, collision: (word >> 10) & 3, elevation: word >> 12, behavior };
    });
  }
  const [cells, border] = await Promise.all([
    words(reader, layout.blockdata_filepath, layout.width * layout.height),
    words(reader, layout.border_filepath, layout.border_width * layout.border_height),
  ]);
  const sourceEvents: MapData["sourceEvents"] = [];
  const events = indexById(config.events, `${descriptor}:maps:${input.id}:events`);
  for (const group of ["object_events", "coord_events", "bg_events"] as const) {
    for (const [index, data] of input[group].entries()) {
      const id = data.local_id ?? `${group}-${index + 1}`;
      if (!inside(layout, data)) fail(`${config.file}:${group}:${index}`, "Evento fuori mappa.", id);
      sourceEvents.push({ id, group, x: data.x, y: data.y, data });
      const binding = events.get(id);
      if (binding && (binding.x !== data.x || binding.y !== data.y)) {
        fail(`${config.file}:${group}:${index}`, "Coordinate diverse dall’evento dichiarato in poketrole.json.", id);
      }
      if (!binding) warning(`${config.file}:${group}:${index}`, "Evento sorgente senza azioni PoketRole associate.", id);
    }
  }
  indexById(sourceEvents, `${config.file}:events`);

  const sourceConnections = input.connections ?? [];
  const connections = sourceConnections.flatMap((source, index) => {
    const valid = direction.safeParse(source.direction);
    if (!valid.success) {
      warning(`${config.file}:connections:${index}`, `Direzione sorgente sconosciuta (${source.direction}).`);
      return [];
    }
    return [{ direction: valid.data, offset: source.offset, toMap: source.map }];
  });
  return validate(mapData, {
    id: input.id, name: config.title ?? input.name, width: layout.width, height: layout.height,
    cells: decodeBlocks(cells, layout.blockdata_filepath),
    border: {
      width: layout.border_width, height: layout.border_height,
      cells: decodeBlocks(border, layout.border_filepath),
    },
    spawns: config.spawns, events: config.events, connections, sourceEvents, sourceConnections,
    warps: input.warp_events.map((warp, index) => ({
      id: warp.local_id ?? String(index), x: warp.x, y: warp.y, elevation: warp.elevation,
      toMap: warp.dest_map, toWarp: warp.dest_warp_id,
    })),
  }, config.file);
}

function validateWorld(
  spec: SourcePackage, maps: Map<string, MapData>,
  paths: Map<string, string>, sprites: Map<string, SourcePackage["sprites"][number]>,
) {
  const { entry, content } = spec;
  const dialogues = indexById(content.dialogues, `${descriptor}:content:dialogues`);
  const items = indexById(content.items, `${descriptor}:content:items`);
  const encounters = indexById(content.encounters, `${descriptor}:content:encounters`);
  if (!maps.get(entry.mapId)?.spawns.some((spawn) => spawn.id === entry.spawnId)) {
    fail(`${descriptor}:entry`, `Mappa o spawn iniziale inesistente (${entry.spawnId}).`, entry.mapId);
  }
  if (!sprites.has(entry.spriteId)) fail(`${descriptor}:entry:spriteId`, "Sprite iniziale inesistente.", entry.spriteId);
  for (const item of [...content.items, ...content.encounters]) {
    if (item.spriteId && !sprites.has(item.spriteId)) {
      fail(`${descriptor}:content`, `Sprite inesistente (${item.spriteId}).`, item.id);
    }
  }

  for (const map of maps.values()) {
    const path = paths.get(map.id)!;
    for (const group of ["spawns", "warps", "events"] as const) {
      indexById<{ id: string }>(map[group], `${path}:${group}`);
      for (const entry of map[group]) {
        const cell = cellAt(map, entry);
        if (!cell) fail(`${path}:${group}`, `Coordinate fuori mappa (${entry.x}, ${entry.y}).`, entry.id);
        if (group === "spawns" && cell.collision) fail(`${path}:${group}`, "La posizione è bloccata dalla collisione.", entry.id);
      }
    }
    for (const warp of map.warps) {
      if (!maps.get(warp.toMap)?.warps.some((arrival) => arrival.id === warp.toWarp)) {
        fail(`${path}:warp_events`, `Destinazione inesistente (${warp.toMap}/${warp.toWarp}).`, warp.id);
      }
    }
    for (const connection of map.sourceConnections) {
      if (!maps.has(connection.map)) fail(`${path}:connections`, `Mappa collegata inesistente (${connection.map}).`, map.id);
    }
    for (const connection of map.connections) {
      const to = maps.get(connection.toMap)!;
      if (!edgeOverlap(map, to, connection)) {
        fail(`${path}:connections`, `I bordi non si sovrappongono (${connection.direction}, ${connection.offset}, ${to.id}).`, map.id);
      }
    }
    for (const event of map.events) {
      if (event.spriteId && !sprites.has(event.spriteId)) {
        fail(`${descriptor}:maps:${map.id}:events`, `Sprite inesistente (${event.spriteId}).`, event.id);
      }
      for (const action of event.actions) {
        const [catalog, reference] = action.type === "dialogue" ? [dialogues, action.dialogueId]
          : action.type === "give-item" ? [items, action.itemId] : [encounters, action.encounterId];
        if (!catalog.has(reference)) {
          fail(`${descriptor}:maps:${map.id}:events`, `Riferimento inesistente (${action.type}: ${reference}).`, event.id);
        }
      }
    }
  }
}

export async function convertPackage(root: string) {
  const reader = new PackageReader(await realpath(root).catch(() => fail(root, "Cartella sorgente illeggibile.")));
  const spec = await reader.json(descriptor, sourcePackage);
  const layouts = indexById((await reader.json(spec.layouts, layoutsFile)).layouts, spec.layouts);
  const tilesets = indexById(spec.tilesets, `${descriptor}:tilesets`);
  const sprites = indexById(spec.sprites, `${descriptor}:sprites`);
  const decoded = new Map(await Promise.all(
    [...tilesets.values()].map(async (tileset) => [tileset.id, await readTileset(reader, tileset)] as const),
  ));
  const diagnostics: Diagnostic[] = [];
  const files = new Map<string, string | Uint8Array>();
  const paths = new Map<string, string>();
  const entries = [];
  for (const config of spec.maps) {
    const input = await reader.json(config.file, sourceMap);
    if (paths.has(input.id)) fail(config.file, "ID mappa duplicato.", input.id);
    paths.set(input.id, config.file);
    const layout = layouts.get(input.layout);
    if (!layout) fail(config.file, "Layout inesistente.", input.layout);
    const pair = [decoded.get(layout.primary_tileset), decoded.get(layout.secondary_tileset)] as const;
    if (!pair[0] || !pair[1]) fail(spec.layouts, "Tileset primario o secondario inesistente.", layout.id);
    const tilesetPair: TilesetPair = [pair[0], pair[1]];
    const data = await readMap(reader, config, input, layout, tilesetPair, spec.behaviors, diagnostics);
    entries.push({ data, tilesetPair });
  }
  validateWorld(spec, indexById(entries.map(({ data }) => data), descriptor), paths, sprites);

  const maps: Manifest["maps"] = entries.map(({ data, tilesetPair }, index) => {
    const base = `maps/map-${index + 1}`;
    const atlasName = `map-${index + 1}.png`;
    const tiled = tiledMap(data, tilesetPair, paths.get(data.id)!, atlasName);
    const entry = { id: data.id, map: `${base}.tmj`, data: `${base}.json`, atlas: `${base}.png` };
    files.set(entry.map, json(tiled.map));
    files.set(entry.data, json({ ...data, animations: tiled.animations }));
    files.set(entry.atlas, tiled.atlas);
    return entry;
  });
  const textures = await spriteAtlas(reader, spec.sprites);
  const output = validate(manifest, {
    schemaVersion: 1, id: spec.id, version: spec.version, tileSize: TILE_SIZE,
    entry: spec.entry, maps, sprites: { atlas: "sprites.png", frames: "sprites.json" }, content: "content.json",
  }, "manifest.json");
  files.set(output.sprites.atlas, textures.atlas);
  files.set(output.sprites.frames, json(textures.frames));
  files.set(output.content, json({ ...spec.content, behaviors: spec.behaviors }));
  files.set("report.json", json({ diagnostics }));
  files.set("manifest.json", json(output));
  return { manifest: output, diagnostics, files };
}
