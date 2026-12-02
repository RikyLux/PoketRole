import { decode, encode, type DecodedPng } from "fast-png";
import { TILE_SIZE } from "@poketrole/map-format";
import { fail, type PackageReader, type Tileset } from "./source.ts";

const SUBTILE_SIZE = 8;
const PRIMARY_LIMIT = 512;
const PRIMARY_PALETTES = 6;
const WORD_BYTES = 2;
const METATILE_WORDS = 8;
type Image = { width: number; height: number; data: Uint8Array };

export async function words(reader: PackageReader, path: string, count?: number): Promise<number[]> {
  const bytes = await reader.read(path);
  if (bytes.length % WORD_BYTES || (count !== undefined && bytes.length !== count * WORD_BYTES)) {
    fail(path, "Dimensione binaria incompatibile con il numero di parole atteso.");
  }
  return Array.from({ length: bytes.length / WORD_BYTES }, (_, index) => bytes.readUInt16LE(index * WORD_BYTES));
}

async function png(reader: PackageReader, path: string): Promise<DecodedPng> {
  const bytes = await reader.read(path);
  try {
    const image = decode(bytes, { checkCrc: true });
    if (image.width > 2048 || image.height > 2048) fail(path, "PNG oltre il limite di 2048 pixel per lato.");
    return image;
  } catch (error) {
    fail(path, `PNG illeggibile. ${(error as Error).message}`);
  }
}

function colorIndex(image: DecodedPng, x: number, y: number): number {
  const rowBytes = Math.ceil(image.width * image.depth / 8);
  const bit = x * image.depth;
  const byte = image.data[y * rowBytes + Math.floor(bit / 8)];
  return (byte >> (8 - image.depth - bit % 8)) & ((1 << image.depth) - 1);
}

async function palette(reader: PackageReader, path: string): Promise<number[][]> {
  const lines = (await reader.read(path)).toString("utf8").trim().split(/\r?\n/);
  if (lines[0] !== "JASC-PAL" || lines[1] !== "0100" || lines[2] !== "16" || lines.length !== 19) {
    fail(path, "Attesa una palette JASC-PAL 0100 con 16 colori.");
  }
  return lines.slice(3).map((line) => {
    const color = line.trim().split(/\s+/).map(Number);
    if (color.length !== 3 || color.some((channel) => !Number.isInteger(channel) || channel < 0 || channel > 255)) {
      fail(path, "Canale RGB della palette non valido.");
    }
    return color;
  });
}

export async function readTileset(reader: PackageReader, spec: Tileset) {
  const [image, tiles, attributes, colors] = await Promise.all([
    png(reader, spec.image),
    words(reader, spec.metatiles),
    words(reader, spec.attributes),
    Promise.all(Object.entries(spec.palettes).map(async ([id, path]) => [Number(id), await palette(reader, path)] as const)),
  ]);
  if (!image.palette || image.palette.length > 16 || image.width % SUBTILE_SIZE || image.height % SUBTILE_SIZE) {
    fail(spec.image, "Atteso un PNG indicizzato da massimo 16 colori in griglia 8×8.", spec.id);
  }
  if (attributes.length > PRIMARY_LIMIT || tiles.length !== attributes.length * METATILE_WORDS) {
    fail(spec.metatiles, "Attese otto parole per metatile e una parola per attributo, fino a 512 metatile.", spec.id);
  }
  const animations = new Map<number, Tileset["animations"][number]["frames"]>();
  for (const { metatile, frames } of spec.animations) {
    if (animations.has(metatile) || [metatile, ...frames.map((frame) => frame.metatile)].some((id) => id >= attributes.length)) {
      fail("poketrole.json:tilesets:animations", `Animazione duplicata o metatile fuori dal tileset (${metatile}).`, spec.id);
    }
    animations.set(metatile, frames);
  }
  return { spec, image, tiles, attributes, colors: new Map(colors), animations };
}

type DecodedTileset = Awaited<ReturnType<typeof readTileset>>;
export type TilesetPair = [DecodedTileset, DecodedTileset];
export const layers = ["ground", "detail", "overhead"] as const;
export type Layer = typeof layers[number];
const layerTypes: [Layer, Layer][] = [
  ["detail", "overhead"], ["ground", "detail"], ["ground", "overhead"],
];

export function getMetatile(pair: TilesetPair, id: number, path: string, context: string) {
  const owner = pair[id < PRIMARY_LIMIT ? 0 : 1];
  const localId = id % PRIMARY_LIMIT;
  const attributes = owner.attributes[localId];
  if (attributes === undefined) fail(path, `Metatile ${id} assente dal tileset ${owner.spec.id}.`, context);
  const type = attributes >> 12;
  if (!layerTypes[type]) fail(owner.spec.attributes, `Tipo di livello sconosciuto (${type}), metatile ${id}.`, context);
  return {
    behavior: attributes & 0xff,
    layers: layerTypes[type],
    tiles: owner.tiles.slice(localId * METATILE_WORDS, (localId + 1) * METATILE_WORDS),
    frames: owner.animations.get(localId)?.map((frame) => ({
      metatile: id - localId + frame.metatile,
      duration: frame.duration,
    })),
  };
}

