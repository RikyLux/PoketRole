import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { encode } from "fast-png";

const width = 5;
const height = 4;
const floor = 3 << 12;
const wall = floor | (3 << 10);
const colors: [number, number, number][] = [[12, 24, 36], [40, 80, 120], [145, 160, 175]];

function words(values: number[]) {
  const buffer = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => buffer.writeUInt16LE(value, index * 2));
  return buffer;
}

export async function writeTestProject(root: string) {
  async function write(path: string, value: Uint8Array | string) {
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, value);
  }
  const json = (path: string, data: unknown) => write(path, JSON.stringify(data));
  const primary = {
    id: "Primary", image: "tiles/indexed.png", metatiles: "tiles/primary.bin",
    attributes: "tiles/primary-attributes.bin", palettes: { 0: "tiles/colors.pal" },
    animations: [{ metatile: 1, frames: [{ metatile: 1, duration: 420 }, { metatile: 2, duration: 380 }] }],
  };
  const secondary = {
    id: "Secondary", image: primary.image, metatiles: "tiles/secondary.bin",
    attributes: "tiles/secondary-attributes.bin", palettes: { 6: "tiles/colors.pal" },
  };
  const sprites = ["player", "npc", "item"].map((id) => ({ id, image: `sprites/${id}.png` }));
  const tilePixels = Uint8Array.from({ length: 16 * 8 }, (_, index) => {
    const x = index % 16;
    const y = Math.floor(index / 16);
    return x < 8 ? 0 : (x < 12 && y < 4 ? 1 : 2);
  });
  const tiles = encode({ width: 16, height: 8, channels: 1, data: tilePixels, palette: colors });
  const palette = ["JASC-PAL", "0100", "16", ...colors.map((color) => color.join(" ")), ...Array(13).fill("0 0 0")];
  const sprite = encode({
    width: 8, height: 8, channels: 4,
    data: Uint8Array.from({ length: 8 * 8 * 4 }, (_, index) => [230, 96, 60, 255][index % 4]),
  });

  const letters = ["a", "b", "c"];
  const layouts = letters.map((letter) => ({
    id: `LAYOUT_${letter.toUpperCase()}`, width, height,
    primary_tileset: primary.id, secondary_tileset: secondary.id,
    blockdata_filepath: `layouts/${letter}.bin`, border_filepath: "layouts/border.bin",
  }));
  const maps = letters.map((letter, index) => ({
    file: `maps/${letter}.json`,
    id: `MAP_${letter.toUpperCase()}`, layout: layouts[index].id, name: `Mappa ${letter.toUpperCase()}`,
  }));
  const [a, b, c] = maps;
  const warp = (dest_map: string) => ({ x: 2, y: 2, dest_map, dest_warp_id: 0, elevation: 3 });
  const npc = { x: 2, y: 2, local_id: "npc", script: "Test_OnInteract", elevation: 3 };
  const cells = () => Array<number>(width * height).fill(floor);
  const aCells = cells();
  aCells[0] = floor | 1;
  aCells[1] = wall;
  const bCells = cells();
  bCells[2 * width + 2] = wall;
  const cCells = cells();
  cCells[width] = floor | 512;
  cCells[2 * width + 2] = wall;

  await Promise.all([
    write(primary.image, tiles),
    write(primary.palettes[0], palette.join("\n")),
    write(primary.metatiles, words([
      1, 1, 1, 1, 0, 0, 0, 0,
      1, 1 | 0x400, 1 | 0x800, 1, 0, 0, 0, 1,
      1 | 0x400, 1, 1, 1, 0, 0, 0, 0,
    ])),
    write(primary.attributes, words([0x1000, 0x2001, 0x2000])),
    write(secondary.metatiles, words([0x6201, 0x6201, 0x6201, 0x6201, 0, 0, 0, 0])),
    write(secondary.attributes, words([0x1000])),
    ...sprites.map(({ image }) => write(image, sprite)),
    write("layouts/border.bin", words(Array(4).fill(wall))),
    ...[aCells, bCells, cCells].map((values, index) => write(layouts[index].blockdata_filepath, words(values))),
    json("layouts/layouts.json", { layouts }),
    json(a.file, { ...a, connections: [{ direction: "right", offset: -1, map: b.id }], object_events: [npc] }),
    json(b.file, { ...b, connections: [{ direction: "left", offset: 1, map: a.id }], warp_events: [warp(c.id)] }),
    json(c.file, { ...c, warp_events: [warp(b.id)] }),
    json("poketrole.json", {
      schemaVersion: 1, format: "porymap-emerald", id: "test-import", version: "0.1.0",
      layouts: "layouts/layouts.json", entry: { mapId: a.id, spawnId: "start", spriteId: "player" },
      maps: [
        {
          file: a.file, spawns: [{ id: "start", x: 1, y: 1 }],
          events: [{
            id: "npc", x: npc.x, y: npc.y, kind: "npc", on: "interact", spriteId: "npc",
            actions: [{ type: "dialogue", dialogueId: "test" }],
          }],
        },
        {
          file: b.file,
          events: [
            {
              id: "item", x: 3, y: 2, kind: "item", on: "enter", spriteId: "item",
              actions: [{ type: "give-item", itemId: "item" }],
            },
            {
              id: "encounter", x: 3, y: 3, kind: "encounter", on: "enter",
              actions: [{ type: "encounter", encounterId: "encounter" }],
            },
          ],
        },
        { file: c.file },
      ],
      tilesets: [primary, secondary], sprites, behaviors: { 0: "plain", 1: "animated" },
      content: {
        dialogues: [{ id: "test", lines: ["Test di interazione."] }],
        items: [{ id: "item", name: "Oggetto di test", spriteId: "item" }],
        encounters: [{ id: "encounter", name: "Creatura di test" }],
      },
    }),
  ]);
  return root;
}
