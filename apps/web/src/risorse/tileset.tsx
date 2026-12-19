/** Scheda Tileset: elenco, atlante con selezione, proprietà delle tile, creazione e sostituzione dell'immagine. */
import { useEffect, useMemo, useRef, useState } from "react";
import { BEHAVIORS, getProp, getString, joinPath, relativePath, setProp, tileBehavior, type TiledTile, type TiledTileset } from "../shared/tiled.ts";
import { Empty, Field, Modal, NumberInput, Pixel, UploadButton, ZoomControl, frameAt, useClock, useImage, useWheelZoom } from "./common.tsx";
import { AssetStore, baseName, imageSize, isPng, loadImage, slug, stem, store, useStore, type TilesetDoc } from "./store.ts";

// ———————————————————————————————————————————— Geometria

export function tileRect(data: TiledTileset, id: number) {
  const columns = Math.max(1, data.columns || 1);
  const margin = data.margin ?? 0;
  const spacing = data.spacing ?? 0;
  const tw = data.tilewidth || 16;
  const th = data.tileheight || 16;
  return { x: margin + (id % columns) * (tw + spacing), y: margin + Math.floor(id / columns) * (th + spacing), w: tw, h: th };
}

export function tilesetImage(doc: TilesetDoc) {
  return doc.data.image ? joinPath(doc.path, doc.data.image) : undefined;
}

/** Ricalcola colonne e numero di tile dalle dimensioni dell'immagine. */
export function fitTileset(data: TiledTileset, width: number, height: number) {
  const tw = data.tilewidth || 16;
  const th = data.tileheight || 16;
  const margin = data.margin ?? 0;
  const spacing = data.spacing ?? 0;
  const columns = Math.max(1, Math.floor((width - 2 * margin + spacing) / (tw + spacing)));
  const rows = Math.max(1, Math.floor((height - 2 * margin + spacing) / (th + spacing)));
  data.imagewidth = width;
  data.imageheight = height;
  data.columns = columns;
  data.tilecount = columns * rows;
}

const BEHAVIOR_COLOR: Record<string, string> = { "erba-alta": "#3cc850", acqua: "#3c78f0" };

// ———————————————————————————————————————————— Atlante

export type AtlasProps = {
  doc: TilesetDoc;
  zoom: number;
  grid?: boolean;
  overlays?: boolean;
  /** Anima le tile con animazione. */
  animate?: boolean;
  selected?: number[];
  /** Tile evidenziate con il loro numero d'ordine (fotogrammi di un'animazione). */
  sequence?: number[];
  onSelect?: (ids: number[], additive: boolean) => void;
};

