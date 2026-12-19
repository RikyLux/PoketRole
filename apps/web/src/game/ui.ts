import { play } from "./audio.ts";
import { drawText, LINE_HEIGHT, TEXT_BATTLE, TEXT_DARK, textWidth, wrap, type TextStyle } from "./font.ts";
import type { Game, Widget } from "./game.ts";

export const SCREEN_W = 240;
export const SCREEN_H = 160;

export type FrameStyle = "normale" | "lotta" | "cartello";

const FRAMES: Record<FrameStyle, { outline: string; border: string; light: string; fill: string }> = {
  normale: { outline: "#263746", border: "#638b8d", light: "#a8c9bc", fill: "#fcf4da" },
  lotta: { outline: "#263746", border: "#49697b", light: "#9bbdc2", fill: "#fcf4da" },
  cartello: { outline: "#513a36", border: "#a97452", light: "#e9c28d", fill: "#fff1d2" },
};

/** Riquadro con cornice in stile GBA: contorno scuro, doppio bordo chiaro e angoli smussati. */
export function drawWindow(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, style: FrameStyle = "normale") {
  const colors = FRAMES[style];
  context.fillStyle = colors.outline;
  context.fillRect(x + 2, y, w - 4, h);
  context.fillRect(x, y + 2, w, h - 4);
  context.fillRect(x + 1, y + 1, w - 2, h - 2);
  context.fillStyle = colors.border;
  context.fillRect(x + 2, y + 1, w - 4, h - 2);
  context.fillRect(x + 1, y + 2, w - 2, h - 4);
  context.fillStyle = colors.light;
  context.fillRect(x + 3, y + 2, w - 6, h - 4);
  context.fillRect(x + 2, y + 3, w - 4, h - 6);
  context.fillStyle = colors.border;
  context.fillRect(x + 4, y + 3, w - 8, h - 6);
  context.fillRect(x + 3, y + 4, w - 6, h - 8);
  context.fillStyle = colors.fill;
  context.fillRect(x + 5, y + 4, w - 10, h - 8);
  context.fillRect(x + 4, y + 5, w - 8, h - 10);
}

export function drawCursor(context: CanvasRenderingContext2D, x: number, y: number, style: TextStyle = TEXT_DARK) {
  drawText(context, "▶", x, y, style);
}

/** Classe base per widget che restituiscono un valore. */
export abstract class PromiseWidget<T> implements Widget {
  done = false;
  result: Promise<T>;
  private resolver!: (value: T) => void;

  constructor() {
    this.result = new Promise<T>((resolve) => { this.resolver = resolve; });
  }

  finish(value: T) {
    if (this.done) return;
    this.done = true;
    this.resolver(value);
  }

  abstract update(game: Game): void;
  abstract draw(context: CanvasRenderingContext2D, game: Game): void;
}

export type MessageOptions = {
  style?: "normale" | "lotta" | "cartello";
  /** Lascia il riquadro aperto quando il testo è finito (per domande Sì/No). */
  keepOpen?: boolean;
  /** Avanza da solo dopo N fotogrammi senza attendere A (lotta). */
  auto?: number;
};

/** Riquadro dei messaggi con scrittura progressiva, due righe per pagina e scorrimento. */
export class Message extends PromiseWidget<void> {
  private lines: string[];
  private line = 0;
  private shown = 0;
  private scroll = 0;
  private waitFrames = 0;
  private timer = 0;

  constructor(text: string, private options: MessageOptions = {}) {
    super();
    const style = options.style ?? "normale";
    this.lines = wrap(text, style === "lotta" ? 212 : 208);
  }

  private get speed() {
    return this.options.style === "lotta" ? 2 : 1;
  }

  private pageText() {
    return [this.lines[this.line] ?? "", this.lines[this.line + 1] ?? ""];
  }

  private pageLength() {
    const [first, second] = this.pageText();
    return [...first!].length + [...second!].length;
  }

  private complete() {
    return this.shown >= this.pageLength();
  }

  private isLast() {
    return this.line + 2 >= this.lines.length;
  }

  update(game: Game) {
    this.timer++;
    if (this.scroll > 0) {
      this.scroll -= 4;
      if (this.scroll <= 0) {
        this.scroll = 0;
        this.line += 1;
        this.shown = [...(this.lines[this.line] ?? "")].length;
      }
      return;
    }
    if (!this.complete()) {
      const fast = game.input.isHeld("a") || game.input.isHeld("b");
      const perFrame = game.options.textSpeed * this.speed * (fast ? 3 : 1);
      this.shown = Math.min(this.pageLength(), this.shown + perFrame);
      return;
    }
    this.waitFrames++;
    const advance = game.input.pressed("a") || game.input.pressed("b");
    const auto = this.options.auto !== undefined && this.waitFrames >= this.options.auto;
    if (this.isLast()) {
      if (this.options.keepOpen) {
        this.finish();
        return;
      }
      if (advance || auto) {
        if (advance && this.options.auto === undefined) play("select");
        this.finish();
      }
      return;
    }
    if (advance || auto) {
      if (advance) play("select");
      this.waitFrames = 0;
      if (this.lines[this.line + 1] !== undefined) this.scroll = LINE_HEIGHT;
      else this.line += 2;
    }
  }

