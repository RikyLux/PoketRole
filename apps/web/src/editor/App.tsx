import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AiButton, AiStudio, type AiBackground, type AiKind, type MapGenerationRequest } from "../shared/ai-studio.tsx";
import { loadChiediAI } from "../shared/chiedi-ai.ts";
import { withWorld } from "../shared/mondo.ts";
import { StudioNav } from "../shared/studio.tsx";
import { TILE, getString, objectCell } from "../shared/tiled.ts";
import { MARGIN_X, MARGIN_Y, MapCanvas, eventStyle, hoverListeners, renderMap } from "./MapCanvas.tsx";
import {
  ConnectionsPanel, EncountersPanel, EventPanel, HeaderPanel, MapList, NewMapDialog, TilePanel, TilesetView, ToolPanel,
} from "./panels.tsx";
import { readSketch } from "./genera-mappa.ts";
import { describeCell, store, useStore, type Tab, type Tool } from "./store.ts";

type MainTab = { id: Tab; label: string; key: string };

const TABS: MainTab[] = [
  { id: "mappa", label: "Mappa", key: "1" },
  { id: "eventi", label: "Eventi", key: "2" },
  { id: "intestazione", label: "Impostazioni", key: "3" },
  { id: "collegamenti", label: "Collegamenti", key: "4" },
  { id: "incontri", label: "Incontri", key: "5" },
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
  const url = withWorld(new URL("index.html", document.baseURI));
  url.searchParams.set("prova", "1");
  url.searchParams.set("mappa", doc.id);
  if (cell && cell.x >= 0 && cell.y >= 0 && cell.x < doc.map.width && cell.y < doc.map.height) {
    url.searchParams.set("x", String(cell.x));
    url.searchParams.set("y", String(cell.y));
  }
  window.open(url, "poketrole-prova");
}

const AI_APP = "PoketRole · Editor mappe";

/** La mappa aperta a grandezza reale (16 px per cella), come sfondo da disegnare nello studio AI. */
function mapPicture() {
  const doc = store.current;
  if (!doc) return undefined;
  const full = document.createElement("canvas");
  full.width = (doc.map.width + MARGIN_X * 2) * TILE;
  full.height = (doc.map.height + MARGIN_Y * 2) * TILE;
  const grid = store.grid;
  store.grid = false; // la griglia la disegna lo studio
  try {
    renderMap(full.getContext("2d")!, doc, 0, {});
  } finally {
    store.grid = grid;
  }
  const crop = document.createElement("canvas");
  crop.width = doc.map.width * TILE;
  crop.height = doc.map.height * TILE;
  crop.getContext("2d")!.drawImage(full, MARGIN_X * TILE, MARGIN_Y * TILE, crop.width, crop.height, 0, 0, crop.width, crop.height);
  return crop;
}

function aiBackgrounds(): AiBackground[] {
  const doc = store.current;
  if (!doc) return [];
  return [{
    id: "mappa",
    label: `Mappa aperta (${doc.id})`,
    draw: mapPicture,
    note: `la mappa «${doc.id}» (${doc.path}) a grandezza reale, 16 px = 1 cella, l'angolo in alto a sinistra è la cella (0, 0)`,
  }];
}

/** Dove si trova l'utente nell'editor: lo riceve l'AI insieme alla richiesta. */
function aiContext() {
  const doc = store.current;
  const lines = ["Pagina: editor delle mappe di PoketRole (apps/web/src/editor)."];
  if (doc) {
    const layer = store.activeTileLayer(doc);
    lines.push(`Mappa aperta: «${getString(doc.map, "nome") || doc.id}», id ${doc.id}, file ${doc.path} (nella cartella del progetto), ${doc.map.width}×${doc.map.height} celle.`);
    lines.push(`Tileset della mappa: ${doc.map.tilesets.map((item) => item.source ?? item.name ?? `firstgid ${item.firstgid}`).join(", ")}.`);
    lines.push(`Scheda: ${store.tab}${layer ? `, livello attivo «${layer.name}»` : ""}.`);
    const selected = store.selected();
    if (selected) {
      const cell = objectCell(selected);
      const props = (selected.properties ?? []).map((item) => `${item.name}=${JSON.stringify(item.value)}`).join(", ").slice(0, 600);
      lines.push(`Evento selezionato: ${selected.type} «${selected.name}» (id ${selected.id}) nella cella (${cell.x}, ${cell.y})${props ? `: ${props}` : ""}.`);
    } else if (store.cursorCell) {
      lines.push(`Cella selezionata: (${store.cursorCell.x}, ${store.cursorCell.y}).`);
    }
    if (store.lastRect && store.lastRect.w * store.lastRect.h > 1) {
      const rect = store.lastRect;
      lines.push(`Ultima area scelta: da (${rect.x}, ${rect.y}), ${rect.w}×${rect.h} celle.`);
    }
  }
  lines.push(`Mappe del gioco: ${store.data.mappe.length} in gioco.json; sprite: ${Object.keys(store.data.sprite ?? {}).length}; animazioni: ${Object.keys(store.data.animazioni ?? {}).length}.`);
  return lines.join("\n");
}