export function TileAtlas({ doc, zoom, grid = true, overlays = true, animate = false, selected = [], sequence = [], onSelect }: AtlasProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const editor = useStore();
  const path = tilesetImage(doc);
  const { image, failed } = useImage(path ? editor.url(path) : undefined);
  const drag = useRef<{ start: number; additive: boolean } | undefined>(undefined);
  const [hover, setHover] = useState<number>();
  const [range, setRange] = useState<number[]>([]);
  const now = useClock(animate);
  const data = doc.data;
  const columns = Math.max(1, data.columns || 1);
  const count = data.tilecount || 0;
  const rows = Math.ceil(count / columns);
  const tw = data.tilewidth || 16;
  const th = data.tileheight || 16;
  const width = columns * tw * zoom;
  const height = rows * th * zoom;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const context = element.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, width, height);
    if (!image) return;
    const tiles = new Map((data.tiles ?? []).map((tile) => [tile.id, tile]));
    for (let id = 0; id < count; id++) {
      let source = id;
      const animation = animate ? tiles.get(id)?.animation : undefined;
      if (animation?.length) source = animation[frameAt(animation.map((frame) => frame.duration), now)]!.tileid;
      const from = tileRect(data, source);
      const x = (id % columns) * tw * zoom;
      const y = Math.floor(id / columns) * th * zoom;
      context.drawImage(image, from.x, from.y, tw, th, x, y, tw * zoom, th * zoom);
      if (!overlays) continue;
      const tile = tiles.get(id);
      if (getProp(tile, "collisione") === true) {
        context.fillStyle = "rgba(230, 40, 40, 0.38)";
        context.fillRect(x, y, tw * zoom, th * zoom);
      }
      const behavior = tileBehavior(tile);
      if (behavior) {
        context.fillStyle = BEHAVIOR_COLOR[behavior] ?? "#f050c8";
        const size = Math.max(3, zoom * 2);
        context.fillRect(x + tw * zoom - size - 1, y + 1, size, size);
      }
      if (tile?.animation?.length) {
        context.fillStyle = "#ffe14d";
        context.font = `bold ${Math.max(9, zoom * 4)}px system-ui`;
        context.textBaseline = "top";
        context.fillText("▶", x + 2, y + 1);
      }
    }
    if (grid && zoom >= 2) {
      context.strokeStyle = "rgba(255,255,255,0.12)";
      context.lineWidth = 1;
      context.beginPath();
      for (let c = 1; c < columns; c++) {
        context.moveTo(c * tw * zoom + 0.5, 0);
        context.lineTo(c * tw * zoom + 0.5, height);
      }
      for (let r = 1; r < rows; r++) {
        context.moveTo(0, r * th * zoom + 0.5);
        context.lineTo(width, r * th * zoom + 0.5);
      }
      context.stroke();
    }
    const box = (id: number, color: string, line = 2) => {
      context.strokeStyle = color;
      context.lineWidth = line;
      context.strokeRect((id % columns) * tw * zoom + line / 2, Math.floor(id / columns) * th * zoom + line / 2, tw * zoom - line, th * zoom - line);
    };
    sequence.forEach((id, index) => {
      box(id, "#ffb020");
      context.fillStyle = "#ffb020";
      context.fillRect((id % columns) * tw * zoom, Math.floor(id / columns) * th * zoom + th * zoom - 12, 8 + String(index + 1).length * 6, 12);
      context.fillStyle = "#101418";
      context.font = "bold 10px system-ui";
      context.textBaseline = "bottom";
      context.fillText(String(index + 1), (id % columns) * tw * zoom + 3, Math.floor(id / columns) * th * zoom + th * zoom - 1);
    });
    for (const id of range.length ? range : selected) box(id, "#ff4d4d");
    if (hover !== undefined) box(hover, "rgba(255,255,255,0.7)", 1);
  }, [image, doc, editor.version, zoom, grid, overlays, animate && now, selected.join(), sequence.join(), range.join(), hover]);

  const cellAt = (event: React.MouseEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    const x = Math.floor((event.clientX - rect.left) / (tw * zoom));
    const y = Math.floor((event.clientY - rect.top) / (th * zoom));
    const id = y * columns + x;
    return x >= 0 && x < columns && id >= 0 && id < count ? id : undefined;
  };
  const between = (a: number, b: number) => {
    const ids: number[] = [];
    const [x0, x1] = [a % columns, b % columns].sort((p, q) => p - q) as [number, number];
    const [y0, y1] = [Math.floor(a / columns), Math.floor(b / columns)].sort((p, q) => p - q) as [number, number];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (y * columns + x < count) ids.push(y * columns + x);
    return ids;
  };

  if (!path) return <Empty>Questo tileset non ha un'immagine unica.</Empty>;
  if (failed) return <Empty>Immagine non trovata: {path}</Empty>;
  return (
    <canvas
      ref={canvas}
      width={width}
      height={height}
      className="atlante scacchi"
      onMouseDown={(event) => {
        const id = cellAt(event);
        if (id === undefined || !onSelect) return;
        drag.current = { start: id, additive: event.ctrlKey || event.metaKey };
        setRange([id]);
      }}
      onMouseMove={(event) => {
        const id = cellAt(event);
        setHover(id);
        if (drag.current && id !== undefined) setRange(between(drag.current.start, id));
      }}
      onMouseUp={() => {
        if (drag.current && range.length) onSelect?.(range, drag.current.additive);
        drag.current = undefined;
        setRange([]);
      }}
      onMouseLeave={() => {
        setHover(undefined);
        if (drag.current && range.length) onSelect?.(range, drag.current.additive);
        drag.current = undefined;
        setRange([]);
      }}
    />
  );
}

