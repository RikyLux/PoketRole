/**
 * Guscio dell'editor in stile Porymap: barra degli strumenti, elenco delle mappe a sinistra,
 * schede (Mappa, Eventi, Intestazione, Collegamenti, Incontri, Tileset) al centro con la vista
 * della mappa, pannello delle proprietà a destra e barra di stato in basso.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { TILE, getString, objectCell } from "../shared/tiled.ts";
import { MARGIN_X, MARGIN_Y, MapCanvas, eventStyle, hoverListeners } from "./MapCanvas.tsx";
import {
  ConnectionsPanel, EncountersPanel, EventPanel, HeaderPanel, MapList, NewMapDialog, TilePanel, TilesetView, ToolPanel,
} from "./panels.tsx";
import { describeCell, store, useStore, type Tab, type Tool } from "./store.ts";

type MainTab = { id: Tab; label: string; key: string };

const TABS: MainTab[] = [
  { id: "mappa", label: "Mappa", key: "1" },
  { id: "eventi", label: "Eventi", key: "2" },
  { id: "intestazione", label: "Intestazione", key: "3" },
  { id: "collegamenti", label: "Collegamenti", key: "4" },
  { id: "incontri", label: "Incontri selvatici", key: "5" },
  { id: "tileset", label: "Tileset", key: "6" },
];

const TOOL_KEYS: Record<string, Tool> = { b: "pennello", f: "secchiello", e: "gomma", i: "contagocce" };

/** La scheda “Mappa” comprende anche la sotto-scheda delle collisioni, come in Porymap. */
const mainTabOf = (tab: Tab): Tab => (tab === "collisioni" ? "mappa" : tab);

function typing(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return !!element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName));
}

/** Apre il gioco sulla mappa corrente, nella cella scelta (evento selezionato, cursore o centro). */
async function playHere() {
  const doc = store.current;
  if (!doc) return;
  if (store.dirtyCount > 0) {
    if (!window.confirm("Il gioco legge i file dal disco. Salvare le modifiche prima di provare?")) return;
    await store.saveAll();
    if (store.dirtyCount > 0) return;
  }
  const selected = store.selected();
  const cell = selected ? objectCell(selected) : store.cursorCell;
  const url = new URL("index.html", document.baseURI);
  url.searchParams.set("prova", "1");
  url.searchParams.set("mappa", doc.id);
  if (cell && cell.x >= 0 && cell.y >= 0 && cell.x < doc.map.width && cell.y < doc.map.height) {
    url.searchParams.set("x", String(cell.x));
    url.searchParams.set("y", String(cell.y));
  }
  window.open(url, "poketrole-prova");
}

function Toolbar() {
  const editor = useStore();
  const doc = editor.current;
  const dirty = editor.dirtyCount;
  const toggle = (key: "grid" | "showEvents" | "showCollision") => {
    editor[key] = !editor[key];
    editor.changed();
  };
  const zoom = (delta: number) => {
    editor.zoom = Math.max(1, Math.min(6, editor.zoom + delta));
    editor.changed();
  };
  return (
    <header className="barra">
      <strong className="marchio">PoketRole <span>Editor</span></strong>
      <div className="gruppo">
        <button className={dirty ? "primario" : ""} onClick={() => void editor.saveAll()} title="Salva tutto (Ctrl+S)">
          Salva{dirty ? ` (${dirty})` : ""}
        </button>
        <button onClick={() => editor.undo()} disabled={!doc?.undo.length} title="Annulla (Ctrl+Z)">↶</button>
        <button onClick={() => editor.redo()} disabled={!doc?.redo.length} title="Ripeti (Ctrl+Y)">↷</button>
      </div>
      <div className="gruppo">
        <button className={editor.grid ? "attivo" : ""} onClick={() => toggle("grid")} title="Griglia (G)">Griglia</button>
        <button className={editor.showEvents ? "attivo" : ""} onClick={() => toggle("showEvents")} title="Mostra gli eventi anche nella scheda Mappa">Eventi</button>
        <button className={editor.showCollision ? "attivo" : ""} onClick={() => toggle("showCollision")} title="Mostra le collisioni sopra la mappa">Collisioni</button>
      </div>
      <div className="gruppo">
        <button onClick={() => zoom(-1)} title="Riduci (Ctrl+rotella)">−</button>
        <span className="zoom">{editor.zoom * 100}%</span>
        <button onClick={() => zoom(1)} title="Ingrandisci (Ctrl+rotella)">+</button>
      </div>
      <div className="spazio" />
      <div className="gruppo">
        <button onClick={() => void playHere()} disabled={!doc} title="Apre il gioco su questa mappa, nella cella selezionata">▶ Prova qui</button>
        <a className="bottone" href="./index.html">Gioco</a>
      </div>
    </header>
  );
}

