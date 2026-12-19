/** Piccole grafiche in pixel art generate da codice (nessun asset esterno). */

function sprite(rows: string[], palette: Record<string, string>) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...rows.map((row) => row.length));
  canvas.height = rows.length;
  const context = canvas.getContext("2d")!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]!];
      if (!color) continue;
      context.fillStyle = color;
      context.fillRect(x, y, 1, 1);
    }
  });
  return canvas;
}

let cached: ReturnType<typeof build> | undefined;

function build() {
  const outline = { k: "#303030", w: "#f8f8f8", r: "#e83820", g: "#c8c8c8" };
  const exclaim = sprite([
    "..kkkkkkkk..",
    ".kwwwwwwwwk.",
    "kwwwwrrwwwwk",
    "kwwwwrrwwwwk",
    "kwwwwrrwwwwk",
    "kwwwwrrwwwwk",
    "kwwwwrrwwwwk",
    "kwwwwwwwwwwk",
    "kwwwwrrwwwwk",
    ".kwwwrrwwwk.",
    "..kkkwwkkkk.",
    "....kwk.....",
    ".....k......",
  ], outline);
  // Lumisfera: sfera di cattura originale (cupola turchese, fascia dorata, gemma lime).
  const sphere = sprite([
    "...kkkk...",
    "..kttttk..",
    ".kttTTttk.",
    "kttTTttttk",
    "kyyyLLyyyk",
    "kyyLllLyyk",
    "kcccLLccck",
    ".kccccccck",
    "..kccccck.",
    "...kkkk...",
  ], { k: "#203038", t: "#30a8a0", T: "#90e8d8", y: "#e8b830", L: "#a8e048", l: "#f0f8c0", c: "#f0ece0" });
  const sphereOpen = sprite([
    "..kkkkkk..",
    ".kttTTttk.",
    "kttTTttttk",
    "kyyyyyyyyk",
    "..........",
    "kyyyLLyyyk",
    "kcccLLccck",
    ".kccccccck",
    "..kccccck.",
    "...kkkk...",
  ], { k: "#203038", t: "#30a8a0", T: "#90e8d8", y: "#e8b830", L: "#a8e048", c: "#f0ece0" });
  const itemBall = sprite([
    "....kkkk....",
    "..kkttttkk..",
    ".kttTTttttk.",
    ".ktTTttttTk.",
    "kttTtttttttk",
    "kyyyyLLyyyyk",
    "kyyyLllLyyyk",
    "kccccLLcccck",
    ".kcccccccck.",
    ".kcccccccgk.",
    "..kkccccgk..",
    "....kkkk....",
  ], { k: "#203038", t: "#30a8a0", T: "#90e8d8", y: "#e8b830", L: "#a8e048", l: "#f0f8c0", c: "#f0ece0", g: "#c0b8a8" });
  const heart = sprite([
    ".kk.kk.",
    "krrkrrk",
    "krrrrrk",
    ".krrrk.",
    "..krk..",
    "...k...",
  ], outline);
  return { exclaim, sphere, sphereOpen, itemBall, heart };
}

export function art() {
  return (cached ??= build());
}

/** Ellisse in pixel art (per ombre e piattaforme). */
export function pixelEllipse(context: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string) {
  context.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    context.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
  }
}
