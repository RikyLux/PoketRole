/** Scheda Animazioni: animazioni delle tile (Tiled) e animazioni a fotogrammi di gioco.json. */
import { useEffect, useMemo, useRef, useState } from "react";
import { animationFrames as framesOf } from "../shared/animation.ts";
import type { FrameAnimationData } from "../shared/data.ts";
import { getString } from "../shared/tiled.ts";
import { Empty, Field, FramePlayer, ImageSelect, Modal, NumberInput, ZoomControl, gridCells, useImage, useWheelZoom } from "./common.tsx";
import { AssetStore, slug, stem, useStore, type TilesetDoc } from "./store.ts";
import { TileAtlas, TileThumb } from "./tileset.tsx";

export function AnimationsTab() {
  const editor = useStore();
  const focus = editor.focus?.tab === "animazioni" ? editor.focus : undefined;
  const [mode, setMode] = useState<"tile" | "fotogrammi">(focus?.tileset ? "tile" : focus?.animazione || focus?.nuovaDa ? "fotogrammi" : "tile");
  useEffect(() => {
    if (focus?.tileset) setMode("tile");
    else if (focus?.animazione || focus?.nuovaDa) setMode("fotogrammi");
  }, [focus]);
  return (
    <div className="colonna">
      <div className="segmenti sotto-schede" role="group" aria-label="Tipo di animazione">
        <button aria-pressed={mode === "tile"} className={mode === "tile" ? "attivo" : ""} onClick={() => setMode("tile")}>Tile animate</button>
        <button aria-pressed={mode === "fotogrammi"} className={mode === "fotogrammi" ? "attivo" : ""} onClick={() => setMode("fotogrammi")}>Animazioni a fotogrammi</button>
      </div>
      {mode === "tile" ? <TileAnimations /> : <FrameAnimations />}
    </div>
  );
}

// ———————————————————————————————————————————— Tile animate