function MainTabs() {
  const editor = useStore();
  const active = mainTabOf(editor.tab);
  return (
    <nav className="schede" role="tablist">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={active === tab.id}
          className={active === tab.id ? "attiva" : ""}
          title={`Alt+${tab.key}`}
          onClick={() => editor.setTab(tab.id)}
        >{tab.label}</button>
      ))}
    </nav>
  );
}

/** Contenitore scorrevole della mappa: porta in vista l'evento selezionato dall'elenco. */
function MapView() {
  const editor = useStore();
  const scroller = useRef<HTMLDivElement>(null);
  const centered = useRef<string | undefined>(undefined);
  const selected = editor.selected();
  const doc = editor.current;

  // all'apertura di una mappa, centra la vista
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !doc || centered.current === doc.path) return;
    centered.current = doc.path;
    element.scrollLeft = (MARGIN_X * TILE * editor.zoom) - 24;
    element.scrollTop = (MARGIN_Y * TILE * editor.zoom) - 24;
  });

  useEffect(() => {
    const element = scroller.current;
    if (!element || !selected) return;
    const cell = objectCell(selected);
    const size = TILE * editor.zoom;
    const x = (cell.x + MARGIN_X) * size;
    const y = (cell.y + MARGIN_Y) * size;
    const pad = size * 2;
    if (x < element.scrollLeft + pad || x > element.scrollLeft + element.clientWidth - pad) element.scrollLeft = x - element.clientWidth / 2;
    if (y < element.scrollTop + pad || y > element.scrollTop + element.clientHeight - pad) element.scrollTop = y - element.clientHeight / 2;
  }, [selected?.id, editor.current?.path]);

  return (
    <div className="vista" ref={scroller}>
      <div className="tela"><MapCanvas /></div>
    </div>
  );
}

function MapSubTabs() {
  const editor = useStore();
  return (
    <nav className="sottoschede">
      {(["mappa", "collisioni"] as const).map((tab) => (
        <button key={tab} className={editor.tab === tab ? "attiva" : ""} onClick={() => editor.setTab(tab)}>
          {tab === "mappa" ? "Tile" : "Collisioni"}
        </button>
      ))}
    </nav>
  );
}

function SidePanel() {
  const editor = useStore();
  let content: ReactNode;
  switch (editor.tab) {
    case "mappa":
    case "collisioni":
      content = <><MapSubTabs /><ToolPanel /></>;
      break;
    case "eventi":
      content = <EventPanel />;
      break;
    case "intestazione":
      content = <HeaderPanel />;
      break;
    case "collegamenti":
      content = <ConnectionsPanel />;
      break;
    case "tileset":
      content = <TilePanel />;
      break;
    default:
      return null;
  }
  return <aside className="destra">{content}</aside>;
}

function Center() {
  const editor = useStore();
  if (editor.tab === "incontri") return <div className="pagina"><EncountersPanel /></div>;
  if (editor.tab === "tileset") return <div className="pagina"><TilesetView /></div>;
  return <MapView />;
}