/** Anteprima di una singola tile (animata se ha un'animazione). */
export function TileThumb({ doc, id, scale = 3, animate = true }: { doc: TilesetDoc; id: number; scale?: number; animate?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const editor = useStore();
  const path = tilesetImage(doc);
  const { image } = useImage(path ? editor.url(path) : undefined);
  const animation = doc.data.tiles?.find((tile) => tile.id === id)?.animation;
  const now = useClock(animate && Boolean(animation?.length));
  const tw = doc.data.tilewidth || 16;
  const th = doc.data.tileheight || 16;
  const source = animate && animation?.length ? animation[frameAt(animation.map((frame) => frame.duration), now)]!.tileid : id;
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, tw, th);
    if (!image) return;
    const from = tileRect(doc.data, source);
    context.drawImage(image, from.x, from.y, tw, th, 0, 0, tw, th);
  }, [image, source, editor.version]);
  if (!path) {
    const tile = doc.data.tiles?.find((item) => item.id === id);
    return tile?.image ? <Pixel url={editor.url(joinPath(doc.path, tile.image))} scale={scale} /> : <div className="manca">?</div>;
  }
  return <canvas ref={canvas} width={tw} height={th} className="pixel scacchi" style={{ width: tw * scale, height: th * scale }} />;
}

// ———————————————————————————————————————————— Scheda

export function TilesetTab() {
  const editor = useStore();
  const docs = [...editor.tilesets.values()].sort((a, b) => a.path.localeCompare(b.path));
  const focus = editor.focus?.tab === "tileset" ? editor.focus : undefined;
  const [path, setPath] = useState(focus?.path ?? docs[0]?.path ?? "");
  const [selected, setSelected] = useState<number[]>(focus?.tile !== undefined ? [focus.tile] : []);
  const [zoom, setZoom] = useState(3);
  const [grid, setGrid] = useState(true);
  const [overlays, setOverlays] = useState(true);
  const [animate, setAnimate] = useState(true);
  const [creating, setCreating] = useState<string | undefined>(focus?.nuovoDa);
  const [filter, setFilter] = useState("");
  const doc = editor.tilesets.get(path) ?? docs[0];
  const wheel = useWheelZoom((update) => setZoom(update));

  useEffect(() => {
    if (!focus) return;
    if (focus.path) setPath(focus.path);
    if (focus.tile !== undefined) setSelected([focus.tile]);
    if (focus.nuovoDa) setCreating(focus.nuovoDa);
    editor.focus = undefined;
  }, [focus]);

  const shown = docs.filter((item) => item.path.toLowerCase().includes(filter.toLowerCase()) || item.data.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="tre-colonne">
      <aside className="elenco">
        <div className="barra">
          <input placeholder="Cerca tileset…" value={filter} onChange={(event) => setFilter(event.target.value)} />
          <button className="primario" onClick={() => setCreating("")}>+ Nuovo</button>
        </div>
        <ul>
          {shown.map((item) => (
            <li key={item.path}>
              <button className={item === doc ? "attivo" : ""} onClick={() => {
                setPath(item.path);
                setSelected([]);
              }}>
                <span className="nome">{item.data.name}{item.dirty ? " ●" : ""}</span>
                <small>{item.path} · {item.data.tilecount} tile{item.data.image ? "" : " (immagini)"}</small>
              </button>
            </li>
          ))}
        </ul>
        {!docs.length && <Empty>Nessun tileset .tsj nel progetto.</Empty>}
      </aside>
      <section className="centro" onWheel={wheel}>
        {doc ? (
          <>
            <div className="barra">
              <strong>{doc.data.name}</strong>
              <span className="nota">{doc.data.tilewidth}×{doc.data.tileheight} px · {doc.data.columns || "—"} colonne · {doc.data.tilecount} tile</span>
              <span className="spazio" />
              {doc.data.image && (
                <>
                  <label className="spunta"><input type="checkbox" checked={grid} onChange={(event) => setGrid(event.target.checked)} /> Griglia</label>
                  <label className="spunta"><input type="checkbox" checked={overlays} onChange={(event) => setOverlays(event.target.checked)} /> Proprietà</label>
                  <label className="spunta"><input type="checkbox" checked={animate} onChange={(event) => setAnimate(event.target.checked)} /> Anima</label>
                </>
              )}
              <ZoomControl zoom={zoom} setZoom={setZoom} />
            </div>
            <div className="scorri">
              {doc.data.image ? (
                <TileAtlas
                  doc={doc}
                  zoom={zoom}
                  grid={grid}
                  overlays={overlays}
                  animate={animate}
                  selected={selected}
                  onSelect={(ids, additive) => setSelected(additive ? [...new Set([...selected, ...ids])] : ids)}
                />
              ) : (
                <CollectionGrid doc={doc} selected={selected} onSelect={setSelected} zoom={zoom} />
              )}
            </div>
            {doc.data.image && <p className="legenda">Trascina per selezionare più tile, Ctrl+clic per aggiungere. Riquadro rosso = blocca, verde = erba alta, blu = acqua, rosa = altro comportamento, ▶ = animata. Ctrl+rotella per lo zoom.</p>}
          </>
        ) : <Empty>Crea un tileset per iniziare.</Empty>}
      </section>
      <aside className="dettaglio">
        {doc && selected.length > 0 && <TileProperties doc={doc} ids={selected} />}
        {doc && <TilesetProperties doc={doc} onDeleted={() => setPath("")} />}
      </aside>
      {creating !== undefined && <NewTilesetDialog initialImage={creating} onClose={() => setCreating(undefined)} onCreated={(created) => {
        setPath(created);
        setSelected([]);
        setCreating(undefined);
      }} />}
    </div>
  );
}

