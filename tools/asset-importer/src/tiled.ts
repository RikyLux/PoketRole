import { encode } from "fast-png";
import { TILE_SIZE, type MapData } from "@poketrole/map-format";
import { blit, drawMetatileLayer, getMetatile, layers, type Layer, type TilesetPair } from "./graphics.ts";

type Frame = { duration: number; tileid: number };
type AtlasTile = { id: number; properties: ReturnType<typeof property>[]; animation?: Frame[] };
type Animation = { index: number; frames: Frame[] };
const property = (name: string, value: string | number) => ({
  name, value, type: typeof value === "number" ? "int" : "string",
});

export function tiledMap(map: MapData, pair: TilesetPair, path: string, atlasName: string) {
  const tiles: AtlasTile[] = [];
  const tileIds = new Map<string, number>();
  const animations: Animation[] = [];
  const columns = 16;
  const used = [...new Set([...map.cells, ...map.border.cells].map((cell) => cell.metatile))];

  function tile(metatile: number, layer: Layer) {
    const key = `${metatile}:${layer}`;
    const existing = tileIds.get(key);
    if (existing !== undefined) return existing;
    const id = tiles.length;
    tileIds.set(key, id);
    tiles.push({ id, properties: [property("sourceMetatile", metatile), property("layer", layer)] });
    return id;
  }

  const gids = new Map<string, number>();
  for (const metatile of used) {
    const definition = getMetatile(pair, metatile, path, map.id);
    for (const layer of layers) {
      if (!definition.layers.includes(layer) && !definition.frames) continue;
      const base = tile(metatile, layer);
      gids.set(`${metatile}:${layer}`, base + 1);
      if (definition.frames) {
        const frames = definition.frames.map(({ metatile, duration }) => ({ duration, tileid: tile(metatile, layer) }));
        tiles[base].animation = frames;
        animations.push({ index: base + 1, frames });
      }
    }
  }

  const columnCount = Math.min(tiles.length, columns);
  const width = columnCount * TILE_SIZE;
  const height = Math.ceil(tiles.length / columnCount) * TILE_SIZE;
  const sheet = { width, height, data: new Uint8Array(width * height * 4) };
  for (const [key, index] of tileIds) {
    const [metatile, layer] = key.split(":");
    const image = drawMetatileLayer(pair, Number(metatile), layer as Layer, path, map.id);
    blit(sheet, image, (index % columnCount) * TILE_SIZE, Math.floor(index / columnCount) * TILE_SIZE);
  }

  const visual = layers.map((name, index) => ({
    id: index + 1, name, type: "tilelayer", opacity: 1, visible: true,
    x: 0, y: 0, width: map.width, height: map.height,
    data: map.cells.map((cell) => gids.get(`${cell.metatile}:${name}`) ?? 0),
  }));
  const points = [
    ...map.spawns.map((object) => ({ ...object, type: "spawn", props: [] })),
    ...map.warps.map((object) => ({
      ...object, type: "warp", props: [property("toMap", object.toMap), property("toWarp", object.toWarp), property("elevation", object.elevation)],
    })),
    ...map.events.map((object) => ({
      ...object, type: object.kind, props: [property("on", object.on), property("actions", JSON.stringify(object.actions))],
    })),
  ];
  const objects = points.map((point, index) => ({
    id: index + 1, name: point.id, type: point.type, point: true, height: 0, width: 0, visible: true, rotation: 0,
    x: point.x * TILE_SIZE, y: point.y * TILE_SIZE, properties: point.props,
  }));
  const background = pair[0].colors.get(0)?.[0] ?? [0, 0, 0];
  const backgroundcolor = "#" + background.map((channel) => channel.toString(16).padStart(2, "0")).join("");
  return {
    atlas: encode({ ...sheet, channels: 4 }),
    animations,
    map: {
      type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal",
      renderorder: "right-down", infinite: false, width: map.width, height: map.height,
      tilewidth: TILE_SIZE, tileheight: TILE_SIZE, nextlayerid: visual.length + 2, nextobjectid: objects.length + 1,
      backgroundcolor,
      properties: [property("externalId", map.id)],
      layers: [
        ...visual,
        { id: visual.length + 1, name: "events", type: "objectgroup", x: 0, y: 0, opacity: 1, visible: true, objects },
      ],
      tilesets: [{
        firstgid: 1, name: "terrain", image: atlasName,
        imagewidth: width, imageheight: height, tilewidth: TILE_SIZE, tileheight: TILE_SIZE,
        tilecount: tiles.length, columns: columnCount, spacing: 0, margin: 0, tiles,
      }],
    },
  };
}