function StatusBar() {
  const editor = useStore();
  const [cell, setCell] = useState<{ x: number; y: number } | undefined>();
  useEffect(() => {
    const listener = (next: { x: number; y: number }) => setCell(next);
    hoverListeners.add(listener);
    return () => {
      hoverListeners.delete(listener);
    };
  }, []);
  const doc = editor.current;
  let info = "";
  if (doc && cell && cell.x >= 0 && cell.y >= 0 && cell.x < doc.map.width && cell.y < doc.map.height) {
    const layer = editor.activeTileLayer(doc);
    const raw = layer?.data?.[cell.y * doc.map.width + cell.x] ?? 0;
    info = `(${cell.x}, ${cell.y}) · ${layer?.name ?? "—"}: ${describeCell(editor.cellOf(doc, raw))}`;
    const object = editor.objectAt(cell.x, cell.y);
    if (object) info += ` · ${eventStyle(object.type).label}: ${object.name || `#${object.id}`}`;
    if (editor.collisionLayer(doc)?.data?.[cell.y * doc.map.width + cell.x]) info += " · bloccata";
  } else if (doc && cell) {
    info = `(${cell.x}, ${cell.y}) · fuori dalla mappa`;
  }
  return (
    <footer className="stato">
      <span className="cella">{info || "\u00a0"}</span>
      <span className="messaggio">{editor.status}</span>
      {doc && <span className="dimensioni">{getString(doc.map, "nome") || doc.id} · {doc.map.width}×{doc.map.height} · {editor.objects(doc).length} eventi</span>}
    </footer>
  );
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (ctrl && key === "s") {
        event.preventDefault();
        void store.saveAll();
        return;
      }
      if (event.altKey && /^[1-6]$/.test(event.key)) {
        event.preventDefault();
        store.setTab(TABS[Number(event.key) - 1]!.id);
        return;
      }
      if (typing(event.target)) return;
      if (ctrl && key === "z" && !event.shiftKey) {
        event.preventDefault();
        store.undo();
      } else if (ctrl && (key === "y" || (key === "z" && event.shiftKey))) {
        event.preventDefault();
        store.redo();
      } else if (ctrl && key === "d" && store.tab === "eventi") {
        event.preventDefault();
        store.duplicateEvent();
      } else if ((key === "delete" || key === "backspace") && store.tab === "eventi" && store.selectedEvent !== undefined) {
        event.preventDefault();
        store.deleteEvent();
      } else if (key === "escape" && store.tab === "eventi") {
        store.selectedEvent = undefined;
        store.changed();
      } else if (!ctrl && !event.altKey && key === "g") {
        store.grid = !store.grid;
        store.changed();
      } else if (!ctrl && !event.altKey && TOOL_KEYS[key] && (store.tab === "mappa" || store.tab === "collisioni")) {
        store.tool = TOOL_KEYS[key]!;
        store.changed();
      }
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (store.dirtyCount > 0) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);
}

export function App() {
  const editor = useStore();
  useShortcuts();
  useEffect(() => {
    void store.load();
  }, []);

  if (editor.error) {
    return (
      <div className="caricamento errore">
        <h1>Impossibile aprire il progetto</h1>
        <p>{editor.error}</p>
        <p>Avvia l'editor con <code>npm run play</code> o con il server di sviluppo, da un progetto che contiene <code>gioco.json</code>.</p>
      </div>
    );
  }
  if (!editor.ready) return <div className="caricamento">Caricamento del progetto…</div>;

  const hasSide = editor.tab !== "incontri";
  return (
    <div className="editor">
      <Toolbar />
      <div className={`corpo${hasSide ? "" : " senza-destra"}`}>
        <aside className="sinistra"><MapList /></aside>
        <main className="centro">
          <MainTabs />
          <Center />
        </main>
        <SidePanel />
      </div>
      <StatusBar />
      <NewMapDialog />
    </div>
  );
}
