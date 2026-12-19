/** Schede Immagini (PNG del progetto) e Libreria (gba-source, sola lettura): sfoglia, anteprima, carica, importa. */
import { useEffect, useMemo, useState } from "react";
import { Empty, Field, FramePlayer, NumberInput, UploadButton, ZoomControl, gridCells, useImage, useWheelZoom } from "./common.tsx";
import { frameGuesses } from "./animazioni.tsx";
import { baseName, folderOf, isPng, sourceUrl, useStore, type Source } from "./store.ts";

type Entry = { path: string; width?: number; height?: number };
const LIMIT = 300;

export function ImagesTab() {
  return <FileBrowser source="progetto" />;
}

export function LibraryTab() {
  const editor = useStore();
  useEffect(() => {
    void editor.loadLibrary();
  }, []);
  if (!editor.library) return <Empty>Caricamento della libreria…</Empty>;
  if (!editor.library.files.length) {
    return <Empty>Nessun PNG nella libreria{editor.library.root ? ` (${editor.library.root})` : ""}. Imposta la variabile POKETROLE_LIBRARY con la cartella da usare.</Empty>;
  }
  return <FileBrowser source="libreria" />;
}

function FileBrowser({ source }: { source: Source }) {
  const editor = useStore();
  const focus = editor.focus && (editor.focus.tab === "immagini" || editor.focus.tab === "libreria") && editor.focus.tab === (source === "progetto" ? "immagini" : "libreria") ? editor.focus : undefined;
  const entries: Entry[] = useMemo(() => source === "progetto"
    ? editor.files.filter(isPng).map((path) => ({ path }))
    : (editor.library?.files ?? []).map((file) => ({ path: file.percorso, width: file.larghezza, height: file.altezza })), [source, editor.files, editor.library]);
  const [folder, setFolder] = useState(focus?.path ? folderOf(focus.path) : "");
  const [selected, setSelected] = useState(focus?.path ?? "");
  const [filter, setFilter] = useState("");
  const [unused, setUnused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const used = useMemo(() => source === "progetto" ? editor.usedImages() : new Set<string>(), [source, editor.version]);

  useEffect(() => {
    if (!focus?.path) return;
    setFolder(folderOf(focus.path));
    setSelected(focus.path);
    editor.focus = undefined;
  }, [focus]);

  const query = filter.trim().toLowerCase();
  const inFolder = entries.filter((entry) => query || unused
    ? (!folder || entry.path.startsWith(`${folder}/`)) && entry.path.toLowerCase().includes(query) && (!unused || !used.has(entry.path))
    : folderOf(entry.path) === folder);
  const current = entries.find((entry) => entry.path === selected);

  const upload = async (files: File[]) => {
    for (const file of files.filter((item) => item.type === "image/png" || item.name.toLowerCase().endsWith(".png"))) {
      const target = `${folder ? `${folder}/` : ""}${file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`;
      const exists = editor.files.includes(target);
      if (exists && !confirm(`${target} esiste già. Sostituirlo?`)) continue;
      const path = await editor.upload(target, file, exists);
      if (path) setSelected(path);
    }
  };

  return (
    <div className="tre-colonne">
      <aside className="elenco">
        <FolderTree entries={entries} folder={folder} onFolder={(path) => {
          setFolder(path);
          setFilter("");
        }} />
      </aside>
      <section
        className={`centro ${dragging ? "trascina" : ""}`}
        onDragOver={(event) => {
          if (source !== "progetto") return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (source !== "progetto") return;
          event.preventDefault();
          setDragging(false);
          void upload(Array.from(event.dataTransfer.files));
        }}
      >
        <div className="barra">
          <span className="percorso">{source === "progetto" ? "progetto" : "libreria"}/{folder}</span>
          <input placeholder={folder ? `Cerca in ${folder}…` : "Cerca ovunque…"} value={filter} onChange={(event) => setFilter(event.target.value)} />
          {source === "progetto" && <label className="spunta"><input type="checkbox" checked={unused} onChange={(event) => setUnused(event.target.checked)} /> Solo non usate</label>}
          <span className="spazio" />
          {source === "progetto" && <UploadButton label="Carica PNG…" multiple className="primario" onFiles={upload} />}
        </div>
        <div className="scorri">
          <div className="galleria">
            {inFolder.slice(0, LIMIT).map((entry) => (
              <button key={entry.path} className={`carta ${entry.path === selected ? "attivo" : ""}`} onClick={() => setSelected(entry.path)} onDoubleClick={() => setFolder(folderOf(entry.path))}>
                <Thumb url={source === "progetto" ? editor.url(entry.path) : sourceUrl("libreria", entry.path)} />
                <small title={entry.path}>{query || unused ? entry.path.slice(folder ? folder.length + 1 : 0) : baseName(entry.path)}</small>
                {entry.width && <small className="dim">{entry.width}×{entry.height}</small>}
                {source === "progetto" && !used.has(entry.path) && <span className="etichetta">non usata</span>}
              </button>
            ))}
          </div>
          {inFolder.length > LIMIT && <p className="nota">Mostrate {LIMIT} immagini su {inFolder.length}: scegli una sottocartella o affina la ricerca.</p>}
          {!inFolder.length && <Empty>{source === "progetto" ? "Nessuna immagine qui. Trascina dei PNG in questa area per caricarli." : "Nessuna immagine in questa cartella: scegline una a sinistra."}</Empty>}
        </div>
        {source === "progetto" && <p className="legenda">Trascina dei PNG qui per caricarli in “{folder || "radice del progetto"}”. Le immagini “non usate” non compaiono in nessun tileset né in gioco.json.</p>}
      </section>
      <aside className="dettaglio">
        {current ? <ImageDetail key={current.path} source={source} entry={current} onMoved={(path) => {
          setSelected(path);
          setFolder(folderOf(path));
        }} onDeleted={() => setSelected("")} /> : <Empty>Scegli un'immagine.</Empty>}
      </aside>
    </div>
  );
}

function FolderTree({ entries, folder, onFolder }: { entries: Entry[]; folder: string; onFolder: (path: string) => void }) {
  const tree = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const parts = folderOf(entry.path).split("/").filter(Boolean);
      for (let depth = 0; depth <= parts.length; depth++) {
        const key = parts.slice(0, depth).join("/");
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const children = new Map<string, string[]>();
    for (const key of counts.keys()) {
      if (!key) continue;
      const parent = folderOf(key);
      children.set(parent, [...(children.get(parent) ?? []), key]);
    }
    for (const list of children.values()) list.sort();
    return { counts, children };
  }, [entries]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(["", ...folder.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))]));
  useEffect(() => {
    setOpen((previous) => new Set([...previous, ...folder.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))]));
  }, [folder]);

  const node = (path: string, depth: number): React.ReactNode => {
    const kids = tree.children.get(path) ?? [];
    const expanded = open.has(path);
    return (
      <li key={path}>
        <div className={`cartella ${path === folder ? "attivo" : ""}`} style={{ paddingLeft: depth * 12 }}>
          {kids.length ? (
            <button className="freccia" onClick={() => setOpen((previous) => {
              const next = new Set(previous);
              if (expanded) next.delete(path);
              else next.add(path);
              return next;
            })}>{expanded ? "▾" : "▸"}</button>
          ) : <span className="freccia" />}
          <button className="nome" onClick={() => onFolder(path)}>{path ? baseName(path) : "Tutto"} <small>{tree.counts.get(path)}</small></button>
        </div>
        {expanded && kids.length > 0 && <ul>{kids.slice(0, 600).map((kid) => node(kid, depth + 1))}</ul>}
      </li>
    );
  };
  return <ul className="albero">{node("", 0)}</ul>;
}