/** Prima dell'AI: salva, perché l'AI legge e scrive i file sul disco. */
async function saveBeforeAi() {
  if (store.dirtyCount === 0) return true;
  if (!window.confirm(`Ci sono ${store.dirtyCount} modifiche non salvate e l'AI lavora sui file sul disco. Salvare prima di continuare?`)) return false;
  await store.saveAll();
  return store.dirtyCount === 0;
}

/** «Genera mappa» dello studio: lo schizzo diventa una mappa nuova o modifica quella aperta. */
function generateFromSketch({ pixels, cell, target, id, name }: MapGenerationRequest) {
  const grid = readSketch(pixels.data, pixels.width, pixels.height, cell[0], cell[1]);
  const result = store.generateFromSketch(grid, target === "aperta" ? { mode: "aperta" } : { mode: "nuova", id, name });
  if (result.ok) store.setTab("mappa");
  return result;
}

function aiKindForTab(): AiKind {
  if (store.tab === "eventi") return "eventi";
  if (store.tab === "tileset") return "tile";
  return "mappa";
}

function EditorHeader({ onAi }: { onAi: () => void }) {
  const editor = useStore();
  const doc = editor.current;
  const dirty = editor.dirtyCount;
  return (
    <div className="editor-header">
      <div>
        <h1 className="workspace-title">{doc ? getString(doc.map, "nome") || doc.id : "Editor mappe"}</h1>
        <p className="workspace-subtitle">{doc ? `${doc.map.width} × ${doc.map.height} celle · ${editor.objects(doc).length} eventi` : "Scegli o crea una mappa per iniziare."}</p>
      </div>
      <div className="workspace-actions">
        <button className="studio-button icon-only" onClick={() => editor.undo()} disabled={!doc?.undo.length} aria-label="Annulla" title="Annulla (Ctrl+Z)">↶</button>
        <button className="studio-button icon-only" onClick={() => editor.redo()} disabled={!doc?.redo.length} aria-label="Ripeti" title="Ripeti (Ctrl+Y)">↷</button>
        <AiButton onClick={onAi} />
        <button className="studio-button" onClick={() => void playHere()} disabled={!doc} title="Apre il gioco su questa mappa, nella cella selezionata"><span aria-hidden="true">▶</span> Prova qui</button>
        <button className="studio-button primary" onClick={() => void editor.saveAll()} disabled={!dirty} title="Salva tutto (Ctrl+S)">
          Salva{dirty ? ` (${dirty})` : ""}
        </button>
      </div>
    </div>
  );
}

function ViewControls({ onCenter }: { onCenter: () => void }) {
  const editor = useStore();
  const toggle = (key: "grid" | "showEvents" | "showCollision") => {
    editor[key] = !editor[key];
    editor.changed();
  };
  const zoom = (delta: number) => {
    editor.zoom = Math.max(1, Math.min(6, editor.zoom + delta));
    editor.changed();
  };
  return (
    <div className="vista-comandi" role="group" aria-label="Opzioni di visualizzazione">
      <div className="gruppo">
        <button aria-pressed={editor.grid} className={editor.grid ? "attivo" : ""} onClick={() => toggle("grid")} title="Griglia (G)">Griglia</button>
        <button aria-pressed={editor.showEvents} className={editor.showEvents ? "attivo" : ""} onClick={() => toggle("showEvents")} title="Mostra gli eventi anche nella scheda Mappa">Eventi</button>
        <button aria-pressed={editor.showCollision} className={editor.showCollision ? "attivo" : ""} onClick={() => toggle("showCollision")} title="Mostra le collisioni sopra la mappa">Collisioni</button>
        <a className="bottone salta-pannello" href="#pannello-mappa">Strumenti ↓</a>
      </div>
      <div className="gruppo">
        <button onClick={onCenter}>Centra</button>
        <button onClick={() => zoom(-1)} disabled={editor.zoom === 1} aria-label="Riduci zoom" title="Riduci (Ctrl+rotella)">−</button>
        <span className="zoom">{editor.zoom * 100}%</span>
        <button onClick={() => zoom(1)} disabled={editor.zoom === 6} aria-label="Aumenta zoom" title="Ingrandisci (Ctrl+rotella)">+</button>
      </div>
    </div>
  );
}

