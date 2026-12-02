import { content, manifest, mapData, type MapData } from "@poketrole/map-format";

export type Frame = { x: number; y: number; w: number; h: number };
type TileMap = {
  backgroundcolor: string;
  layers: { name: string; data?: number[] }[];
  tilesets: [{ columns: number }];
};

async function loadFile(path: string, signal: AbortSignal) {
  const response = await fetch(new URL(`game/${path}`, document.baseURI), { signal });
  if (!response.ok) throw new Error(`File del progetto non disponibile (${path}).`);
  return response;
}

async function readJson(path: string, signal: AbortSignal) {
  return (await loadFile(path, signal)).json();
}

async function readImage(path: string, signal: AbortSignal) {
  return createImageBitmap(await (await loadFile(path, signal)).blob());
}

export async function loadProject(signal: AbortSignal) {
  const pack = manifest.parse(await readJson("manifest.json", signal));
  const images: ImageBitmap[] = [];
  async function loadImage(path: string) {
    const image = await readImage(path, signal);
    if (signal.aborted) {
      image.close();
      throw signal.reason;
    }
    images.push(image);
    return image;
  }

  const dispose = () => {
    for (const image of images.splice(0)) image.close();
  };
  signal.addEventListener("abort", dispose, { once: true });

  const [catalog, mapEntries, sprites, frames] = await Promise.all([
    readJson(pack.content, signal).then(content.parse),
    Promise.all(pack.maps.map(async (entry) => {
      const [data, tiles, atlas] = await Promise.all([
        readJson(entry.data, signal).then(mapData.parse),
        readJson(entry.map, signal) as Promise<TileMap>,
        loadImage(entry.atlas),
      ]);
      return [data.id, { tiles, atlas, data }] as const;
    })),
    loadImage(pack.sprites.atlas),
    readJson(pack.sprites.frames, signal) as Promise<{ frames: { filename: string; frame: Frame }[] }>,
  ]);
  const { entry } = pack;
  const maps = new Map<string, MapData>(mapEntries.map(([id, map]) => [id, map.data]));
  const spawn = maps.get(entry.mapId)?.spawns.find(({ id }) => id === entry.spawnId);
  if (!spawn) throw new Error("Posizione di partenza del progetto non disponibile.");

  return {
    key: `poketrole/${pack.id}/${pack.version}`,
    start: { mapId: entry.mapId, x: spawn.x, y: spawn.y },
    avatar: entry.spriteId,
    catalog,
    maps,
    views: new Map(mapEntries),
    sprites,
    frames: new Map(frames.frames.map(({ filename, frame }) => [filename, frame])),
  };
}

export type Project = Awaited<ReturnType<typeof loadProject>>;
