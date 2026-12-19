import { describe, expect, it } from "vitest";
import { animationFrames, frameAt, spriteFrame } from "../../apps/web/src/shared/animation.ts";
import { tileRect } from "../../apps/web/src/shared/tiled.ts";

describe("grafica 2D", () => {
  it("usa durate per fotogramma e riproduce le celle valide nell'ordine scelto", () => {
    const sequence = animationFrames(
      { immagine: "effetto.png", larghezza: 16, altezza: 8, durata: 50, fotogrammi: [3, 10, 0, 3], durate: [20, 90, 40] },
      { width: 35, height: 17 },
    );
    expect(sequence.rects.map(({ x, y }) => [x, y])).toEqual([[16, 8], [0, 0], [16, 8]]);
    expect(sequence.durations).toEqual([20, 40, 50]);
    expect(sequence.total).toBe(110);
    expect([0, 19, 20, 59, 60, 110].map((t) => frameAt(sequence.durations, t))).toEqual([0, 0, 1, 1, 2, 0]);
    expect(frameAt(sequence.durations, 400, false)).toBe(2);
  });

  it("mantiene le coordinate dei fogli direzionali e delle strisce verticali", () => {
    const person = { immagine: "riva.png", camminata: true };
    expect(spriteFrame(person, { width: 48, height: 96 }, 0, 3, 2)).toEqual({ x: 32, y: 72, w: 16, h: 24 });
    const object = { immagine: "oggetto.png", verticale: true, fotogrammi: 4, larghezza: 16, altezza: 24 };
    expect(spriteFrame(object, { width: 16, height: 48 }, 200)).toEqual({ x: 0, y: 24, w: 16, h: 24 });
    expect(spriteFrame(object, { width: 16, height: 48 }, 400)).toEqual({ x: 0, y: 0, w: 16, h: 24 });
  });

  it("rispetta dimensioni, margini e spaziatura dell'atlante Tiled", () => {
    expect(tileRect({ name: "test", columns: 4, tilecount: 12, tilewidth: 16, tileheight: 24, margin: 2, spacing: 3 }, 6))
      .toEqual({ x: 40, y: 29, w: 16, h: 24 });
  });
});
