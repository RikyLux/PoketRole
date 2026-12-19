import type { FrameAnimationData, SpriteData } from "./data.ts";
import type { Direction } from "./tiled.ts";

export type FrameRect = { x: number; y: number; w: number; h: number };
type ImageSize = { width: number; height: number };

export const FACING_ROW: Record<Direction, number> = { giu: 0, sinistra: 1, destra: 2, su: 3 };
export const WALK_CYCLE = [1, 0, 2, 0] as const;

export function frameDuration(value: number) {
  return Number.isFinite(value) ? Math.max(1, value) : 1;
}

export function frameAt(durations: readonly number[], time: number, loop = true, total = durations.reduce((sum, duration) => sum + frameDuration(duration), 0)) {
  if (!total) return 0;
  const elapsed = Number.isFinite(time) ? Math.max(0, time) : 0;
  let remaining = loop ? elapsed % total : Math.min(elapsed, total - 1);
  for (let index = 0; index < durations.length - 1; index++) {
    const duration = frameDuration(durations[index]!);
    if (remaining < duration) return index;
    remaining -= duration;
  }
  return durations.length - 1;
}

export function gridCells(width: number, height: number, frameW: number, frameH: number): FrameRect[] {
  if (![width, height, frameW, frameH].every((value) => Number.isInteger(value) && value > 0)) return [];
  const columns = Math.floor(width / frameW);
  const rows = Math.floor(height / frameH);
  return Array.from({ length: columns * rows }, (_, index) => ({
    x: (index % columns) * frameW, y: Math.floor(index / columns) * frameH, w: frameW, h: frameH,
  }));
}

export function animationFrames(animation: FrameAnimationData, image?: ImageSize) {
  const cells = image ? gridCells(image.width, image.height, animation.larghezza, animation.altezza) : [];
  const order = animation.fotogrammi?.length ? animation.fotogrammi : cells.map((_, index) => index);
  const frames = order.flatMap((id, index) => {
    const rect = cells[id];
    return rect ? [{ rect, duration: frameDuration(animation.durate?.[index] ?? animation.durata) }] : [];
  });
  const durations = frames.map(({ duration }) => duration);
  return { cells, order, rects: frames.map(({ rect }) => rect), durations, total: durations.reduce((sum, duration) => sum + duration, 0) };
}

export function spriteFrame(sprite: SpriteData, image: ImageSize, time = 0, row = 0, column = 0): FrameRect | undefined {
  const count = sprite.camminata ? 3 : Math.max(1, Math.floor(sprite.fotogrammi ?? 1));
  const vertical = !sprite.camminata && sprite.verticale === true;
  const w = sprite.larghezza ?? Math.floor(image.width / (vertical ? 1 : count));
  const h = sprite.altezza ?? Math.floor(image.height / (sprite.camminata ? 4 : vertical ? count : 1));
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > image.width || h > image.height) return undefined;
  const columns = Math.floor(image.width / w);
  const rows = Math.floor(image.height / h);
  if (sprite.camminata) return { x: (column < columns ? column : 0) * w, y: (row < rows ? row : 0) * h, w, h };
  const frames = Math.min(count, vertical ? rows : columns);
  const index = Math.floor(Math.max(0, time) / frameDuration(sprite.durata ?? 200)) % frames;
  return { x: vertical ? 0 : index * w, y: vertical ? index * h : 0, w, h };
}