function CollectionGrid({ doc, selected, onSelect, zoom }: { doc: TilesetDoc; selected: number[]; onSelect: (ids: number[]) => void; zoom: number }) {
  const editor = useStore();
  const tiles = doc.data.tiles ?? [];
  return (
    <div className="galleria">
      {tiles.map((tile) => (
        <button key={tile.id} className={`carta ${selected.includes(tile.id) ? "attivo" : ""}`} onClick={(event) => onSelect(event.ctrlKey ? [...selected, tile.id] : [tile.id])}>
          {tile.image ? <Pixel url={editor.url(joinPath(doc.path, tile.image))} scale={zoom} /> : <div className="manca">?</div>}
          <small>#{tile.id} {getString(tile, "ID")}</small>
        </button>
      ))}
      <div className="carta aggiungi">
        <UploadButton label="+ Aggiungi immagini" multiple onFiles={async (files) => {
          const folder = tiles[0]?.image ? joinPath(doc.path, tiles[0].image).split("/").slice(0, -1).join("/") : "sprites";
          for (const file of files) {
            const target = `${folder}/${file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`;
            const exists = editor.files.includes(target);
            if (exists && !confirm(`${target} esiste già. Usare quello esistente?`)) continue;
            if (!exists && !await editor.upload(target, file)) continue;
            await addCollectionTile(doc, target);
          }
        }} />
        <ImageAdder onPick={(path) => addCollectionTile(doc, path)} />
      </div>
    </div>
  );
}

function ImageAdder({ onPick }: { onPick: (path: string) => void }) {
  const editor = useStore();
  const [value, setValue] = useState("");
  return (
    <div className="riga">
      <input list="immagini-progetto" placeholder="…o un PNG del progetto" value={value} onChange={(event) => setValue(event.target.value)} />
      <datalist id="immagini-progetto">{editor.files.filter(isPng).map((path) => <option key={path} value={path} />)}</datalist>
      <button className="piccolo" disabled={!editor.files.includes(value)} onClick={() => {
        onPick(value);
        setValue("");
      }}>Aggiungi</button>
    </div>
  );
}

async function addCollectionTile(doc: TilesetDoc, imagePath: string) {
  const image = await loadImage(store.url(imagePath));
  store.editTileset(doc.path, (data) => {
    const tiles = (data.tiles ??= []);
    const id = tiles.reduce((max, tile) => Math.max(max, tile.id + 1), 0);
    const tile: TiledTile = { id, image: relativePath(doc.path, imagePath), imagewidth: image.naturalWidth, imageheight: image.naturalHeight };
    setProp(tile, "ID", stem(imagePath));
    tiles.push(tile);
    data.tilecount = tiles.length;
    data.tilewidth = Math.max(data.tilewidth || 0, image.naturalWidth);
    data.tileheight = Math.max(data.tileheight || 0, image.naturalHeight);
  });
}

// ———————————————————————————————————————————— Proprietà

