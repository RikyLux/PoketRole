/**
 * Font bitmap proporzionale in stile GBA. Ogni glifo è descritto da una riga di partenza
 * (0 = cima delle maiuscole) e dalle righe di pixel ('#' pieno, '.' vuoto).
 * Le minuscole occupano le righe 3–8, le discendenti arrivano alla riga 10.
 */
type Glyph = { top: number; rows: string[] };

const G = (top: number, ...rows: string[]): Glyph => ({ top, rows });

const glyphs: Record<string, Glyph> = {
  A: G(0, ".###.", "#...#", "#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"),
  B: G(0, "####.", "#...#", "#...#", "#...#", "####.", "#...#", "#...#", "#...#", "####."),
  C: G(0, ".###.", "#...#", "#....", "#....", "#....", "#....", "#....", "#...#", ".###."),
  D: G(0, "###..", "#..#.", "#...#", "#...#", "#...#", "#...#", "#...#", "#..#.", "###.."),
  E: G(0, "#####", "#....", "#....", "#....", "####.", "#....", "#....", "#....", "#####"),
  F: G(0, "#####", "#....", "#....", "#....", "####.", "#....", "#....", "#....", "#...."),
  G: G(0, ".###.", "#...#", "#....", "#....", "#.###", "#...#", "#...#", "#...#", ".####"),
  H: G(0, "#...#", "#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#", "#...#"),
  I: G(0, "###", ".#.", ".#.", ".#.", ".#.", ".#.", ".#.", ".#.", "###"),
  J: G(0, "..###", "...#.", "...#.", "...#.", "...#.", "...#.", "#..#.", "#..#.", ".##.."),
  K: G(0, "#...#", "#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#", "#...#"),
  L: G(0, "#....", "#....", "#....", "#....", "#....", "#....", "#....", "#....", "#####"),
  M: G(0, "#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#", "#...#", "#...#"),
  N: G(0, "#...#", "##..#", "##..#", "#.#.#", "#.#.#", "#..##", "#..##", "#...#", "#...#"),
  O: G(0, ".###.", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."),
  P: G(0, "####.", "#...#", "#...#", "#...#", "####.", "#....", "#....", "#....", "#...."),
  Q: G(0, ".###.", "#...#", "#...#", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"),
  R: G(0, "####.", "#...#", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#", "#...#"),
  S: G(0, ".###.", "#...#", "#....", "#....", ".###.", "....#", "....#", "#...#", ".###."),
  T: G(0, "#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."),
  U: G(0, "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."),
  V: G(0, "#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", ".#.#.", ".#.#.", "..#.."),
  W: G(0, "#...#", "#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", "##.##", "#...#"),
  X: G(0, "#...#", "#...#", ".#.#.", ".#.#.", "..#..", ".#.#.", ".#.#.", "#...#", "#...#"),
  Y: G(0, "#...#", "#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#..", "..#.."),
  Z: G(0, "#####", "....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#....", "#####"),

  a: G(3, ".###.", "....#", ".####", "#...#", "#..##", ".##.#"),
  b: G(0, "#....", "#....", "#....", "#.##.", "##..#", "#...#", "#...#", "##..#", "#.##."),
  c: G(3, ".###.", "#...#", "#....", "#....", "#...#", ".###."),
  d: G(0, "....#", "....#", "....#", ".##.#", "#..##", "#...#", "#...#", "#..##", ".##.#"),
  e: G(3, ".###.", "#...#", "#####", "#....", "#...#", ".###."),
  f: G(0, "..##", ".#..", ".#..", "####", ".#..", ".#..", ".#..", ".#..", ".#.."),
  g: G(3, ".####", "#...#", "#...#", "#..##", ".##.#", "....#", "#...#", ".###."),
  h: G(0, "#....", "#....", "#....", "#.##.", "##..#", "#...#", "#...#", "#...#", "#...#"),
  i: G(1, "#", ".", "#", "#", "#", "#", "#", "#"),
  j: G(1, "..#", "...", "..#", "..#", "..#", "..#", "..#", "..#", "#.#", ".#."),
  k: G(0, "#...", "#...", "#...", "#..#", "#.#.", "##..", "##..", "#.#.", "#..#"),
  l: G(0, "#.", "#.", "#.", "#.", "#.", "#.", "#.", "#.", ".#"),
  m: G(3, "##.#.", "#.#.#", "#.#.#", "#.#.#", "#.#.#", "#.#.#"),
  n: G(3, "#.##.", "##..#", "#...#", "#...#", "#...#", "#...#"),
  o: G(3, ".###.", "#...#", "#...#", "#...#", "#...#", ".###."),
  p: G(3, "#.##.", "##..#", "#...#", "#...#", "##..#", "#.##.", "#....", "#...."),
  q: G(3, ".##.#", "#..##", "#...#", "#...#", "#..##", ".##.#", "....#", "....#"),
  r: G(3, "#.##", "##..", "#...", "#...", "#...", "#..."),
  s: G(3, ".###.", "#...#", ".##..", "...#.", "#...#", ".###."),
  t: G(1, ".#..", ".#..", "####", ".#..", ".#..", ".#..", ".#..", "..##"),
  u: G(3, "#...#", "#...#", "#...#", "#...#", "#..##", ".##.#"),
  v: G(3, "#...#", "#...#", "#...#", ".#.#.", ".#.#.", "..#.."),
  w: G(3, "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."),
  x: G(3, "#...#", ".#.#.", "..#..", "..#..", ".#.#.", "#...#"),
  y: G(3, "#...#", "#...#", "#...#", "#..##", ".##.#", "....#", "#...#", ".###."),
  z: G(3, "#####", "...#.", "..#..", ".#...", "#....", "#####"),

  "0": G(0, ".###.", "#...#", "#...#", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."),
  "1": G(0, "..#..", ".##..", "#.#..", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"),
  "2": G(0, ".###.", "#...#", "....#", "....#", "...#.", "..#..", ".#...", "#....", "#####"),
  "3": G(0, ".###.", "#...#", "....#", "....#", "..##.", "....#", "....#", "#...#", ".###."),
  "4": G(0, "...#.", "..##.", ".#.#.", ".#.#.", "#..#.", "#####", "...#.", "...#.", "...#."),
  "5": G(0, "#####", "#....", "#....", "####.", "....#", "....#", "....#", "#...#", ".###."),
  "6": G(0, ".###.", "#...#", "#....", "#....", "####.", "#...#", "#...#", "#...#", ".###."),
  "7": G(0, "#####", "....#", "....#", "...#.", "...#.", "..#..", "..#..", "..#..", "..#.."),
  "8": G(0, ".###.", "#...#", "#...#", "#...#", ".###.", "#...#", "#...#", "#...#", ".###."),
  "9": G(0, ".###.", "#...#", "#...#", "#...#", ".####", "....#", "....#", "#...#", ".###."),

  " ": G(0, "..."),
  ".": G(7, "##", "##"),
  ",": G(7, "##", "##", ".#", "#."),
  "!": G(0, "#", "#", "#", "#", "#", "#", ".", "#", "#"),
  "?": G(0, ".###.", "#...#", "....#", "...#.", "..#..", "..#..", ".....", "..#..", "..#.."),
  "'": G(0, ".#", ".#", "#."),
  "’": G(0, ".#", ".#", "#."),
  "\"": G(0, "#.#", "#.#", "#.#"),
  "“": G(0, "#.#", "#.#", "#.#"),
  "”": G(0, "#.#", "#.#", "#.#"),
  ":": G(3, "#", "#", ".", ".", "#", "#"),
  ";": G(3, ".#", ".#", "..", "..", ".#", ".#", "#."),
  "-": G(4, "####"),
  "–": G(4, "#####"),
  "/": G(0, "....#", "....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#....", "#...."),
  "(": G(0, "..#", ".#.", "#..", "#..", "#..", "#..", "#..", ".#.", "..#"),
  ")": G(0, "#..", ".#.", "..#", "..#", "..#", "..#", "..#", ".#.", "#.."),
  "…": G(7, "#.#.#", "#.#.#"),
  "+": G(2, "..#..", "..#..", "#####", "..#..", "..#.."),
  "×": G(3, "#...#", ".#.#.", "..#..", ".#.#.", "#...#"),
  "=": G(3, "####", "....", "####"),
  "%": G(0, "##..#", "##..#", "...#.", "...#.", "..#..", ".#...", ".#...", "#..##", "#..##"),
  "$": G(0, "..#..", ".####", "#.#..", "#.#..", ".###.", "..#.#", "..#.#", "####.", "..#.."),
  "▶": G(1, "#...", "##..", "###.", "####", "###.", "##..", "#..."),
  "▼": G(3, "#######", ".#####.", "..###..", "...#..."),
  "▲": G(3, "...#...", "..###..", ".#####.", "#######"),
  "♂": G(0, "..###", "...##", "..#.#", ".###.", "#...#", "#...#", "#...#", ".###."),
  "♀": G(0, ".###.", "#...#", "#...#", "#...#", ".###.", "..#..", "#####", "..#..", "..#.."),
};

/** Aggiunge le vocali accentate combinando la lettera base con un accento. */
function accented(base: string, accent: "grave" | "acute", capital = false) {
  const glyph = glyphs[base]!;
  const width = Math.max(...glyph.rows.map((row) => row.length));
  const mark = accent === "grave" ? ["#.", ".#"] : [".#", "#."];
  const left = Math.max(0, Math.floor((width - 2) / 2));
  const pad = (row: string) => ".".repeat(left) + row + ".".repeat(Math.max(0, width - left - row.length));
  if (capital) return G(-3, ...mark.map(pad), ".".repeat(width), ...glyph.rows);
  // Minuscole: l'accento occupa le righe 0–1 sopra l'altezza x.
  const blank = glyph.top - 2;
  return G(0, ...mark.map(pad), ...Array.from({ length: blank }, () => ".".repeat(width)), ...glyph.rows);
}
glyphs["à"] = accented("a", "grave");
glyphs["è"] = accented("e", "grave");
glyphs["é"] = accented("e", "acute");
glyphs["ò"] = accented("o", "grave");
glyphs["ó"] = accented("o", "acute");
glyphs["ù"] = accented("u", "grave");
glyphs["ú"] = accented("u", "acute");
glyphs["ì"] = G(0, "#.", ".#", "..", ".#", ".#", ".#", ".#", ".#", ".#");
glyphs["í"] = G(0, ".#", "#.", "..", "#.", "#.", "#.", "#.", "#.", "#.");
glyphs["È"] = accented("E", "grave", true);
glyphs["É"] = accented("E", "acute", true);
glyphs["À"] = accented("A", "grave", true);
glyphs["Ò"] = accented("O", "grave", true);
glyphs["Ù"] = accented("U", "grave", true);
glyphs["Ì"] = accented("I", "grave", true);

/** Font piccolo 3×5 per etichette come "Lv" e "PS". */
const mini: Record<string, string[]> = {
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["###", "..#", "###", "#..", "###"],
  "3": ["###", "..#", ".##", "..#", "###"],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "###", "..#", "###"],
  "6": ["###", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", ".#.", ".#.", ".#."],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "###"],
  "/": ["..#", "..#", ".#.", "#..", "#.."],
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: [".##", "#..", "#..", "#..", ".##"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: [".##", "#..", "#.#", "#.#", ".##"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  N: ["##.", "#.#", "#.#", "#.#", "#.#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
  P: ["##.", "#.#", "##.", "#..", "#.."],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: [".##", "#..", ".#.", "..#", "##."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Z: ["###", "..#", ".#.", "#..", "###"],
  v: ["...", "#.#", "#.#", "#.#", ".#."],
  "$": [".##", "##.", ".#.", ".##", "##."],
  " ": ["..", "..", "..", "..", ".."],
  ":": [".", "#", ".", "#", "."],
};

export const LINE_HEIGHT = 16;

export function glyphFor(char: string): Glyph {
  return glyphs[char] ?? glyphs[char.normalize("NFD")[0] ?? "?"] ?? glyphs["?"]!;
}

export function charWidth(char: string) {
  return Math.max(...glyphFor(char).rows.map((row) => row.length)) + 1;
}

export function textWidth(text: string) {
  let width = 0;
  for (const char of text) width += charWidth(char);
  return Math.max(0, width - 1);
}

const cache = new Map<string, HTMLCanvasElement>();

function renderGlyph(char: string, color: string, shadow: string | null) {
  const key = `${char}|${color}|${shadow}`;
  let canvas = cache.get(key);
  if (canvas) return canvas;
  const glyph = glyphFor(char);
  const width = Math.max(...glyph.rows.map((row) => row.length));
  canvas = document.createElement("canvas");
  canvas.width = width + 2;
  canvas.height = 16;
  const context = canvas.getContext("2d")!;
  const offset = 3; // spazio per gli accenti delle maiuscole
  const paint = (dx: number, dy: number, fill: string) => {
    context.fillStyle = fill;
    glyph.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === "#") context.fillRect(x + dx, glyph.top + y + offset + dy, 1, 1);
      }
    });
  };
  if (shadow) {
    paint(1, 0, shadow);
    paint(0, 1, shadow);
    paint(1, 1, shadow);
  }
  paint(0, 0, color);
  cache.set(key, canvas);
  return canvas;
}

export type TextStyle = { color: string; shadow: string | null };

export const TEXT_DARK: TextStyle = { color: "#606060", shadow: "#d0d0c8" };
export const TEXT_WHITE: TextStyle = { color: "#f8f8f8", shadow: "#686868" };
export const TEXT_BATTLE: TextStyle = { color: "#f8f8f8", shadow: "#505868" };
export const TEXT_RED: TextStyle = { color: "#e03820", shadow: "#f8c8b0" };
export const TEXT_BLUE: TextStyle = { color: "#3058d8", shadow: "#a8c0f8" };

/** Disegna il testo con la cima delle maiuscole a `y`. Restituisce la larghezza. */
export function drawText(context: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle = TEXT_DARK, maxChars = Infinity) {
  let cursor = x;
  let count = 0;
  for (const char of text) {
    if (count++ >= maxChars) break;
    const canvas = renderGlyph(char, style.color, style.shadow);
    context.drawImage(canvas, Math.round(cursor), Math.round(y) - 3);
    cursor += charWidth(char);
  }
  return cursor - x;
}

/** Come drawText, ma se il testo supera `maxWidth` riduce la spaziatura tra le lettere. */
export function drawTextFit(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, style: TextStyle = TEXT_DARK, align: "left" | "right" = "left") {
  const natural = textWidth(text);
  if (natural <= maxWidth) {
    drawText(context, text, align === "right" ? x + maxWidth - natural : x, y, style);
    return;
  }
  const chars = [...text];
  const glyphWidths = chars.map((char) => charWidth(char) - 1);
  const ink = glyphWidths.reduce((sum, width) => sum + width, 0);
  const gap = chars.length > 1 ? Math.max(0, (maxWidth - ink) / (chars.length - 1)) : 0;
  let cursor = x;
  chars.forEach((char, index) => {
    drawText(context, char, Math.round(cursor), y, style);
    cursor += glyphWidths[index]! + (char === " " ? Math.max(gap, 2) : gap);
  });
}

export function drawTextRight(context: CanvasRenderingContext2D, text: string, right: number, y: number, style: TextStyle = TEXT_DARK) {
  drawText(context, text, right - textWidth(text), y, style);
}

export function drawMini(context: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  context.fillStyle = color;
  let cursor = x;
  for (const char of text) {
    const rows = mini[char] ?? mini[" "]!;
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) if (row[dx] === "#") context.fillRect(cursor + dx, y + dy, 1, 1);
    });
    cursor += rows[0]!.length + 1;
  }
  return cursor - x;
}

/** Spezza il testo in righe che stanno in `width` pixel. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate) <= width || !line) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}
