import { adjacent, advance, inside, type Position } from "@poketrole/game-engine";
import { direction, type Direction, type Point } from "@poketrole/map-format";
import type { Project } from "./project.ts";

type Progress = {
  position: Position;
  facing: Direction;
  items: string[];
  claimed: string[];
  captures: string[];
};
type Notice =
  | { kind: "text"; text: string }
  | { kind: "encounter"; id: string; stamina: number; health: number };
export type Session = { progress: Progress; notices: Notice[] };

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function newSession(project: Project): Session {
  let progress: Progress = {
    position: project.start, facing: "down", items: [], claimed: [], captures: [],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(project.key) ?? "null") as Partial<Progress> | null;
    const position = saved?.position;
    const map = position && project.maps.get(position.mapId);
    if (saved && position && map && Number.isInteger(position.x) && Number.isInteger(position.y) && inside(map, position)) {
      progress = {
        position,
        facing: direction.safeParse(saved.facing).data ?? "down",
        items: strings(saved.items),
        claimed: strings(saved.claimed),
        captures: strings(saved.captures),
      };
    }
  } catch {
    // Games can still run when browser storage is unavailable or invalid.
  }
  return { progress, notices: [] };
}

export function eventKey(map: string, event: string) {
  return `${map}/${event}`;
}

function activate(project: Project, session: Session, point: Point, on: "enter" | "interact"): Session {
  const { position } = session.progress;
  const map = project.maps.get(position.mapId)!;
  const events = map.events.filter((event) => event.on === on && event.x === point.x && event.y === point.y);
  if (!events.length) return session;

  const progress = { ...session.progress };
  const notices: Notice[] = [];
  for (const event of events) {
    const key = eventKey(map.id, event.id);
    const alreadyClaimed = progress.claimed.includes(key);
    if (event.kind === "item" && alreadyClaimed) continue;

    for (const action of event.actions) {
      switch (action.type) {
        case "dialogue": {
          const dialogue = project.catalog.dialogues.find(({ id }) => id === action.dialogueId)!;
          notices.push(...dialogue.lines.map((text): Notice => ({ kind: "text", text })));
          break;
        }
        case "give-item": {
          if (alreadyClaimed) break;
          const item = project.catalog.items.find(({ id }) => id === action.itemId)!;
          if (!progress.items.includes(item.id)) progress.items = [...progress.items, item.id];
          if (!progress.claimed.includes(key)) progress.claimed = [...progress.claimed, key];
          notices.push({ kind: "text", text: `Hai raccolto ${item.name}.` });
          break;
        }
        case "encounter":
          notices.push({ kind: "encounter", id: action.encounterId, stamina: 3, health: 3 });
          break;
      }
    }
  }
  return { progress, notices };
}

export function move(project: Project, session: Session, facing: Direction): Session {
  if (session.notices.length) return session;
  const previous = session.progress.position;
  const position = advance(project.maps, previous, facing);
  const next = { ...session, progress: { ...session.progress, position, facing } };
  return position === previous ? next : activate(project, next, position, "enter");
}

export function interact(project: Project, session: Session): Session {
  const [notice, ...rest] = session.notices;
  if (notice) return notice.kind === "text" ? { ...session, notices: rest } : session;
  const { position, facing } = session.progress;
  return activate(project, session, adjacent(position, facing), "interact");
}

export function takeTurn(project: Project, session: Session, action: "attack" | "capture" | "leave"): Session {
  const [encounter, ...rest] = session.notices;
  if (encounter?.kind !== "encounter") return session;
  if (action === "leave") return { ...session, notices: rest };

  const creature = project.catalog.encounters.find(({ id }) => id === encounter.id)!;
  if (action === "capture") {
    if (encounter.health > 1) return session;
    const { captures } = session.progress;
    const progress = { ...session.progress, captures: captures.includes(creature.id) ? captures : [...captures, creature.id] };
    return { progress, notices: [{ kind: "text", text: `Hai catturato ${creature.name}.` }, ...rest] };
  }

  const health = encounter.health - 1;
  if (health === 0) {
    return { ...session, notices: [{ kind: "text", text: `${creature.name} si ritira.` }, ...rest] };
  }
  const stamina = encounter.stamina - 1;
  return { ...session, notices: [{ ...encounter, health, stamina }, ...rest] };
}