function TileProperties({ doc, ids }: { doc: TilesetDoc; ids: number[] }) {
  const editor = useStore();
  const tiles = ids.map((id) => editor.tile(doc.path, id));
  const first = tiles[0];
  const single = ids.length === 1;
  const all = <T,>(read: (tile: typeof first) => T) => {
    const values = tiles.map(read);
    return values.every((value) => value === values[0]) ? values[0] : undefined;
  };
  const edit = (change: (tile: NonNullable<typeof first>) => void) => editor.editTileset(doc.path, (data) => {
    for (const id of ids) change(editor.tile(doc.path, id, true)!);
    AssetStore.prune(data);
  });
  const behavior = all((tile) => getString(tile, "comportamento"));
  const blocking = all((tile) => getProp(tile, "collisione") === true);
  const known = new Set(["Elemento", "comportamento", "collisione", "ID"]);
  const others = single ? (first?.properties ?? []).filter((property) => !known.has(property.name)) : [];
  const [newName, setNewName] = useState("");

  return (
    <div className="pannello">
      <h3>{single ? `Tile #${ids[0]}` : `${ids.length} tile selezionate`}</h3>
      <div className="anteprime">
        {ids.slice(0, 24).map((id) => <TileThumb key={id} doc={doc} id={id} scale={single ? 6 : 2} />)}
      </div>
      {single && (
        <Field label={doc.data.image ? "Elemento" : "ID"} hint="Nome descrittivo della tile">
          <input
            value={getString(first, doc.data.image ? "Elemento" : "ID")}
            onChange={(event) => edit((tile) => setProp(tile, doc.data.image ? "Elemento" : "ID", event.target.value))}
          />
        </Field>
      )}
      <Field label="Comportamento">
        <select value={behavior ?? "__misto"} onChange={(event) => edit((tile) => setProp(tile, "comportamento", event.target.value || undefined))}>
          {behavior === undefined && <option value="__misto" disabled>(valori diversi)</option>}
          {BEHAVIORS.map((item) => <option key={item} value={item}>{item || "(dedotto dall'Elemento)"}</option>)}
        </select>
      </Field>
      {single && <p className="nota">Effettivo: <b>{tileBehavior(first) || "nessuno"}</b></p>}
      <label className="spunta">
        <input
          type="checkbox"
          checked={blocking === true}
          ref={(element) => {
            if (element) element.indeterminate = blocking === undefined;
          }}
          onChange={(event) => edit((tile) => setProp(tile, "collisione", event.target.checked ? true : undefined, "bool"))}
        />
        Blocca il passaggio
      </label>
      {single && others.map((property) => (
        <Field key={property.name} label={property.name}>
          <span className="riga">
            <input value={String(property.value ?? "")} onChange={(event) => edit((tile) => setProp(tile, property.name, event.target.value, property.type))} />
            <button className="icona" onClick={() => edit((tile) => setProp(tile, property.name, undefined))} aria-label="Rimuovi">✕</button>
          </span>
        </Field>
      ))}
      {single && (
        <div className="riga">
          <input placeholder="Nuova proprietà" value={newName} onChange={(event) => setNewName(event.target.value)} />
          <button className="piccolo" disabled={!newName.trim() || known.has(newName.trim())} onClick={() => {
            edit((tile) => setProp(tile, newName.trim(), "valore"));
            setNewName("");
          }}>Aggiungi</button>
        </div>
      )}
      {doc.data.image && (
        <div className="bottoni">
          {single && (
            <button onClick={() => editor.open({ tab: "animazioni", tileset: doc.path, tile: ids[0] })}>
              {first?.animation?.length ? "Modifica animazione" : "Crea animazione"}
            </button>
          )}
          {!single && (
            <button onClick={() => {
              editor.editTileset(doc.path, (data) => {
                const tile = editor.tile(doc.path, ids[0]!, true)!;
                tile.animation = ids.map((id) => ({ tileid: id, duration: 200 }));
                AssetStore.prune(data);
              });
              editor.open({ tab: "animazioni", tileset: doc.path, tile: ids[0] });
            }}>Anima la selezione su #{ids[0]}</button>
          )}
        </div>
      )}
      {!doc.data.image && single && (
        <div className="bottoni">
          <button className="pericolo" onClick={() => {
            if (!confirm(`Rimuovere la tile #${ids[0]} dal tileset? Le mappe che la usano mostreranno un vuoto.`)) return;
            editor.editTileset(doc.path, (data) => {
              data.tiles = (data.tiles ?? []).filter((tile) => tile.id !== ids[0]);
              data.tilecount = data.tiles.length;
            });
          }}>Rimuovi dal tileset</button>
        </div>
      )}
    </div>
  );
}