function TileAnimations() {
  const editor = useStore();
  const focus = editor.focus?.tab === "animazioni" ? editor.focus : undefined;
  const atlases = [...editor.tilesets.values()].filter((doc) => doc.data.image).sort((a, b) => a.path.localeCompare(b.path));
  const [path, setPath] = useState(focus?.tileset ?? atlases.find((doc) => doc.data.tiles?.some((tile) => tile.animation?.length))?.path ?? atlases[0]?.path ?? "");
  const [base, setBase] = useState<number | undefined>(focus?.tile);
  const [clickMode, setClickMode] = useState<"base" | "fotogramma">(focus?.tile !== undefined ? "fotogramma" : "base");
  const [zoom, setZoom] = useState(3);
  const doc = editor.tilesets.get(path) ?? atlases[0];
  const wheel = useWheelZoom((update) => setZoom(update));

  useEffect(() => {
    if (!focus) return;
    if (focus.tileset) setPath(focus.tileset);
    if (focus.tile !== undefined) {
      setBase(focus.tile);
      setClickMode("fotogramma");
    }
    editor.focus = undefined;
  }, [focus]);

  if (!doc) return <Empty>Nessun tileset con immagine: creane uno nella scheda Tileset.</Empty>;
  const animated = (doc.data.tiles ?? []).filter((tile) => tile.animation?.length);
  const frames = base !== undefined ? editor.tile(doc.path, base)?.animation ?? [] : [];

  const addFrames = (ids: number[]) => editor.editTileset(doc.path, () => {
    const tile = editor.tile(doc.path, base!, true)!;
    const duration = tile.animation?.at(-1)?.duration ?? 200;
    tile.animation = [...(tile.animation ?? []), ...ids.map((tileid) => ({ tileid, duration }))];
  });

  return (
    <div className="tre-colonne">
      <aside className="elenco">
        <div className="barra">
          <select aria-label="Tileset da animare" value={doc.path} onChange={(event) => {
            setPath(event.target.value);
            setBase(undefined);
            setClickMode("base");
          }}>
            {atlases.map((item) => <option key={item.path} value={item.path}>{item.data.name}{item.dirty ? " ●" : ""}</option>)}
          </select>
        </div>
        <ul className="con-anteprima">
          {animated.map((tile) => (
            <li key={tile.id}>
              <button className={tile.id === base ? "attivo" : ""} onClick={() => {
                setBase(tile.id);
                setClickMode("fotogramma");
              }}>
                <TileThumb doc={doc} id={tile.id} scale={2} />
                <span>
                  <span className="nome">#{tile.id} {getString(tile, "Elemento")}</span>
                  <small>{tile.animation!.length} fotogrammi · {tile.animation!.reduce((sum, frame) => sum + frame.duration, 0)} ms</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!animated.length && <Empty>Nessuna tile animata. Scegli una tile base nell'atlante, poi aggiungi i fotogrammi.</Empty>}
      </aside>
      <section className="centro" onWheel={wheel}>
        <div className="barra">
          <div className="segmenti">
            <button aria-pressed={clickMode === "base"} className={clickMode === "base" ? "attivo" : ""} onClick={() => setClickMode("base")}>Scegli tile base</button>
            <button aria-pressed={clickMode === "fotogramma"} className={clickMode === "fotogramma" ? "attivo" : ""} disabled={base === undefined} onClick={() => setClickMode("fotogramma")}>Aggiungi fotogrammi</button>
          </div>
          <span className="spazio" />
          <ZoomControl zoom={zoom} setZoom={setZoom} />
        </div>
        <div className="scorri">
          <TileAtlas
            doc={doc}
            zoom={zoom}
            overlays={false}
            selected={base !== undefined ? [base] : []}
            sequence={frames.map((frame) => frame.tileid)}
            onSelect={(ids) => {
              if (clickMode === "base" || base === undefined) {
                setBase(ids[0]);
                setClickMode("fotogramma");
              } else {
                addFrames(ids);
              }
            }}
          />
        </div>
        <p className="legenda">La tile base (bordo rosso) è quella che si dipinge sulla mappa; i fotogrammi numerati sono le tile che si alternano. Trascinando aggiungi più fotogrammi in ordine di lettura.</p>
      </section>
      <aside className="dettaglio" aria-label="Sequenza della tile">
        {base !== undefined ? <TileAnimationEditor key={`${doc.path}:${base}`} doc={doc} id={base} /> : <Empty>Scegli una tile base nell’atlante per iniziare.</Empty>}
      </aside>
    </div>
  );
}

function TileAnimationEditor({ doc, id }: { doc: TilesetDoc; id: number }) {
  const editor = useStore();
  const tile = editor.tile(doc.path, id);
  const frames = tile?.animation ?? [];
  const [all, setAll] = useState(200);
  const [playing, setPlaying] = useState(true);
  const edit = (change: (list: { tileid: number; duration: number }[]) => { tileid: number; duration: number }[]) => editor.editTileset(doc.path, (data) => {
    const target = editor.tile(doc.path, id, true)!;
    const next = change([...(target.animation ?? [])]);
    if (next.length) target.animation = next;
    else delete target.animation;
    AssetStore.prune(data);
  });
  const total = frames.reduce((sum, frame) => sum + frame.duration, 0);
  return (
    <div className="pannello">
      <h3>Tile #{id} {getString(tile, "Elemento")}</h3>
      <div className="anteprima-grande">
        <TileThumb doc={doc} id={id} scale={8} animate={playing} />
      </div>
      {frames.length > 1 && <button className="piccolo" onClick={() => setPlaying(!playing)}>{playing ? "⏸ Pausa" : "▶ Riproduci"}</button>}
      <p className="nota">{frames.length ? `${frames.length} fotogrammi, ciclo di ${total} ms (${(1000 * frames.length / Math.max(1, total)).toFixed(1)} fps medi).` : "Nessun fotogramma: clicca le tile nell'atlante per aggiungerle."}</p>
      <ol className="fotogrammi">
        {frames.map((frame, index) => (
          <li key={index}>
            <TileThumb doc={doc} id={frame.tileid} scale={2} animate={false} />
            <span>#{frame.tileid}</span>
            <NumberInput label={`Durata del fotogramma ${index + 1} in millisecondi`} value={frame.duration} min={10} step={10} width={64} onChange={(duration) => edit((list) => list.map((item, i) => i === index ? { ...item, duration } : item))} />
            <small>ms</small>
            <button className="icona" disabled={!index} onClick={() => edit((list) => {
              [list[index - 1], list[index]] = [list[index]!, list[index - 1]!];
              return list;
            })} aria-label="Sposta su">↑</button>
            <button className="icona" disabled={index === frames.length - 1} onClick={() => edit((list) => {
              [list[index + 1], list[index]] = [list[index]!, list[index + 1]!];
              return list;
            })} aria-label="Sposta giù">↓</button>
            <button className="icona" onClick={() => edit((list) => list.filter((_, i) => i !== index))} aria-label="Rimuovi">✕</button>
          </li>
        ))}
      </ol>
      {frames.length > 0 && (
        <>
          <div className="riga">
            <span>Durata per tutti</span>
            <NumberInput value={all} min={10} step={10} width={64} onChange={setAll} />
            <button className="piccolo" onClick={() => edit((list) => list.map((item) => ({ ...item, duration: all })))}>Applica</button>
          </div>
          <div className="bottoni">
            <button onClick={() => edit((list) => [...list].reverse())}>Inverti ordine</button>
            <button onClick={() => edit((list) => [...list, ...[...list].reverse().slice(1, -1)])} title="Aggiunge i fotogrammi a ritroso (avanti e indietro)">Avanti e indietro</button>
            <button className="pericolo" onClick={() => edit(() => [])}>Rimuovi animazione</button>
          </div>
        </>
      )}
      {!frames.some((frame) => frame.tileid === id) && frames.length > 0 && (
        <p className="nota">Di solito il primo fotogramma è la tile base stessa (#{id}).</p>
      )}
    </div>
  );
}

// ———————————————————————————————————————————— Animazioni a fotogrammi

export function AnimationPreview({ animation, scale = 3, maxSize, playing = true }: { animation: FrameAnimationData; scale?: number; maxSize?: number; playing?: boolean }) {
  const editor = useStore();
  const url = editor.url(animation.immagine);
  const { image } = useImage(url);
  const { rects, durations } = framesOf(animation, image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined);
  if (!image) return <div className="carica" style={{ width: maxSize ?? 48, height: maxSize ?? 48 }} />;
  return <FramePlayer url={url} rects={rects} durations={durations} scale={scale} maxSize={maxSize} loop={animation.ciclo !== false} playing={playing} />;
}

function FrameAnimations() {
  const editor = useStore();
  const focus = editor.focus?.tab === "animazioni" ? editor.focus : undefined;
  const animations = editor.game.animazioni ?? {};
  const ids = Object.keys(animations).sort();
  const [selected, setSelected] = useState(focus?.animazione ?? ids[0] ?? "");
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState<string | undefined>(focus?.nuovaDa);

  useEffect(() => {
    if (!focus) return;
    if (focus.animazione) setSelected(focus.animazione);
    if (focus.nuovaDa !== undefined) setCreating(focus.nuovaDa);
    editor.focus = undefined;
  }, [focus]);

  const shown = ids.filter((id) => id.includes(filter.toLowerCase()) || animations[id]!.immagine.toLowerCase().includes(filter.toLowerCase()));
  const current = animations[selected];
  return (
    <div className="tre-colonne">
      <aside className="elenco">
        <div className="barra">
          <input type="search" aria-label="Cerca animazioni" placeholder="Cerca animazioni…" value={filter} onChange={(event) => setFilter(event.target.value)} />
          <button className="primario" onClick={() => setCreating("")}>+ Nuova</button>
        </div>
        <ul className="con-anteprima">
          {shown.slice(0, 400).map((id) => (
            <li key={id}>
              <button aria-pressed={id === selected} className={id === selected ? "attivo" : ""} onClick={() => setSelected(id)}>
                <AnimationPreview animation={animations[id]!} maxSize={40} playing={id === selected} />
                <span>
                  <span className="nome">{id}</span>
                  <small>{animations[id]!.fotogrammi?.length ?? "tutti i"} fotogrammi · {animations[id]!.durata} ms</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {shown.length > 400 && <p className="nota">Mostrate le prime 400: affina la ricerca.</p>}
        {!ids.length && <Empty>Nessuna animazione. Creane una da un foglio di fotogrammi, per esempio dagli effetti della Libreria.</Empty>}
        {ids.length > 0 && !shown.length && <Empty>Nessuna animazione corrisponde alla ricerca.</Empty>}
      </aside>
      {current ? <FrameAnimationEditor key={selected} id={selected} animation={current} onRenamed={setSelected} onDeleted={() => setSelected("")} /> : (
        <section className="centro"><Empty>Scegli un'animazione o creane una nuova.</Empty></section>
      )}
      {creating !== undefined && (
        <NewAnimationDialog initialImage={creating} onClose={() => setCreating(undefined)} onCreated={(id) => {
          setSelected(id);
          setCreating(undefined);
        }} />
      )}
    </div>
  );
}

/** Foglio con la griglia dei fotogrammi: clic per aggiungere o togliere una cella dalla sequenza. */
export function SheetGrid({ url, frameW, frameH, order, zoom, onCell }: { url: string; frameW: number; frameH: number; order: number[]; zoom: number; onCell?: (index: number, event: React.MouseEvent) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { image } = useImage(url);
  const width = image?.naturalWidth ?? 0;
  const height = image?.naturalHeight ?? 0;
  const cells = gridCells(width, height, frameW, frameH);
  const columns = Math.max(1, Math.floor(width / Math.max(1, frameW)));
  useEffect(() => {
    const element = canvas.current;
    if (!element || !image) return;
    const context = element.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, element.width, element.height);
    context.drawImage(image, 0, 0, width * zoom, height * zoom);
    context.strokeStyle = "rgba(120, 200, 255, 0.45)";
    context.lineWidth = 1;
    for (const cell of cells) context.strokeRect(cell.x * zoom + 0.5, cell.y * zoom + 0.5, cell.w * zoom - 1, cell.h * zoom - 1);
    const positions = new Map<number, number[]>();
    order.forEach((cell, index) => positions.set(cell, [...(positions.get(cell) ?? []), index + 1]));
    context.font = "bold 10px system-ui";
    context.textBaseline = "top";
    for (const [index, numbers] of positions) {
      const cell = cells[index];
      if (!cell) continue;
      context.strokeStyle = "#ffb020";
      context.lineWidth = 2;
      context.strokeRect(cell.x * zoom + 1, cell.y * zoom + 1, cell.w * zoom - 2, cell.h * zoom - 2);
      const label = numbers.join(",");
      context.fillStyle = "#ffb020";
      context.fillRect(cell.x * zoom + 1, cell.y * zoom + 1, 6 + label.length * 6, 12);
      context.fillStyle = "#101418";
      context.fillText(label, cell.x * zoom + 3, cell.y * zoom + 2);
    }
  }, [image, frameW, frameH, order.join(), zoom]);
  if (!image) return <div className="carica" style={{ width: 128, height: 128 }} />;
  return (
    <canvas
      ref={canvas}
      width={width * zoom}
      height={height * zoom}
      className="atlante scacchi"
      onMouseDown={(event) => {
        const rect = canvas.current!.getBoundingClientRect();
        const x = Math.floor((event.clientX - rect.left) / zoom / frameW);
        const y = Math.floor((event.clientY - rect.top) / zoom / frameH);
        const index = y * columns + x;
        if (x < columns && index < cells.length) onCell?.(index, event);
      }}
    />
  );
}

/** Proposte per la misura del fotogramma in base alla forma del foglio. */
export function frameGuesses(width: number, height: number) {
  const guesses: { label: string; w: number; h: number }[] = [];
  if (width > height && width % height === 0) guesses.push({ label: `Striscia orizzontale: ${width / height} quadrati`, w: height, h: height });
  if (height > width && height % width === 0) guesses.push({ label: `Striscia verticale: ${height / width} quadrati`, w: width, h: width });
  for (const size of [16, 32, 64]) {
    if (width % size === 0 && height % size === 0 && (width > size || height > size)) guesses.push({ label: `Griglia ${size}×${size}`, w: size, h: size });
  }
  guesses.push({ label: "Immagine intera", w: width, h: height });
  return guesses.filter((guess, index) => guesses.findIndex((other) => other.w === guess.w && other.h === guess.h) === index);
}

function FrameAnimationEditor({ id, animation, onRenamed, onDeleted }: { id: string; animation: FrameAnimationData; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const url = editor.url(animation.immagine);
  const { image, failed } = useImage(url);
  const size = image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined;
  const { cells, order, rects, durations } = framesOf(animation, size);
  const [zoom, setZoom] = useState(3);
  const [playing, setPlaying] = useState(true);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(id);
  const wheel = useWheelZoom((update) => setZoom(update));
  const usedBy = useMemo(() => Object.entries(editor.game.mosse ?? {}).filter(([, move]) => move.animazione === id).map(([key]) => key), [id, editor.version]);
  const set = (change: Partial<FrameAnimationData>) => {
    const next: FrameAnimationData = { ...animation, ...change };
    if (!next.fotogrammi?.length) delete next.fotogrammi;
    if (!next.durate?.length) delete next.durate;
    if (next.ciclo !== false) delete next.ciclo;
    editor.setAnimation(id, next);
  };
  const explicit = animation.fotogrammi ?? null;
  const timing = order.map((_, index) => animation.durate?.[index] ?? animation.durata);
  const selectedFrame = Math.max(0, Math.min(step, rects.length - 1));
  const sourceIndex = order.flatMap((id, index) => cells[id] ? [index] : [])[selectedFrame];
  const reverse = [...order].reverse();

  return (
    <>
      <section className="centro" onWheel={wheel}>
        <div className="barra">
          <strong>{id}</strong>
          {size && <span className="nota">{size.width}×{size.height} px · {cells.length} celle</span>}
          <span className="spazio" />
          <ZoomControl zoom={zoom} setZoom={setZoom} />
        </div>
        <div className="scorri">
          {failed ? <Empty>Immagine non trovata: {animation.immagine}</Empty> : (
            <SheetGrid url={url} frameW={animation.larghezza} frameH={animation.altezza} order={order} zoom={zoom} onCell={(index, event) => {
              const list = explicit ?? [];
              if (!explicit) set({ fotogrammi: [index], durate: undefined });
              else if (event.shiftKey || !list.includes(index)) set({ fotogrammi: [...list, index], durate: animation.durate ? [...timing, animation.durata] : undefined });
              else set({ fotogrammi: list.filter((item) => item !== index), durate: animation.durate ? timing.filter((_, n) => list[n] !== index) : undefined });
            }} />
          )}
        </div>
        <div className="sequenza">
          <div className="sequenza-testa">
            <strong>Sequenza</strong>
            <small>{rects.length} fotogrammi · {durations.reduce((sum, duration) => sum + duration, 0)} ms</small>
          </div>
          {size && rects.length > 0 && (
            <ol className="sequenza-frame" aria-label="Fotogrammi in ordine di riproduzione">
              {rects.map((rect, index) => {
                const scale = Math.min(2, 36 / Math.max(rect.w, rect.h));
                const active = !playing && index === selectedFrame;
                return (
                  <li key={index}>
                    <button className={active ? "attivo" : ""} aria-pressed={active} onClick={() => {
                      setStep(index);
                      setPlaying(false);
                    }} aria-label={`Fotogramma ${index + 1}, ${durations[index]} ms`}>
                      <span className="sequenza-miniatura scacchi" style={{ width: rect.w * scale, height: rect.h * scale }}>
                        <img src={url} alt="" draggable={false} width={size.width * scale} height={size.height * scale} style={{ left: -rect.x * scale, top: -rect.y * scale }} />
                      </span>
                      <small>{index + 1}</small>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="legenda">Clicca una cella del foglio per aggiungerla o rimuoverla. Usa Maiusc+clic per ripeterla.</p>
        </div>
      </section>
      <aside className="dettaglio" aria-label="Proprietà dell’animazione">
        <div className="pannello">
          <h3>Anteprima</h3>
          <div className="anteprima-grande">
            {image && rects.length ? <FramePlayer url={url} rects={rects} durations={durations} scale={4} maxSize={240} playing={playing} loop={animation.ciclo !== false} frame={playing ? undefined : selectedFrame} /> : <Empty>Nessun fotogramma.</Empty>}
          </div>
          <div className="riga">
            <button className="piccolo" onClick={() => setPlaying(!playing)}>{playing ? "⏸ Pausa" : "▶ Riproduci"}</button>
            {!playing && rects.length > 0 && (
              <>
                <button className="icona" onClick={() => setStep((selectedFrame - 1 + rects.length) % rects.length)} aria-label="Fotogramma precedente">◀</button>
                <span>{selectedFrame + 1}/{rects.length}</span>
                <button className="icona" onClick={() => setStep((selectedFrame + 1) % rects.length)} aria-label="Fotogramma successivo">▶</button>
              </>
            )}
          </div>
        </div>
        <div className="pannello">
          <h3>Animazione</h3>
          <Field label="ID">
            <span className="riga">
              <input value={name} onChange={(event) => setName(slug(event.target.value) || event.target.value)} />
              <button className="piccolo" disabled={!name || name === id || Boolean(editor.game.animazioni?.[name])} onClick={() => {
                editor.editGame((game) => {
                  game.animazioni![name] = animation;
                  delete game.animazioni![id];
                  for (const move of Object.values(game.mosse ?? {})) if (move.animazione === id) move.animazione = name;
                });
                onRenamed(name);
              }}>Rinomina</button>
            </span>
          </Field>
          <Field label="Immagine"><ImageSelect value={animation.immagine} folder="pacchetti/progetto/effetti" onChange={(immagine) => set({ immagine, fotogrammi: undefined, durate: undefined })} /></Field>
          <div className="riga">
            <Field label="Larghezza"><NumberInput value={animation.larghezza} min={1} onChange={(larghezza) => set({ larghezza, fotogrammi: undefined, durate: undefined })} /></Field>
            <Field label="Altezza"><NumberInput value={animation.altezza} min={1} onChange={(altezza) => set({ altezza, fotogrammi: undefined, durate: undefined })} /></Field>
          </div>
          {size && (
            <div className="proposte">
              {frameGuesses(size.width, size.height).map((guess) => (
                <button key={guess.label} className={`piccolo ${guess.w === animation.larghezza && guess.h === animation.altezza ? "attivo" : ""}`} onClick={() => set({ larghezza: guess.w, altezza: guess.h, fotogrammi: undefined, durate: undefined })}>{guess.label}</button>
              ))}
            </div>
          )}
          <div className="riga">
            <Field label="Durata predefinita (ms)"><NumberInput value={animation.durata} min={10} step={5} onChange={(durata) => set({ durata })} /></Field>
            <span className="nota">{durations.reduce((sum, duration) => sum + duration, 0)} ms totali</span>
          </div>
          {!playing && sourceIndex !== undefined && (
            <Field label={`Durata fotogramma ${selectedFrame + 1} (ms)`}>
              <NumberInput value={timing[sourceIndex]} min={10} step={5}
                onChange={(duration) => set({ durate: timing.map((value, index) => index === sourceIndex ? duration : value) })} />
            </Field>
          )}
          <label className="spunta"><input type="checkbox" checked={animation.ciclo !== false} onChange={(event) => set({ ciclo: event.target.checked })} /> Ripeti in ciclo</label>
          <p className="nota">Sequenza: {explicit ? explicit.map((index) => index + 1).join(", ") : `tutte le ${cells.length} celle`}</p>
          <div className="bottoni">
            <button disabled={!explicit} onClick={() => set({ fotogrammi: undefined, durate: undefined })}>Usa tutte le celle</button>
            <button disabled={!order.length} onClick={() => set({ fotogrammi: reverse, durate: animation.durate ? [...timing].reverse() : undefined })}>Inverti</button>
            <button disabled={order.length < 3} onClick={() => set({ fotogrammi: [...order, ...reverse.slice(1, -1)], durate: animation.durate ? [...timing, ...[...timing].reverse().slice(1, -1)] : undefined })}>Avanti e indietro</button>
          </div>
          <p className="nota">Usata da: {usedBy.length ? usedBy.map((move) => `mossa ${move}`).join(", ") : "nessuna mossa"}.</p>
          <div className="bottoni">
            <button onClick={() => editor.open({ tab: "immagini", path: animation.immagine })}>Mostra l'immagine</button>
            <button className="pericolo" onClick={() => {
              if (!confirm(`Eliminare l'animazione “${id}” da gioco.json? L'immagine resta.${usedBy.length ? `\n\nÈ usata dalle mosse: ${usedBy.join(", ")}.` : ""}`)) return;
              editor.editGame((game) => {
                delete game.animazioni![id];
              });
              onDeleted();
            }}>Elimina</button>
          </div>
        </div>
      </aside>
    </>
  );
}

function NewAnimationDialog({ initialImage, onClose, onCreated }: { initialImage: string; onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const [image, setImage] = useState(initialImage);
  const [id, setId] = useState(initialImage ? slug(stem(initialImage)) : "");
  const { image: loaded } = useImage(editor.files.includes(image) ? editor.url(image) : undefined);
  const exists = Boolean(editor.game.animazioni?.[id]);
  return (
    <Modal title="Nuova animazione a fotogrammi" onClose={onClose}>
      <div className="modulo">
        <Field label="Immagine (foglio di fotogrammi)">
          <ImageSelect value={image} folder="pacchetti/progetto/effetti" onChange={(path) => {
            setImage(path);
            if (!id) setId(slug(stem(path)));
          }} />
        </Field>
        <Field label="ID"><input value={id} onChange={(event) => setId(slug(event.target.value))} /></Field>
        {exists && <p className="errore">Esiste già un'animazione con questo ID.</p>}
        {loaded && <p className="nota">{loaded.naturalWidth}×{loaded.naturalHeight} px. Misura proposta: {frameGuesses(loaded.naturalWidth, loaded.naturalHeight)[0]!.label}. Potrai cambiarla subito dopo.</p>}
        <p className="nota">Per un effetto della Libreria GBA, importalo prima dalla scheda Libreria (pulsante “Crea animazione”).</p>
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists || !loaded} onClick={() => {
            const guess = frameGuesses(loaded!.naturalWidth, loaded!.naturalHeight)[0]!;
            editor.setAnimation(id, { immagine: image, larghezza: guess.w, altezza: guess.h, durata: 100 });
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
