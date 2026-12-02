import { useEffect, useRef, type KeyboardEventHandler, type RefObject } from "react";
import { TILE_SIZE } from "@poketrole/map-format";
import type { Project } from "./project.ts";
import { eventKey, type Session } from "./session.ts";

type SceneProps = {
  project: Project;
  progress: Session["progress"];
  handleKey: KeyboardEventHandler<HTMLCanvasElement>;
  screen: RefObject<HTMLCanvasElement | null>;
};

export function Scene({ project, progress, handleKey, screen }: SceneProps) {
  const { position, claimed } = progress;
  const { data, tiles, atlas } = project.views.get(position.mapId)!;
  const columns = Math.min(data.width, 20);
  const rows = Math.min(data.height, 14);
  const originX = Math.max(0, Math.min(position.x - Math.floor(columns / 2), data.width - columns));
  const originY = Math.max(0, Math.min(position.y - Math.floor(rows / 2), data.height - rows));
  const timeOrigin = useRef(performance.now());

  useEffect(() => { screen.current?.focus(); }, [screen]);
  useEffect(() => {
    const context = screen.current?.getContext("2d");
    if (!context) return;
    const atlasColumns = tiles.tilesets[0].columns;
    const animations = new Map(data.animations.map(({ index, frames }) => [
      index, { frames, duration: frames.reduce((duration, frame) => duration + frame.duration, 0) },
    ]));
    const actors = data.events
      .filter((event) => event.spriteId && !(event.kind === "item" && claimed.includes(eventKey(data.id, event.id))))
      .map(({ x, y, spriteId }) => ({ x, y, spriteId: spriteId! }));
    actors.push({ ...position, spriteId: project.avatar });
    actors.sort((first, second) => first.y - second.y);
    let request = 0;

    function draw(now: number) {
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.fillStyle = tiles.backgroundcolor;
      context.fillRect(0, 0, columns * TILE_SIZE, rows * TILE_SIZE);

      function layer(name: string) {
        const cells = tiles.layers.find((layer) => layer.name === name)?.data;
        if (!context || !cells) return;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < columns; x++) {
            const gid = cells[(originY + y) * data.width + originX + x];
            if (!gid) continue;
            let tile = gid - 1;
            const animation = animations.get(gid);
            if (animation) {
              let time = (now - timeOrigin.current) % animation.duration;
              for (const frame of animation.frames) {
                if (time < frame.duration) {
                  tile = frame.tileid;
                  break;
                }
                time -= frame.duration;
              }
            }
            context.drawImage(
              atlas, (tile % atlasColumns) * TILE_SIZE, Math.floor(tile / atlasColumns) * TILE_SIZE,
              TILE_SIZE, TILE_SIZE, x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE,
            );
          }
        }
      }

      layer("ground");
      layer("detail");
      for (const { x, y, spriteId } of actors) {
        const frame = project.frames.get(spriteId)!;
        context.drawImage(
          project.sprites, frame.x, frame.y, frame.w, frame.h,
          (x - originX) * TILE_SIZE + Math.floor((TILE_SIZE - frame.w) / 2),
          (y - originY + 1) * TILE_SIZE - frame.h, frame.w, frame.h,
        );
      }
      layer("overhead");
      if (animations.size) request = requestAnimationFrame(draw);
    }

    draw(performance.now());
    return () => cancelAnimationFrame(request);
  }, [screen, atlas, tiles, data, project, position, claimed, columns, rows, originX, originY]);

  return <canvas
    ref={screen}
    aria-label="Mappa di gioco"
    tabIndex={0}
    onKeyDown={handleKey}
    width={columns * TILE_SIZE}
    height={rows * TILE_SIZE}
  />;
}
