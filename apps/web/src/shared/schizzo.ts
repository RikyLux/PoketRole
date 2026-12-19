/**
 * Colori con un significato negli schizzi dello studio AI. Li usano la tavolozza dello studio,
 * la legenda mandata all'AI e il generatore che trasforma lo schizzo in una mappa.
 */

/** Cosa rappresenta un colore della tavolozza. */
export type SketchKind =
  | "prato" | "alberi" | "erba-alta" | "acqua" | "sentiero" | "roccia" | "edificio" | "legno"
  | "evento" | "porta" | "nota" | "contorno" | "vuoto";

export const PALETTE: { color: string; meaning: string; kind: SketchKind }[] = [
  { color: "#58b048", meaning: "prato", kind: "prato" },
  { color: "#1f6b2e", meaning: "alberi", kind: "alberi" },
  { color: "#a8d838", meaning: "erba alta (incontri)", kind: "erba-alta" },
  { color: "#4a90e0", meaning: "acqua", kind: "acqua" },
  { color: "#d8c090", meaning: "sentiero / sabbia", kind: "sentiero" },
  { color: "#8a8a8a", meaning: "rocce, muri, ostacoli", kind: "roccia" },
  { color: "#c0503a", meaning: "edifici / tetti", kind: "edificio" },
  { color: "#8b5a2b", meaning: "legno: recinti, ponti sull'acqua", kind: "legno" },
  { color: "#ffd030", meaning: "personaggi ed eventi", kind: "evento" },
  { color: "#ff40c0", meaning: "porte, passaggi, uscite", kind: "porta" },
  { color: "#a060e0", meaning: "note e frecce", kind: "nota" },
  { color: "#000000", meaning: "contorni", kind: "contorno" },
  { color: "#ffffff", meaning: "", kind: "vuoto" },
];

const RGB = PALETTE.map((entry) => ({
  kind: entry.kind,
  rgb: [1, 3, 5].map((index) => parseInt(entry.color.slice(index, index + 2), 16)) as [number, number, number],
}));

/** Colore della tavolozza più vicino; `undefined` se il pixel è trasparente o troppo diverso da tutti. */
export function sketchKindOf(r: number, g: number, b: number, a: number, tolerance = 60): SketchKind | undefined {
  if (a < 128) return undefined;
  let best: SketchKind | undefined;
  let bestDistance = tolerance * tolerance;
  for (const entry of RGB) {
    const distance = (entry.rgb[0] - r) ** 2 + (entry.rgb[1] - g) ** 2 + (entry.rgb[2] - b) ** 2;
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = entry.kind;
    }
  }
  return best;
}