function Thumb({ url }: { url: string }) {
  const [size, setSize] = useState<{ w: number; h: number }>();
  const max = 72;
  const zoom = size ? Math.min(4, Math.max(1, Math.floor(max / Math.max(size.w, size.h)))) : 1;
  const shrink = size ? Math.min(1, max / Math.max(size.w, size.h)) : 1;
  return (
    <span className="miniatura">
      <img
        src={url}
        alt=""
        loading="lazy"
        className="pixel"
        style={size ? { width: size.w * zoom * shrink, height: size.h * zoom * shrink } : { maxWidth: max, maxHeight: max }}
        onLoad={(event) => setSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
      />
    </span>
  );
}

function ImageDetail({ source, entry, onMoved, onDeleted }: { source: Source; entry: Entry; onMoved: (path: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const url = source === "progetto" ? editor.url(entry.path) : sourceUrl("libreria", entry.path);
  const { image, failed } = useImage(url);
  const [zoom, setZoom] = useState(0);
  const [frame, setFrame] = useState<{ w: number; h: number }>();
  const [duration, setDuration] = useState(100);
  const [target, setTarget] = useState(source === "progetto" ? entry.path : `pacchetti/progetto/libreria/${entry.path}`);
  const wheel = useWheelZoom((update) => setZoom((value) => update(value || 1)));
  const usages = useMemo(() => source === "progetto" ? editor.usages(entry.path) : [], [source, entry.path, editor.version]);
  const size = image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined;
  const autoZoom = size ? Math.max(1, Math.min(8, Math.floor(280 / Math.max(size.width, size.height)))) : 1;
  const shown = zoom || autoZoom;
  const guesses = size ? frameGuesses(size.width, size.height) : [];
  const cells = size && frame ? gridCells(size.width, size.height, frame.w, frame.h) : [];

  useEffect(() => {
    if (size && !frame) setFrame(guesses.length > 1 ? guesses[0]! : { w: size.width, h: size.height });
  }, [size?.width, size?.height]);

  const importTo = async () => {
    if (editor.files.includes(target)) return confirm(`${target} esiste già nel progetto. Usare quello?`) ? target : undefined;
    return editor.importFromLibrary(entry.path, target);
  };

  return (
    <>
      <div className="pannello">
        <h3 title={entry.path}>{baseName(entry.path)}</h3>
        <div className="riga">
          {size && <span className="nota">{size.width}×{size.height} px</span>}
          <span className="spazio" />
          <ZoomControl zoom={shown} setZoom={setZoom} />
        </div>
        <div className="anteprima-grande scorri piccolo" onWheel={wheel}>
          {failed ? <p className="errore">Immagine non leggibile.</p> : size && <img src={url} alt="" className="pixel scacchi" width={size.width * shown} height={size.height * shown} />}
        </div>
      </div>
      {size && frame && (
        <div className="pannello">
          <h3>Anteprima come animazione</h3>
          <div className="proposte">
            {guesses.map((guess) => (
              <button key={guess.label} className={`piccolo ${guess.w === frame.w && guess.h === frame.h ? "attivo" : ""}`} onClick={() => setFrame(guess)}>{guess.label}</button>
            ))}
          </div>
          <div className="riga">
            <Field label="L"><NumberInput value={frame.w} min={1} width={60} onChange={(w) => setFrame({ ...frame, w })} /></Field>
            <Field label="A"><NumberInput value={frame.h} min={1} width={60} onChange={(h) => setFrame({ ...frame, h })} /></Field>
            <Field label="ms"><NumberInput value={duration} min={10} step={10} width={60} onChange={setDuration} /></Field>
          </div>
          <div className="anteprima-grande">
            {cells.length > 1 ? <FramePlayer url={url} rects={cells} durations={cells.map(() => duration)} scale={4} maxSize={200} /> : <span className="nota">Un solo fotogramma con questa misura.</span>}
          </div>
          <p className="nota">{cells.length} fotogrammi da {frame.w}×{frame.h}.</p>
        </div>
      )}
      {source === "progetto" ? (
        <div className="pannello">
          <h3>Gestisci</h3>
          <p className="nota">Usata da: {usages.length ? usages.join(", ") : "nessuna risorsa"}.</p>
          <div className="bottoni">
            <button onClick={() => editor.open({ tab: "sprite", nuovoDa: entry.path })}>Crea sprite</button>
            <button onClick={() => editor.open({ tab: "animazioni", nuovaDa: entry.path })}>Crea animazione</button>
            <button onClick={() => editor.open({ tab: "tileset", nuovoDa: entry.path })}>Crea tileset</button>
          </div>
          <Field label="Percorso">
            <span className="riga">
              <input value={target} onChange={(event) => setTarget(event.target.value)} />
              <button className="piccolo" disabled={target === entry.path || !isPng(target) || editor.busy} onClick={async () => {
                if (await editor.move(entry.path, target)) onMoved(target);
              }}>Sposta</button>
            </span>
          </Field>
          <div className="bottoni">
            <UploadButton label="Sostituisci…" onFiles={async ([file]) => {
              if (confirm(`Sostituire ${entry.path} con ${file!.name}? La versione attuale resta in local-data/backup.`)) await editor.upload(entry.path, file!, true);
            }} />
            <a className="bottone" href={url} download={baseName(entry.path)}>Scarica</a>
            <button className="pericolo" onClick={async () => {
              const warning = usages.length ? `\n\nÈ usata da: ${usages.join(", ")}.` : "";
              if (!confirm(`Eliminare ${entry.path}? Il file va nel cestino in local-data/backup/eliminati.${warning}`)) return;
              if (await editor.remove(entry.path)) onDeleted();
            }}>Elimina</button>
          </div>
        </div>
      ) : (
        <div className="pannello">
          <h3>Importa nel progetto</h3>
          <Field label="Destinazione"><input value={target} onChange={(event) => setTarget(event.target.value)} /></Field>
          {editor.files.includes(target) && <p className="avviso">Questo file è già nel progetto.</p>}
          <div className="bottoni">
            <button className="primario" disabled={!isPng(target) || editor.busy} onClick={importTo}>Importa</button>
            <button disabled={!isPng(target) || editor.busy} onClick={async () => {
              const path = await importTo();
              if (path) editor.open({ tab: "sprite", nuovoDa: path });
            }}>Importa e crea sprite</button>
            <button disabled={!isPng(target) || editor.busy} onClick={async () => {
              const path = await importTo();
              if (path) editor.open({ tab: "animazioni", nuovaDa: path });
            }}>Importa e crea animazione</button>
            <button disabled={!isPng(target) || editor.busy} onClick={async () => {
              const path = await importTo();
              if (path) editor.open({ tab: "tileset", nuovoDa: path });
            }}>Importa e crea tileset</button>
          </div>
        </div>
      )}
    </>
  );
}
