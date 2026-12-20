/**
 * Pagina Dex: configurazione dei mostri (specie), delle mosse e degli oggetti del Mondo.
 * Riusa lo store della pagina Risorse, che carica e salva `gioco.json` con annulla/ripeti.
 */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { StudioNav } from "../shared/studio.tsx";
import { store, useStore } from "../risorse/store.ts";
import { DexTab } from "./dex-tab.tsx";
import { MosseTab } from "./mosse-tab.tsx";
import { OggettiTab } from "./oggetti-tab.tsx";
import { TipiTab } from "./tipi-tab.tsx";
import { FormuleTab } from "./formule-tab.tsx";
import "../risorse/risorse.css";
import "./dex.css";

type Tab = "dex" | "mosse" | "oggetti" | "tipi" | "formule";

const TABS: { id: Tab; label: string; description: string; count: () => number | null }[] = [
  { id: "dex", label: "Dex", description: "Tutti i mostri con statistiche, mosse imparate e sprite.", count: () => Object.keys(store.game.specie ?? {}).length },
  { id: "mosse", label: "Mosse", description: "Definisci le mosse da applicare ai mostri del Dex.", count: () => Object.keys(store.game.mosse ?? {}).length },
  { id: "oggetti", label: "Oggetti", description: "Programma gli oggetti e associa a ciascuno uno sprite.", count: () => Object.keys(store.game.oggetti ?? {}).length },
  { id: "tipi", label: "Tipi", description: "Tipi, colori e matrice di efficacia usata nei calcoli del danno.", count: () => Object.keys(store.game.tipi ?? {}).length },
  { id: "formule", label: "Formule", description: "Parametri delle formule di lotta, crescita e cattura.", count: () => null },
];

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

function tabFromUrl(): Tab {
  const value = new URLSearchParams(location.search).get("scheda");
  return value === "mosse" || value === "oggetti" || value === "tipi" || value === "formule" ? value : "dex";
}

function App() {
  const editor = useStore();
  const [tab, setTabState] = useState<Tab>(tabFromUrl);

  const setTab = (next: Tab) => {
    setTabState(next);
    const url = new URL(location.href);
    url.searchParams.set("scheda", next);
    history.replaceState(null, "", url);
  };

  useEffect(() => {
    void editor.load();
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
      <StudioNav section="dex" />
      <main className="workspace-feedback" role={editor.error ? "alert" : "status"}>
        <h1>{editor.error ? "Dex non disponibile" : "Caricamento del progetto…"}</h1>
        {editor.error && <>
          <p>{editor.error}</p>
          <button className="studio-button" onClick={() => location.reload()}>Riprova</button>
        </>}
      </main>
    </div>
  );

  const active = TABS.find((item) => item.id === tab)!;
  return (
    <div className="app">
      <StudioNav section="dex" project={editor.game.nome} />
      <header className="testata-risorse">
        <div className="testata">
          <div>
            <h1 className="workspace-title">{active.label}</h1>
            <p className="workspace-subtitle">{active.description}</p>
          </div>
          <div className="workspace-actions">
            <button type="button" className="studio-button icon-only" onClick={() => editor.undo()} aria-label="Annulla" title="Annulla (Ctrl+Z)">↶</button>
            <button type="button" className="studio-button icon-only" onClick={() => editor.redo()} aria-label="Ripeti" title="Ripeti (Ctrl+Y)">↷</button>
            <button className="studio-button primary" disabled={!editor.dirtyCount || editor.busy} onClick={() => void editor.saveAll()} title="Salva (Ctrl+S)">
              Salva{editor.dirtyCount ? ` (${editor.dirtyCount})` : ""}
            </button>
          </div>
        </div>
        <nav className="schede" aria-label="Sezioni del Dex">
          {TABS.map((item) => (
            <button key={item.id} aria-pressed={tab === item.id} className={tab === item.id ? "attivo" : ""} onClick={() => setTab(item.id)}>
              {item.label}{item.count() !== null && <small>{item.count()}</small>}
            </button>
          ))}
        </nav>
      </header>
      <main className="corpo">
        {tab === "dex" && <DexTab />}
        {tab === "mosse" && <MosseTab />}
        {tab === "oggetti" && <OggettiTab />}
        {tab === "tipi" && <TipiTab />}
        {tab === "formule" && <FormuleTab />}
      </main>
      <footer className="stato">
        <span role="status">{editor.busy ? "Operazione in corso… " : ""}{editor.status}</span>
        <span className="spazio" />
        <span className="nota">{editor.root}</span>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
