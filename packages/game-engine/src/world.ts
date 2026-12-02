import type { Connection, Direction, MapData, Point } from "@poketrole/map-format";

export type Position = Point & { mapId: string };
const steps: Record<Direction, Point> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};

export function adjacent({ x, y }: Point, direction: Direction): Point {
  const delta = steps[direction];
  return { x: x + delta.x, y: y + delta.y };
}

export function inside(map: Pick<MapData, "width" | "height">, { x, y }: Point): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function cellAt(map: MapData, point: Point) {
  return inside(map, point) ? map.cells[point.y * map.width + point.x] : undefined;
}

export function edgeOverlap(from: MapData, to: MapData, connection: Connection): boolean {
  const horizontal = connection.direction === "up" || connection.direction === "down";
  const fromLength = horizontal ? from.width : from.height;
  const toLength = horizontal ? to.width : to.height;
  return connection.offset < fromLength && connection.offset + toLength > 0;
}

export function advance(maps: ReadonlyMap<string, MapData>, from: Position, direction: Direction): Position {
  const source = maps.get(from.mapId);
  const origin = source && cellAt(source, from);
  if (!source || !origin) return from;

  const delta = steps[direction];
  let point = adjacent(from, direction);
  let destination = source;
  if (!inside(source, point)) {
    const connection = source.connections.find((candidate) => {
      if (candidate.direction !== direction) return false;
      const target = maps.get(candidate.toMap);
      if (!target) return false;
      const coordinate = delta.x ? from.y : from.x;
      const length = delta.x ? target.height : target.width;
      return coordinate >= candidate.offset && coordinate < candidate.offset + length;
    });
    if (!connection) return from;
    destination = maps.get(connection.toMap)!;
    point = delta.x
      ? { x: delta.x > 0 ? 0 : destination.width - 1, y: from.y - connection.offset }
      : { x: from.x - connection.offset, y: delta.y > 0 ? 0 : destination.height - 1 };
  }

  const cell = cellAt(destination, point);
  if (!cell) return from;
  if (destination.events.some((event) => event.kind === "npc" && event.x === point.x && event.y === point.y)) return from;
  const door = destination.warps.find((warp) =>
    warp.x === point.x && warp.y === point.y && (warp.elevation === 0 || warp.elevation === cell.elevation),
  );
  if (door) {
    const arrival = maps.get(door.toMap)?.warps.find((warp) => warp.id === door.toWarp);
    return arrival ? { mapId: door.toMap, x: arrival.x, y: arrival.y } : from;
  }

  const sameLevel = cell.elevation === origin.elevation;
  const anyLevel = [0, 15].includes(cell.elevation) || [0, 15].includes(origin.elevation);
  if (cell.collision !== 0 || (!sameLevel && !anyLevel)) return from;
  return { mapId: destination.id, ...point };
}
