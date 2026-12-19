/** Pagina Risorse: gestione di tileset, animazioni, sprite e immagini del progetto. */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AiButton, AiStudio, type AiKind } from "../shared/ai-studio.tsx";
import { loadChiediAI } from "../shared/chiedi-ai.ts";
import { StudioNav } from "../shared/studio.tsx";
import { AnimationsTab } from "./animazioni.tsx";
import { ImagesTab, LibraryTab } from "./immagini.tsx";
import { SpriteTab } from "./sprite.tsx";
import { isPng, store, useStore, type Tab } from "./store.ts";
import { TilesetTab } from "./tileset.tsx";
import "./risorse.css";

const TABS: { id: Tab; label: string; description: string; count: () => number | string }[] = [
  { id: "tileset", label: "Tileset", description: "Scegli un atlante e modifica le proprietà delle tile.", count: () => store.tilesets.size },
  { id: "sprite", label: "Sprite", description: "Gestisci le immagini e le pose di personaggi e oggetti.", count: () => Object.keys(store.game.sprite ?? {}).length },
  { id: "animazioni", label: "Animazioni", description: "Componi le sequenze e controlla i tempi di ogni fotogramma.", count: () => Object.keys(store.game.animazioni ?? {}).length + [...store.tilesets.values()].reduce((sum, doc) => sum + (doc.data.tiles ?? []).filter((tile) => tile.animation?.length).length, 0) },
  { id: "immagini", label: "Immagini", description: "Sfoglia, importa e organizza i PNG del progetto.", count: () => store.files.filter(isPng).length },
  { id: "libreria", label: "Libreria GBA", description: "Sfoglia la libreria locale e importa una risorsa nel progetto.", count: () => store.library ? store.library.files.length : "" },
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

  if (editor.error || !editor.ready) return (
    <div className="app in-attesa">
      <StudioNav section="risorse" />
      <main className="workspace-feedback" role={editor.error ? "alert" : "status"}>
        <h1>{editor.error ? "Risorse non disponibili" : "Caricamento del progetto…"}</h1>
        {editor.error && <>
          <p>{editor.error}</p>
          <button className="studio-button" onClick={() => location.reload()}>Riprova</button>
        </>}
      </main>
    </div>
  );

  const active = TABS.find((tab) => tab.id === editor.tab)!;
  return (
    <div className="app">
      <StudioNav section="risorse" project={editor.game.nome} />
      <header className="testata-risorse">
        <div className="testata">
          <div>
            <h1 className="workspace-title">{active.label}</h1>
            <p className="workspace-subtitle">{active.description}</p>
          </div>
          <div className="workspace-actions">
            <button type="button" className="studio-button icon-only" onClick={() => editor.undo()} aria-label="Annulla" title="Annulla (Ctrl+Z)">↶</button>
            <button type="button" className="studio-button icon-only" onClick={() => editor.redo()} aria-label="Ripeti" title="Ripeti (Ctrl+Y)">↷</button>
            <AiButton onClick={() => setAi({ open: true, kind: ai.kind ?? AI_KIND[editor.tab] })} />
            <button className="studio-button primary" disabled={!editor.dirtyCount || editor.busy} onClick={() => void editor.saveAll()} title="Salva (Ctrl+S)">
              Salva{editor.dirtyCount ? ` (${editor.dirtyCount})` : ""}
            </button>
          </div>
        </div>
        <nav className="schede" aria-label="Categorie delle risorse">
          {TABS.map((tab) => (
            <button key={tab.id} aria-pressed={editor.tab === tab.id} className={editor.tab === tab.id ? "attivo" : ""} onClick={() => editor.setTab(tab.id)}>
              {tab.label} {tab.count() !== "" && <small>{tab.count()}</small>}
            </button>
          ))}
        </nav>
      </header>
      <main className="corpo">
        {editor.tab === "tileset" && <TilesetTab />}
        {editor.tab === "animazioni" && <AnimationsTab />}
        {editor.tab === "sprite" && <SpriteTab />}
        {editor.tab === "immagini" && <ImagesTab />}
        {editor.tab === "libreria" && <LibraryTab />}
      </main>
      <footer className="stato">
        <span role="status">{editor.busy ? "Operazione in corso… " : ""}{editor.status}</span>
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