function TilesetProperties({ doc, onDeleted }: { doc: TilesetDoc; onDeleted: () => void }) {
  const editor = useStore();
  const imagePath = tilesetImage(doc);
  const usages = useMemo(() => editor.usages(doc.path), [doc.path, editor.version]);
  const animated = (doc.data.tiles ?? []).filter((tile) => tile.animation?.length).length;
  const described = (doc.data.tiles ?? []).filter((tile) => tile.properties?.length).length;
  return (
    <div className="pannello">
      <h3>Tileset</h3>
      <Field label="Nome">
        <input value={doc.data.name} onChange={(event) => editor.editTileset(doc.path, (data) => {
          data.name = event.target.value;
        })} />
      </Field>
      <dl className="info">
        <dt>File</dt><dd>{doc.path}</dd>
        {imagePath && <><dt>Immagine</dt><dd>{imagePath} ({doc.data.imagewidth}×{doc.data.imageheight})</dd></>}
        <dt>Tile</dt><dd>{doc.data.tilewidth}×{doc.data.tileheight} px, {doc.data.tilecount} in tutto</dd>
        <dt>Descritte</dt><dd>{described} con proprietà, {animated} animate</dd>
        <dt>Usato da</dt><dd>{usages.length ? usages.join(", ") : "nessuna mappa"}</dd>
      </dl>
      {imagePath && (
        <div className="bottoni">
          <UploadButton label="Sostituisci immagine…" onFiles={async ([file]) => {
            const size = await imageSize(file!);
            const preview = { ...doc.data };
            fitTileset(preview, size.width, size.height);
            const shifted = preview.columns !== doc.data.columns;
            if (!confirm(`Sostituire ${imagePath} (${doc.data.imagewidth}×${doc.data.imageheight}) con ${file!.name} (${size.width}×${size.height})?`
              + (shifted ? `\n\nAttenzione: le colonne passano da ${doc.data.columns} a ${preview.columns}, quindi gli ID delle tile cambiano e le mappe esistenti risulteranno spostate.` : ""))) return;
            if (!await editor.upload(imagePath, file!, true)) return;
            editor.editTileset(doc.path, (data) => fitTileset(data, size.width, size.height));
          }} />
          <button onClick={() => editor.open({ tab: "immagini", path: imagePath })}>Mostra tra le immagini</button>
        </div>
      )}
      <div className="bottoni">
        {doc.dirty && <button onClick={async () => {
          if (!confirm("Scartare le modifiche non salvate di questo tileset?")) return;
          doc.dirty = false;
          await editor.refresh();
        }}>Scarta modifiche</button>}
        <button className="pericolo" onClick={async () => {
          const warning = usages.length ? `\n\nÈ usato da: ${usages.join(", ")}. Quelle mappe non si apriranno più correttamente.` : "";
          if (!confirm(`Eliminare ${doc.path}? Il file va nel cestino in local-data/backup/eliminati; l'immagine resta.${warning}`)) return;
          if (await editor.remove(doc.path)) onDeleted();
        }}>Elimina tileset</button>
      </div>
    </div>
  );
}

// ———————————————————————————————————————————— Nuovo tileset