function MainTabs() {
  const editor = useStore();
  const active = mainTabOf(editor.tab);
  return (
    <nav className="schede" aria-label="Sezioni dell’editor">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          aria-pressed={active === tab.id}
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
  const centerMap = () => {
    const element = scroller.current;
    if (!element) return;
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
  };

  // all'apertura di una mappa, centra la vista
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !doc || centered.current === doc.path) return;
    centered.current = doc.path;
    const left = MARGIN_X * TILE * editor.zoom;
    const top = MARGIN_Y * TILE * editor.zoom;
    element.scrollLeft = doc.map.width * TILE * editor.zoom < element.clientWidth ? (element.scrollWidth - element.clientWidth) / 2 : left;
    element.scrollTop = doc.map.height * TILE * editor.zoom < element.clientHeight ? (element.scrollHeight - element.clientHeight) / 2 : top;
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
    <>
      {doc && <ViewControls onCenter={centerMap} />}
      <div className="vista" id="tela-mappa" ref={scroller} tabIndex={0} role="region" aria-label="Area di lavoro della mappa">
        <div className="tela"><MapCanvas /></div>
      </div>
    </>
  );
}

function MapSubTabs() {
  const editor = useStore();
  return (
    <nav className="sottoschede" aria-label="Modalità disegno">
      {(["mappa", "collisioni"] as const).map((tab) => (
        <button key={tab} aria-pressed={editor.tab === tab} className={editor.tab === tab ? "attiva" : ""} onClick={() => editor.setTab(tab)}>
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
  const title = editor.tab === "mappa" || editor.tab === "collisioni" ? "Disegno" : TABS.find((tab) => tab.id === editor.tab)?.label;
  return (
    <aside className="destra" id="pannello-mappa" aria-label={title}>
      <div className="pannello-testa">
        <h2 className="pannello-titolo">{title}</h2>
        {editor.tab !== "tileset" && <a className="bottone salta-pannello" href="#tela-mappa">Mappa ↑</a>}
      </div>
      {content}
    </aside>
  );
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
      <span className="messaggio" role="status">{editor.status}</span>
      {doc && <span className="dimensioni">{doc.path}</span>}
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
  const [ai, setAi] = useState<{ open: boolean; kind?: AiKind }>({ open: false });
  useShortcuts();
  useEffect(() => {
    void store.load();
    void loadChiediAI(AI_APP);
  }, []);

  if (editor.error || !editor.ready) {
    return (
      <div className="editor">
        <StudioNav section="editor" />
        <main className="workspace-feedback" role={editor.error ? "alert" : "status"}>
          <h1>{editor.error ? "Impossibile aprire il progetto" : "Caricamento del progetto…"}</h1>
          {editor.error && <>
            <p>{editor.error}</p>
            <p>Avvia l'editor con <code>npm run play</code> o con il server di sviluppo, da un progetto che contiene <code>gioco.json</code>.</p>
            <button className="studio-button" onClick={() => location.reload()}>Riprova</button>
          </>}
        </main>
      </div>
    );
  }

  const hasSide = editor.tab !== "incontri";
  return (
    <div className="editor">
      <StudioNav section="editor" project={editor.data.nome} />
      <EditorHeader onAi={() => setAi({ open: true, kind: ai.kind ?? aiKindForTab() })} />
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
      {ai.kind && (
        <AiStudio
          open={ai.open}
          app={AI_APP}
          kind={ai.kind}
          backgrounds={aiBackgrounds()}
          context={aiContext}
          beforeSend={saveBeforeAi}
          onGenerateMap={generateFromSketch}
          onClose={() => setAi({ ...ai, open: false })}
        />
      )}
    </div>
  );
}
