/** Pagina Risorse: gestione di tileset, animazioni, sprite e immagini del progetto. */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AiButton, AiStudio, type AiKind } from "../shared/ai-studio.tsx";
import { loadChiediAI } from "../shared/chiedi-ai.ts";
import { AnimationsTab } from "./animazioni.tsx";
import { ImagesTab, LibraryTab } from "./immagini.tsx";
import { SpriteTab } from "./sprite.tsx";
import { isPng, store, useStore, type Tab } from "./store.ts";
import { TilesetTab } from "./tileset.tsx";
import "./risorse.css";

const TABS: { id: Tab; label: string; count: () => number | string }[] = [
  { id: "tileset", label: "Tileset", count: () => store.tilesets.size },
  { id: "animazioni", label: "Animazioni", count: () => Object.keys(store.game.animazioni ?? {}).length + [...store.tilesets.values()].reduce((sum, doc) => sum + (doc.data.tiles ?? []).filter((tile) => tile.animation?.length).length, 0) },
  { id: "sprite", label: "Sprite", count: () => Object.keys(store.game.sprite ?? {}).length },
  { id: "immagini", label: "Immagini", count: () => store.files.filter(isPng).length },
  { id: "libreria", label: "Libreria GBA", count: () => store.library ? store.library.files.length : "" },
];

const AI_APP = "PoketRole · Risorse";
const AI_KIND: Record<Tab, AiKind> = { tileset: "tile", animazioni: "animazione", sprite: "sprite", immagini: "altro", libreria: "altro" };

/** Dove si trova l'utente nella pagina Risorse: lo riceve l'AI insieme alla richiesta. */
function aiContext() {
  const focus = store.focus && store.focus.tab === store.tab ? JSON.stringify(store.focus) : "";
  return [
    "Pagina: gestione delle risorse di PoketRole (apps/web/src/risorse): tileset, animazioni, sprite e immagini.",
    `Scheda aperta: ${store.tab}${focus ? ` (${focus})` : ""}.`,
    `Sprite in gioco.json: ${Object.keys(store.game.sprite ?? {}).length}; animazioni: ${Object.keys(store.game.animazioni ?? {}).length}; tileset: ${[...store.tilesets.keys()].join(", ")}.`,
  ].join("\n");
}

async function saveBeforeAi() {
  if (!store.dirtyCount) return true;
  if (!window.confirm(`Ci sono ${store.dirtyCount} modifiche non salvate e l'AI lavora sui file sul disco. Salvare prima di continuare?`)) return false;
  await store.saveAll();
  return !store.dirtyCount;
}

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

function App() {
  const editor = useStore();
  const [ai, setAi] = useState<{ open: boolean; kind?: AiKind }>({ open: false });

  useEffect(() => {
    void editor.load();
    void loadChiediAI(AI_APP);
    const key = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const letter = event.key.toLowerCase();
      if (letter === "s") {
        event.preventDefault();
        void editor.saveAll();
      } else if (letter === "z" && !typing(event.target)) {
        event.preventDefault();
        if (event.shiftKey) editor.redo();
        else editor.undo();
      } else if (letter === "y" && !typing(event.target)) {
        event.preventDefault();
        editor.redo();
      }
    };
    const leave = (event: BeforeUnloadEvent) => {
      if (store.dirtyCount) event.preventDefault();
    };
    addEventListener("keydown", key);
    addEventListener("beforeunload", leave);
    return () => {
      removeEventListener("keydown", key);
      removeEventListener("beforeunload", leave);
    };
  }, []);

  if (editor.error) return <div className="schermo-errore"><h1>Risorse non disponibili</h1><p>{editor.error}</p></div>;
  if (!editor.ready) return <div className="schermo-errore"><p>Caricamento del progetto…</p></div>;

  return (
    <div className="app">
      <header className="testata">
        <h1>PoketRole <span>Risorse</span></h1>
        <nav className="schede">
          {TABS.map((tab) => (
            <button key={tab.id} className={editor.tab === tab.id ? "attivo" : ""} onClick={() => editor.setTab(tab.id)}>
              {tab.label} <small>{tab.count()}</small>
            </button>
          ))}
        </nav>
        <span className="spazio" />
        <button onClick={() => editor.undo()} title="Annulla (Ctrl+Z)">↶</button>
        <button onClick={() => editor.redo()} title="Ripeti (Ctrl+Y)">↷</button>
        <button className={editor.dirtyCount ? "primario" : ""} disabled={!editor.dirtyCount} onClick={() => editor.saveAll()} title="Salva (Ctrl+S)">
          Salva{editor.dirtyCount ? ` (${editor.dirtyCount})` : ""}
        </button>
        <AiButton onClick={() => setAi({ open: true, kind: ai.kind ?? AI_KIND[editor.tab] })} />
        <a className="bottone" href="./editor.html">Editor mappe</a>
        <a className="bottone" href="./index.html">Gioca</a>
      </header>
      <main className="corpo">
        {editor.tab === "tileset" && <TilesetTab />}
        {editor.tab === "animazioni" && <AnimationsTab />}
        {editor.tab === "sprite" && <SpriteTab />}
        {editor.tab === "immagini" && <ImagesTab />}
        {editor.tab === "libreria" && <LibraryTab />}
      </main>
      <footer className="stato">
        <span>{editor.busy ? "⏳ " : ""}{editor.status}</span>
        <span className="spazio" />
        <span className="nota">{editor.root}</span>
      </footer>
      {ai.kind && (
        <AiStudio open={ai.open} app={AI_APP} kind={ai.kind} context={aiContext} beforeSend={saveBeforeAi} onClose={() => setAi({ ...ai, open: false })} />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