  draw(context: CanvasRenderingContext2D, game: Game) {
    const style = this.options.style ?? "normale";
    const battle = style === "lotta";
    if (!battle) drawWindow(context, 2, 112, 236, 46, style === "cartello" ? "cartello" : "normale");
    const x = battle ? 12 : 13;
    const top = battle ? 121 : 120;
    const text = battle ? TEXT_BATTLE : TEXT_DARK;
    context.save();
    context.beginPath();
    context.rect(0, top - 3, SCREEN_W, 34);
    context.clip();
    let remaining = Math.floor(this.shown);
    const [first, second] = this.pageText();
    const offset = -(LINE_HEIGHT - this.scroll) % LINE_HEIGHT;
    const scrolling = this.scroll > 0;
    const y0 = top + (scrolling ? offset : 0);
    drawText(context, first!, x, y0, text, remaining);
    remaining -= [...first!].length;
    if (remaining > 0 || scrolling) drawText(context, second!, x, y0 + LINE_HEIGHT, text, scrolling ? Infinity : remaining);
    context.restore();
    const waiting = this.complete() && !this.scroll && !(this.isLast() && this.options.keepOpen) && this.options.auto === undefined;
    if (waiting && Math.floor(game.frame / 16) % 2 === 0) {
      const lastLine = this.lines[this.line + 1] !== undefined ? second! : first!;
      const lineY = this.lines[this.line + 1] !== undefined ? top + LINE_HEIGHT : top;
      drawText(context, "▼", Math.min(222, x + textWidth(lastLine) + 3), lineY + 2, battle ? { color: "#f8f8f8", shadow: "#505868" } : { color: "#e04030", shadow: "#f8b8a0" });
    }
  }
}

/** Menu a lista generico: restituisce l'indice scelto o -1 se annullato. */
export class ListMenu extends PromiseWidget<number> {
  cursor: number;
  constructor(
    public items: string[],
    public box: { x: number; y: number; w: number; h?: number },
    private options: { cancel?: boolean; start?: number; style?: FrameStyle; columns?: number; lineHeight?: number; onMove?: (index: number) => void; extra?: (context: CanvasRenderingContext2D, index: number) => void } = {},
  ) {
    super();
    this.cursor = options.start ?? 0;
  }

  get height() {
    const rows = Math.ceil(this.items.length / (this.options.columns ?? 1));
    return this.box.h ?? rows * (this.options.lineHeight ?? 16) + 12;
  }

  update(game: Game) {
    const columns = this.options.columns ?? 1;
    const count = this.items.length;
    const before = this.cursor;
    if (columns === 1) {
      if (game.input.repeat("up")) this.cursor = (this.cursor - 1 + count) % count;
      if (game.input.repeat("down")) this.cursor = (this.cursor + 1) % count;
    } else {
      if (game.input.repeat("left") && this.cursor % columns > 0) this.cursor--;
      if (game.input.repeat("right") && this.cursor % columns < columns - 1 && this.cursor + 1 < count) this.cursor++;
      if (game.input.repeat("up") && this.cursor - columns >= 0) this.cursor -= columns;
      if (game.input.repeat("down") && this.cursor + columns < count) this.cursor += columns;
    }
    if (before !== this.cursor) {
      play("cursor");
      this.options.onMove?.(this.cursor);
    }
    if (game.input.pressed("a")) {
      play("select");
      this.finish(this.cursor);
    } else if (game.input.pressed("b") && this.options.cancel !== false) {
      play("select");
      this.finish(-1);
    }
  }

  draw(context: CanvasRenderingContext2D) {
    const { x, y, w } = this.box;
    const columns = this.options.columns ?? 1;
    const lineHeight = this.options.lineHeight ?? 16;
    drawWindow(context, x, y, w, this.height, this.options.style ?? "normale");
    const columnWidth = (w - 16) / columns;
    this.items.forEach((item, index) => {
      const cx = x + 16 + (index % columns) * columnWidth;
      const cy = y + 8 + Math.floor(index / columns) * lineHeight;
      drawText(context, item, cx, cy);
      if (index === this.cursor) drawCursor(context, cx - 9, cy);
    });
    this.options.extra?.(context, this.cursor);
  }
}

/** Domanda Sì/No accanto al riquadro dei messaggi. */
export function yesNo(game: Game, battle = false) {
  const menu = new ListMenu(["SÌ", "NO"], { x: battle ? 176 : 182, y: battle ? 64 : 72, w: battle ? 56 : 52 }, { style: battle ? "lotta" : "normale" });
  return game.show(menu).then((index) => index === 0);
}
