import { StrictMode, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Direction } from "@poketrole/map-format";
import { loadProject, type Project } from "./project.ts";
import { Scene } from "./scene.tsx";
import { interact, move, newSession, takeTurn } from "./session.ts";
import "./style.css";

const directions = new Map<string, Direction>([
  ["ArrowUp", "up"], ["ArrowDown", "down"], ["ArrowLeft", "left"], ["ArrowRight", "right"],
]);

function Game({ project }: { project: Project }) {
  const [session, setSession] = useState(() => newSession(project));
  const [saveError, setSaveError] = useState(false);
  const screen = useRef<HTMLCanvasElement>(null);
  const { progress, notices } = session;
  const notice = notices[0];
  const map = project.maps.get(progress.position.mapId)!;
  const creature = notice?.kind === "encounter" && project.catalog.encounters.find(({ id }) => id === notice.id);
  const items = project.catalog.items.filter(({ id }) => progress.items.includes(id));
  const captures = project.catalog.encounters.filter(({ id }) => progress.captures.includes(id));

  useEffect(() => {
    try {
      localStorage.setItem(project.key, JSON.stringify(progress));
    } catch {
      setSaveError(true);
    }
  }, [project.key, progress]);

  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    const facing = directions.get(event.key);
    if (facing) {
      event.preventDefault();
      setSession((current) => move(project, current, facing));
    } else if (event.key.toLowerCase() === "e" || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) setSession((current) => interact(project, current));
    }
  }

  function act(action: "attack" | "capture" | "leave") {
    setSession((current) => takeTurn(project, current, action));
    screen.current?.focus();
  }

  return (
    <>
      <section aria-label="Esplorazione">
        <h2>{map.name}</h2>
        <Scene project={project} progress={progress} screen={screen} handleKey={handleKey} />
        {notice?.kind === "text" && (
          <div className="event">
            <p role="status">{notice.text}</p>
            <button type="button" onClick={() => {
              setSession((current) => interact(project, current));
              screen.current?.focus();
            }}>Continua</button>
          </div>
        )}
        {notice?.kind === "encounter" && creature && (
          <div className="event" aria-label="Incontro">
            <p role="status">{creature.name} · Energia {notice.health}/3 · La tua energia {notice.stamina}/3</p>
            <div className="actions">
              <button type="button" onClick={() => act("attack")}>Attacca</button>
              <button type="button" disabled={notice.health > 1} onClick={() => act("capture")}>Cattura</button>
              <button type="button" onClick={() => act("leave")}>Fuggi</button>
            </div>
          </div>
        )}
      </section>
      <footer>
        <span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> Movimento</span>
        <span><kbd>E</kbd> Interagisci</span>
      </footer>
      {(items.length > 0 || captures.length > 0) && (
        <aside aria-label="Progressi">
          {items.length > 0 && <p><strong>Zaino</strong> {items.map(({ name }) => name).join(", ")}</p>}
          {captures.length > 0 && <p><strong>Creature</strong> {captures.map(({ name }) => name).join(", ")}</p>}
        </aside>
      )}
      {saveError && <p role="alert">Il browser non consente il salvataggio dei progressi.</p>}
    </>
  );
}

function App() {
  const [project, setProject] = useState<Project>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    void loadProject(controller.signal).then((project) => {
      if (!controller.signal.aborted) setProject(project);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      controller.abort();
      setError(error instanceof Error ? error.message : String(error));
    });
    return () => controller.abort();
  }, []);

  return (
    <main>
      <header>
        <h1>PoketRole</h1>
      </header>
      {project ? <Game project={project} /> :
        error ? <p role="alert">{error} Avvia il progetto con <code>npm run play</code>.</p> :
          <p role="status">Caricamento del progetto…</p>}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
