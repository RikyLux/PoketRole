import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogScore, generateMap, readCatalog, readSketch, type SketchGrid } from "../../apps/web/src/editor/genera-mappa.ts";
import type { SketchKind } from "../../apps/web/src/shared/schizzo.ts";
import { getString, tileBehavior, type TiledTileset } from "../../apps/web/src/shared/tiled.ts";

const tileset = JSON.parse(readFileSync(new URL("../../assets/borgo-limelume/pacchetti/limelume/tileset/limelume.tsj", import.meta.url), "utf8")) as TiledTileset;
const catalog = readCatalog(tileset);
const element = (id: number | null | undefined) => (id === null || id === undefined ? "" : getString(tileset.tiles!.find((tile) => tile.id === id), "Elemento"));

/** Schizzo da righe di lettere: . prato, T alberi, h erba alta, ~ acqua, = sentiero, # roccia, H edificio, w legno, @ evento, D porta, spazio vuoto. */
function sketch(rows: string[]): SketchGrid {
  const kinds: Record<string, SketchKind> = { ".": "prato", T: "alberi", h: "erba-alta", "~": "acqua", "=": "sentiero", "#": "roccia", H: "edificio", w: "legno", " ": "vuoto", "@": "vuoto", D: "vuoto" };
  const cells = rows.flatMap((row) => [...row]);
  return {
    width: rows[0]!.length,
    height: rows.length,
    terrain: cells.map((char) => kinds[char]!),
    marker: cells.map((char) => (char === "@" ? "evento" : char === "D" ? "porta" : undefined)),
  };
}

describe("generatore di mappe dallo schizzo", () => {
  it("riconosce i tile di limelume dalla proprietà Elemento", () => {
    expect(catalog.grass).toHaveLength(6);
    expect(catalog.water.length).toBeGreaterThan(5);
    expect(catalog.path.length).toBeGreaterThan(5);
    expect(catalog.trees).toHaveLength(3);
    expect(catalog.houses.map((house) => `${house.name} ${house.w}×${house.h}`)).toEqual(["terracotta 5×4", "ardesia 4×4"]);
    expect(catalogScore(catalog)).toBeGreaterThan(5);
  });

  it("legge i colori della tavolozza cella per cella", () => {
    const width = 32;
    const pixels = new Uint8ClampedArray(width * 16 * 4);
    for (let index = 0; index < width * 16; index++) {
      const water = index % width >= 16;
      pixels.set(water ? [0x4a, 0x90, 0xe0, 255] : [0x58, 0xb0, 0x48, 255], index * 4);
    }
    pixels.set([0xff, 0xd0, 0x30, 255], (5 * width + 3) * 4); // un pixel giallo non basta per un evento
    const grid = readSketch(pixels, width, 16);
    expect(grid.terrain).toEqual(["prato", "acqua"]);
    expect(grid.marker).toEqual([undefined, undefined]);
  });

  it("raccorda le rive, mette il ponte, gli alberi, la casa e gli eventi", () => {
    const grid = sketch([
      "TTTT..~~~...",
      "TTTT..~~~...",
      "......~~~...",
      "HHHHH.~~~.@.",
      "HHHHH.~~~...",
      "HHHHHwwwwwD.",
      "HHHHH.~~~...",
      "==========..",
      "==========..",
    ]);
    const map = generateMap(grid, catalog);
    const at = (x: number, y: number) => y * grid.width + x;

    expect(element(map.below[at(7, 2)])).toBe("fiume-N-E-S-W-NE-SE-SW-NW");
    expect(element(map.below[at(6, 2)])).toBe("fiume-N-E-S-NE-SE-SW-NW"); // riva a ovest
    expect(element(map.below[at(8, 2)])).toBe("fiume-N-S-W-NE-SE-SW-NW"); // riva a est
    expect(element(map.below[at(7, 0)])).toMatch(/^fiume-N-/); // il fiume esce dal bordo senza riva

    const bridge = [5, 6, 7, 8, 9].map((x) => element(map.details[at(x, 5)]));
    expect(bridge.every((name) => name.startsWith("ponte-"))).toBe(true);
    expect(tileBehavior(tileset.tiles!.find((tile) => tile.id === map.details[at(7, 5)]))).toBe("ponte");
    expect(map.collision[at(7, 5)]).toBe(false);

    expect(map.counts.alberi).toBe(2);
    expect(element(map.above[at(0, 0)])).toMatch(/^albero-\d-1-1$/);
    expect(element(map.details[at(0, 1)])).toMatch(/^albero-\d-1-2$/);
    expect([map.collision[at(0, 0)], map.collision[at(0, 1)]]).toEqual([false, true]);

    expect(map.counts.case).toBe(1);
    expect(element(map.above[at(0, 3)])).toBe("casa-terracotta-1-1");
    expect(element(map.details[at(2, 6)])).toBe("casa-terracotta-3-4");
    expect(map.collision[at(2, 6)]).toBe(true);
    expect(map.collision[at(2, 3)]).toBe(false);

    expect(element(map.below[at(0, 7)])).toMatch(/^sentiero-E-S-/); // angolo in alto a sinistra
    expect(map.events).toEqual([{ type: "npc", x: 10, y: 3 }, { type: "spawn", x: 10, y: 5 }]);
    expect(map.warnings).toEqual([]);
    expect(map.touched.every(Boolean)).toBe(true);
  });

  it("su una mappa esistente cambia solo le celle disegnate e si raccorda col fiume che c'è", () => {
    const grid = sketch([
      "    ",
      " ~~ ",
      "  @ ",
    ]);
    const map = generateMap(grid, catalog, { existing: (x) => (x === 3 ? "acqua" : "prato") });
    expect(map.touched).toEqual([false, false, false, false, false, true, true, false, false, false, false, false]);
    expect(element(map.below[6])).toMatch(/-E-/); // l'acqua continua nel fiume esistente a est
    expect(map.events).toEqual([{ type: "npc", x: 2, y: 2 }]);
  });

  it("avvisa quando una zona è troppo piccola per una casa", () => {
    const map = generateMap(sketch(["HH..", "HH.."]), catalog);
    expect(map.counts.case).toBe(0);
    expect(map.warnings.join(" ")).toContain("troppo piccolo");
  });
});