export function drawMetatileLayer(pair: TilesetPair, id: number, layer: Layer, path: string, context: string): Image {
  const metatile = getMetatile(pair, id, path, context);
  const data = new Uint8Array(TILE_SIZE ** 2 * 4);
  const layerIndex = metatile.layers.indexOf(layer);
  if (layerIndex === -1) return { width: TILE_SIZE, height: TILE_SIZE, data };

  for (let quadrant = 0; quadrant < 4; quadrant++) {
    const word = metatile.tiles[layerIndex * 4 + quadrant];
    const tileId = word & 0x03ff;
    const flipX = (word & 0x0400) !== 0;
    const flipY = (word & 0x0800) !== 0;
    const paletteId = word >> 12;
    const tileset = pair[tileId < PRIMARY_LIMIT ? 0 : 1];
    const colors = pair[paletteId < PRIMARY_PALETTES ? 0 : 1].colors.get(paletteId);
    const { image } = tileset;
    const columns = image.width / SUBTILE_SIZE;
    const tileX = ((tileId % PRIMARY_LIMIT) % columns) * SUBTILE_SIZE;
    const tileY = Math.floor((tileId % PRIMARY_LIMIT) / columns) * SUBTILE_SIZE;
    if (tileY >= image.height) fail(tileset.spec.image, `Tile ${tileId} assente nel metatile ${id}.`, context);

    for (let y = 0; y < SUBTILE_SIZE; y++) {
      for (let x = 0; x < SUBTILE_SIZE; x++) {
        const index = colorIndex(image, tileX + (flipX ? 7 - x : x), tileY + (flipY ? 7 - y : y));
        if (index === 0) continue;
        const color = colors?.[index];
        if (!color) fail("poketrole.json:tilesets:palettes", `Palette ${paletteId} mancante per il metatile ${id}.`, context);
        const outputX = (quadrant % 2) * SUBTILE_SIZE + x;
        const outputY = Math.floor(quadrant / 2) * SUBTILE_SIZE + y;
        data.set([...color, 255], (outputY * TILE_SIZE + outputX) * 4);
      }
    }
  }
  return { width: TILE_SIZE, height: TILE_SIZE, data };
}

export function blit(destination: Image, source: Image, x: number, y: number) {
  for (let row = 0; row < source.height; row++) {
    const stride = source.width * 4;
    destination.data.set(source.data.subarray(row * stride, (row + 1) * stride), ((row + y) * destination.width + x) * 4);
  }
}

async function spriteImage(reader: PackageReader, path: string): Promise<Image> {
  const image = await png(reader, path);
  if (image.width > 256 || image.height > 256) fail(path, "Sprite oltre il limite di 256 pixel per lato.");
  if (!image.palette && (image.depth !== 8 || ![3, 4].includes(image.channels))) {
    fail(path, "Atteso uno sprite PNG indicizzato, RGB o RGBA a 8 bit.");
  }
  const data = new Uint8Array(image.width * image.height * 4);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const pixel = y * image.width + x;
      const offset = pixel * image.channels;
      const color = image.palette
        ? image.palette[colorIndex(image, x, y)]
        : image.data.subarray(offset, offset + image.channels);
      if (!color) fail(path, "Indice di palette dello sprite non valido.");
      const transparent = !image.palette && image.transparency?.every((channel, index) => channel === color[index]);
      data.set([color[0], color[1], color[2], transparent ? 0 : (color[3] ?? 255)], pixel * 4);
    }
  }
  return { ...image, data };
}

export async function spriteAtlas(reader: PackageReader, sprites: { id: string; image: string }[]) {
  const images = await Promise.all(sprites.map((sprite) => spriteImage(reader, sprite.image)));
  const width = Math.max(...images.map((image) => image.width));
  const height = Math.max(...images.map((image) => image.height));
  const columns = Math.min(images.length, Math.floor(1024 / width));
  const atlasWidth = width * columns;
  const atlasHeight = height * Math.ceil(images.length / columns);
  if (atlasHeight > 4096) fail("poketrole.json:sprites", "L’atlante degli sprite supera 4096 pixel in altezza.");
  const sheet = { width: atlasWidth, height: atlasHeight, data: new Uint8Array(atlasWidth * atlasHeight * 4) };
  const frames = images.map((image, index) => {
    const x = (index % columns) * width;
    const y = Math.floor(index / columns) * height;
    blit(sheet, image, x, y);
    return { filename: sprites[index].id, frame: { x, y, w: image.width, h: image.height } };
  });
  return { atlas: encode({ ...sheet, channels: 4 }), frames: { frames, meta: { size: { w: atlasWidth, h: atlasHeight } } } };
}
