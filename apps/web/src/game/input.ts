export type Button = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";

const KEYMAP: Record<string, Button> = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right",
  KeyZ: "a", Space: "a", KeyE: "a", KeyX: "b", Escape: "b", Backspace: "b", ShiftLeft: "b",
  Enter: "start", NumpadEnter: "start", ShiftRight: "select", Tab: "select",
};

/** Stato dei pulsanti campionato una volta per fotogramma logico (60 al secondo). */
export class Input {
  private down = new Set<Button>();
  private latched = new Set<Button>();
  private held = new Map<Button, number>();
  private pressedNow = new Set<Button>();
  private gamepadPrevious = new Set<Button>();

  constructor(target: HTMLElement | Window) {
    target.addEventListener("keydown", (event) => {
      const button = KEYMAP[(event as KeyboardEvent).code];
      if (!button) return;
      event.preventDefault();
      if (!this.down.has(button)) this.latched.add(button);
      this.down.add(button);
    });
    target.addEventListener("keyup", (event) => {
      const button = KEYMAP[(event as KeyboardEvent).code];
      if (button) this.down.delete(button);
    });
    window.addEventListener("blur", () => this.down.clear());
  }

  /** Simula la pressione di un pulsante (usato dai controlli touch e dai test). */
  press(button: Button) {
    if (!this.down.has(button)) this.latched.add(button);
    this.down.add(button);
  }

  release(button: Button) {
    this.down.delete(button);
  }

  private pollGamepad(): Set<Button> {
    const result = new Set<Button>();
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const b = (index: number) => pad.buttons[index]?.pressed;
      if (b(12) || (pad.axes[1] ?? 0) < -0.5) result.add("up");
      if (b(13) || (pad.axes[1] ?? 0) > 0.5) result.add("down");
      if (b(14) || (pad.axes[0] ?? 0) < -0.5) result.add("left");
      if (b(15) || (pad.axes[0] ?? 0) > 0.5) result.add("right");
      if (b(0)) result.add("a");
      if (b(1)) result.add("b");
      if (b(9)) result.add("start");
      if (b(8)) result.add("select");
    }
    return result;
  }

  /** Da chiamare all'inizio di ogni fotogramma logico. */
  update() {
    const pad = this.pollGamepad();
    this.pressedNow = new Set(this.latched);
    for (const button of pad) if (!this.gamepadPrevious.has(button)) this.pressedNow.add(button);
    this.gamepadPrevious = pad;
    this.latched.clear();
    const all: Button[] = ["up", "down", "left", "right", "a", "b", "start", "select"];
    for (const button of all) {
      if (this.isHeld(button)) this.held.set(button, (this.held.get(button) ?? 0) + 1);
      else this.held.delete(button);
    }
  }

  isHeld(button: Button) {
    return this.down.has(button) || this.gamepadPrevious.has(button);
  }

  pressed(button: Button) {
    return this.pressedNow.has(button);
  }

  /** Premuto ora oppure tenuto premuto con ripetizione (per i cursori dei menu). */
  repeat(button: Button) {
    if (this.pressedNow.has(button)) return true;
    const frames = this.held.get(button) ?? 0;
    return frames > 24 && frames % 6 === 0;
  }

  heldFrames(button: Button) {
    return this.held.get(button) ?? 0;
  }

  /** Direzione tenuta premuta: privilegia l'ultima premuta. */
  direction(): "up" | "down" | "left" | "right" | undefined {
    let best: "up" | "down" | "left" | "right" | undefined;
    let shortest = Infinity;
    for (const button of ["up", "down", "left", "right"] as const) {
      const frames = this.held.get(button);
      if (frames !== undefined && frames < shortest) {
        shortest = frames;
        best = button;
      }
    }
    return best;
  }

  clear() {
    this.pressedNow.clear();
    this.latched.clear();
  }
}