function NewTilesetDialog({ initialImage, onClose, onCreated }: { initialImage: string; onClose: () => void; onCreated: (path: string) => void }) {
  const editor = useStore();
  const [kind, setKind] = useState<"atlante" | "collezione">("atlante");
  const [name, setName] = useState(initialImage ? stem(initialImage) : "");
  const [image, setImage] = useState(initialImage);
  const [upload, setUpload] = useState<File>();
  const [tile, setTile] = useState({ w: 16, h: 16, margin: 0, spacing: 0 });
  const [size, setSize] = useState<{ width: number; height: number }>();
  const id = slug(name) || "tileset";
  const target = `tiled/${id}.tsj`;
  const exists = editor.tilesets.has(target) || editor.files.includes(target);

  useEffect(() => {
    let alive = true;
    setSize(undefined);
    if (upload) imageSize(upload).then((value) => alive && setSize(value), () => undefined);
    else if (editor.files.includes(image)) loadImage(editor.url(image)).then((loaded) => alive && setSize({ width: loaded.naturalWidth, height: loaded.naturalHeight }), () => undefined);
    return () => {
      alive = false;
    };
  }, [image, upload]);

  const draft: TiledTileset = { name, tilewidth: tile.w, tileheight: tile.h, tilecount: 0, columns: 0, margin: tile.margin, spacing: tile.spacing };
  if (size) fitTileset(draft, size.width, size.height);
  const valid = name.trim() && !exists && (kind === "collezione" || ((upload || editor.files.includes(image)) && size));

  return (
    <Modal title="Nuovo tileset" onClose={onClose}>
      <div className="modulo">
        <div className="segmenti">
          <button className={kind === "atlante" ? "attivo" : ""} onClick={() => setKind("atlante")}>Da un'immagine a griglia</button>
          <button className={kind === "collezione" ? "attivo" : ""} onClick={() => setKind("collezione")}>Raccolta di immagini (sprite)</button>
        </div>
        <Field label="Nome"><input autoFocus value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <p className="nota">File: <code>{target}</code>{exists && <b className="errore"> esiste già</b>}</p>
        {kind === "atlante" ? (
          <>
            <Field label="Immagine del progetto">
              <input list="immagini-nuovo-tileset" value={upload ? "" : image} disabled={Boolean(upload)} placeholder="tiled/foglio.png" onChange={(event) => setImage(event.target.value)} />
              <datalist id="immagini-nuovo-tileset">{editor.files.filter(isPng).map((path) => <option key={path} value={path} />)}</datalist>
            </Field>
            <div className="riga">
              <UploadButton label={upload ? `Caricherà ${upload.name}` : "…oppure carica un PNG"} onFiles={([file]) => setUpload(file)} />
              {upload && <button className="icona" onClick={() => setUpload(undefined)} aria-label="Annulla caricamento">✕</button>}
            </div>
            <div className="riga">
              <Field label="Larghezza tile"><NumberInput value={tile.w} min={1} onChange={(w) => setTile({ ...tile, w })} /></Field>
              <Field label="Altezza tile"><NumberInput value={tile.h} min={1} onChange={(h) => setTile({ ...tile, h })} /></Field>
              <Field label="Margine"><NumberInput value={tile.margin} onChange={(margin) => setTile({ ...tile, margin })} /></Field>
              <Field label="Spaziatura"><NumberInput value={tile.spacing} onChange={(spacing) => setTile({ ...tile, spacing })} /></Field>
            </div>
            {size && <p className="nota">{size.width}×{size.height} px → {draft.columns} colonne, {draft.tilecount} tile.{(size.width - 2 * tile.margin + tile.spacing) % (tile.w + tile.spacing) ? " La larghezza non è un multiplo della tile: l'avanzo viene ignorato." : ""}</p>}
          </>
        ) : <p className="nota">Il tileset parte vuoto: aggiungi le immagini dalla galleria dopo averlo creato.</p>}
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!valid || editor.busy} onClick={async () => {
            let source = image;
            if (kind === "atlante" && upload) {
              source = `tiled/${upload.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`;
              const overwrite = editor.files.includes(source);
              if (overwrite && !confirm(`${source} esiste già. Sostituirlo?`)) return;
              if (!await editor.upload(source, upload, overwrite)) return;
            }
            const data: TiledTileset = {
              type: "tileset", version: "1.10", tiledversion: "1.10.2", name: name.trim(),
              tilewidth: kind === "atlante" ? tile.w : 16, tileheight: kind === "atlante" ? tile.h : 16, tilecount: 0, columns: 0,
              margin: kind === "atlante" ? tile.margin : 0, spacing: kind === "atlante" ? tile.spacing : 0,
            };
            if (kind === "atlante" && size) {
              data.image = relativePath(target, source);
              fitTileset(data, size.width, size.height);
            }
            editor.tilesets.set(target, { path: target, data, dirty: true });
            await editor.saveAll();
            onCreated(target);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}

