import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { decode } from "fast-png";
import { afterEach, describe, expect, test } from "vitest";
import { mapData } from "@poketrole/map-format";
import { advance, type Position } from "@poketrole/game-engine";
import { convertPackage, ImportError } from "../../tools/asset-importer/src/import.ts";
import { writeTestProject } from "../support/porymap-project.ts";

const cli = fileURLToPath(new URL("../../tools/asset-importer/src/cli.ts", import.meta.url));
const tempRoot = resolve("local-data");
const temporary: string[] = [];
async function workspace() {
  await mkdir(tempRoot, { recursive: true });
  const directory = await mkdtemp(resolve(tempRoot, "rpg-101-"));
  temporary.push(directory);
  return directory;
}

afterEach(async () => {
  for (const path of temporary.splice(0)) {
    const suffix = relative(tempRoot, resolve(path));
    if (!suffix.startsWith("rpg-101-") || suffix.includes(sep)) throw new Error("Cartella di test inattesa.");
    await rm(path, { recursive: true, force: true });
  }
});

async function testProject() {
  return writeTestProject(resolve(await workspace(), "source"));
}

async function editJson(path: string, edit: (object: Record<string, any>) => void) {
  const value = JSON.parse(await readFile(path, "utf8"));
  edit(value);
  await writeFile(path, JSON.stringify(value));
}

describe("RPG-101", () => {
  test("compone tile indicizzati con flip, livelli e animazioni Tiled e conserva gli ID", async () => {
    const { manifest, files, diagnostics } = await convertPackage(await testProject());
    expect(diagnostics).toEqual([]);
    expect(manifest).toMatchObject({
      schemaVersion: 1, id: "test-import", version: "0.1.0", tileSize: 16,
      entry: { mapId: "MAP_A", spawnId: "start", spriteId: "player" },
    });
    const maps = new Map(manifest.maps.map((entry) => [entry.id, mapData.parse(JSON.parse(files.get(entry.data) as string))]));
    const { data: path, atlas, map } = manifest.maps[0];
    const firstMap = maps.get("MAP_A")!;
    expect(firstMap.cells[1]).toEqual({ metatile: 0, collision: 3, elevation: 3, behavior: 0 });
    expect(firstMap.border).toMatchObject({ width: 2, height: 2, cells: Array(4).fill(firstMap.cells[1]) });
    expect(firstMap.sourceEvents[0]).toMatchObject({ id: "npc", x: 2, y: 2, data: { script: "Test_OnInteract", elevation: 3 } });
    expect(firstMap.events[0]).toMatchObject({ id: "npc", spriteId: "npc", actions: [{ type: "dialogue", dialogueId: "test" }] });
    expect(JSON.parse(files.get(path) as string).animations).toHaveLength(3);

    const tiled = JSON.parse(files.get(map) as string);
    expect(tiled.layers.map(({ name }: { name: string }) => name)).toEqual(["ground", "detail", "overhead", "events"]);
    expect(tiled.layers[3].objects).toEqual(expect.arrayContaining([expect.objectContaining({ name: "npc", x: 32, y: 32 })]));
    const tileset = tiled.tilesets[0];
    const animated = tileset.tiles.find((tile: { id: number }) => tile.id === tiled.layers[0].data[0] - 1);
    expect(animated.animation).toEqual([
      { tileid: animated.id, duration: 420 },
      { tileid: expect.any(Number), duration: 380 },
    ]);
    const image = decode(files.get(atlas) as Uint8Array);
    const pixel = (x: number, y: number) => {
      const offset = ((Math.floor(animated.id / tileset.columns) * 16 + y) * image.width + animated.id % tileset.columns * 16 + x) * 4;
      return [...image.data.slice(offset, offset + 4)];
    };
    expect(pixel(1, 2)).toEqual([40, 80, 120, 255]);
    expect(pixel(14, 2)).toEqual(pixel(1, 2));
    expect(pixel(1, 13)).toEqual(pixel(1, 2));
    expect(pixel(9, 2)).toEqual([145, 160, 175, 255]);
    expect(maps.get("MAP_C")?.cells[5].metatile).toBe(512);
    expect(maps.get("MAP_B")?.cells[12].collision).toBe(3);
    const sprites = JSON.parse(files.get(manifest.sprites.frames) as string);
    expect(sprites.frames.map(({ filename }: { filename: string }) => filename)).toEqual(["player", "npc", "item"]);

    let position: Position = { mapId: "MAP_A", x: 1, y: 1 };
    expect(advance(maps, position, "up")).toBe(position);
    for (let step = 0; step < 4; step++) position = advance(maps, position, "right");
    expect(position).toEqual({ mapId: "MAP_B", x: 0, y: 2 });
    for (let step = 0; step < 2; step++) position = advance(maps, position, "right");
    expect(position).toEqual({ mapId: "MAP_C", x: 2, y: 2 });
    position = advance(maps, position, "up");
    expect(advance(maps, position, "down")).toEqual({ mapId: "MAP_B", x: 2, y: 2 });
  });

  test("segnala comportamenti sconosciuti mantenendo il valore originale", async () => {
    const root = await testProject();
    await editJson(resolve(root, "poketrole.json"), (value) => delete value.behaviors["1"]);
    const { manifest, files, diagnostics } = await convertPackage(root);
    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ severity: "warning", id: "MAP_A", path: "layouts/a.bin", message: expect.stringContaining("1") }),
    ]));
    expect(JSON.parse(files.get(manifest.maps[0].data) as string).cells[0].behavior).toBe(1);
  });

  test.each([
    ["warp inesistente", "maps/b.json", (value: Record<string, any>) => { value.warp_events[0].dest_warp_id = 99; }, /Destinazione inesistente/],
    ["coordinate fuori mappa", "poketrole.json", (value: Record<string, any>) => { value.maps[0].spawns[0].x = 99; }, /Coordinate fuori mappa/],
    ["dialogo inesistente", "poketrole.json", (value: Record<string, any>) => { value.content.dialogues = []; }, /Riferimento inesistente/],
    ["percorso esterno", "poketrole.json", (value: Record<string, any>) => { value.sprites[0].image = "../external.png"; }, /percorso relativo interno/],
  ] as const)("rifiuta %s", async (_, file, edit, message) => {
    const root = await testProject();
    await editJson(resolve(root, file), edit);
    await expect(convertPackage(root)).rejects.toThrow(message);
  });

  test("localizza le risorse mancanti e pubblica il manifest solo per un pacchetto valido", async () => {
    const directory = await workspace();
    const root = await writeTestProject(resolve(directory, "source"));
    const output = resolve(directory, "output");
    execFileSync(process.execPath, [cli, root, output]);
    const existing = JSON.parse(await readFile(resolve(output, "manifest.json"), "utf8"));
    expect(existing.maps).toHaveLength(3);
    expect(spawnSync(process.execPath, [cli, root, output]).status).toBe(1);
    expect(JSON.parse(await readFile(resolve(output, "manifest.json"), "utf8"))).toEqual(existing);

    await unlink(resolve(root, "sprites/npc.png"));
    await expect(convertPackage(root)).rejects.toBeInstanceOf(ImportError);
    const failure = spawnSync(process.execPath, [cli, root, resolve(directory, "invalid")], { encoding: "utf8" });
    expect(failure.status).toBe(1);
    expect(JSON.parse(failure.stderr).diagnostics).toEqual([
      expect.objectContaining({ path: "sprites/npc.png", severity: "error" }),
    ]);
    await expect(readFile(resolve(directory, "invalid/manifest.json"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
