/** Scheda Sprite: registro `sprite` di gioco.json con anteprime animate. */
import { useEffect, useMemo, useState } from "react";
import type { SpriteData } from "../shared/data.ts";
import { Empty, FACINGS, Field, FramePlayer, ImageSelect, Modal, NumberInput, Pixel, spriteFrames, useImage } from "./common.tsx";
import { SheetGrid } from "./animazioni.tsx";
import { slug, stem, useStore } from "./store.ts";

type Kind = "statico" | "camminata" | "striscia";
const kindOf = (sprite: SpriteData): Kind => sprite.camminata ? "camminata" : sprite.fotogrammi && sprite.fotogrammi > 1 ? "striscia" : "statico";
const KIND_LABEL: Record<Kind, string> = { statico: "Immagine fissa", camminata: "Camminata 3×4", striscia: "Striscia animata" };

/** Gruppo dell'ID (prefisso prima del primo trattino per gli ID generati, es. gba-, ogg-). */
function groupOf(id: string, sprite: SpriteData) {
  const kind = id.startsWith("ogg-") ? "Oggetti" : sprite.camminata ? "Personaggi" : "Altro";
  // Le voci importate da un pacchetto (pacchetti/<id>/) si raggruppano per pacchetto.
  if (sprite.pacchetto) return `${sprite.pacchetto[0].toUpperCase()}${sprite.pacchetto.slice(1)} · ${kind}`;
  if (id.startsWith("gba-")) return "Libreria GBA";
  return kind;
}

export function SpriteTab() {
  const editor = useStore();
  const focus = editor.focus?.tab === "sprite" ? editor.focus : undefined;
  const sprites = editor.game.sprite ?? {};
  const ids = Object.keys(sprites).sort();
  const [selected, setSelected] = useState(focus?.id ?? ids[0] ?? "");
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<Kind | "">("");
  const [creating, setCreating] = useState<string | undefined>(focus?.nuovoDa);

  useEffect(() => {
    if (!focus) return;
    if (focus.id) setSelected(focus.id);
    if (focus.nuovoDa !== undefined) setCreating(focus.nuovoDa);
    editor.focus = undefined;
  }, [focus]);

  const shown = ids.filter((id) => (!kind || kindOf(sprites[id]!) === kind) && (id.includes(filter.toLowerCase()) || sprites[id]!.immagine.toLowerCase().includes(filter.toLowerCase())));
  const groups = new Map<string, string[]>();
  for (const id of shown) {
    const group = groupOf(id, sprites[id]!);
    groups.set(group, [...(groups.get(group) ?? []), id]);
  }
  const current = sprites[selected];

  return (
    <div className="due-colonne">
      <section className="centro">
        <div className="barra">
          <input type="search" aria-label="Cerca sprite" placeholder={`Cerca tra ${ids.length} sprite…`} value={filter} onChange={(event) => setFilter(event.target.value)} />
          <select aria-label="Tipo di sprite" value={kind} onChange={(event) => setKind(event.target.value as Kind | "")}>
            <option value="">Tutti i tipi</option>
            {(Object.keys(KIND_LABEL) as Kind[]).map((item) => <option key={item} value={item}>{KIND_LABEL[item]}</option>)}
          </select>
          <span className="spazio" />
          <button className="primario" onClick={() => setCreating("")}>+ Nuovo sprite</button>
        </div>
        <div className="scorri">
          {[...groups].map(([group, list]) => (
            <section key={group} className="gruppo">
              <h3>{group} <small>({list.length})</small></h3>
              <div className="galleria">
                {list.map((id) => (
                  <button key={id} aria-pressed={id === selected} className={`carta carta-sprite ${id === selected ? "attivo" : ""}`} onClick={() => setSelected(id)}>
                    <span className="sprite-copertina"><SpritePreview sprite={sprites[id]!} maxSize={65} playing={id === selected} /></span>
                    <strong title={id}>{id}</strong>
                    <small>{KIND_LABEL[kindOf(sprites[id]!)]}</small>
                  </button>
                ))}
              </div>
            </section>
          ))}
          {!shown.length && <Empty>{ids.length ? "Nessuno sprite corrisponde alla ricerca." : "Crea uno sprite da un’immagine PNG con il pulsante Nuovo sprite."}</Empty>}
        </div>
      </section>
      <aside className="dettaglio" aria-label="Dettagli sprite">
        {current ? <SpriteEditor key={selected} id={selected} sprite={current} onRenamed={setSelected} onDeleted={() => setSelected("")} /> : <Empty>Scegli uno sprite.</Empty>}
      </aside>
      {creating !== undefined && <NewSpriteDialog initialImage={creating} onClose={() => setCreating(undefined)} onCreated={(id) => {
        setSelected(id);
        setCreating(undefined);
      }} />}
    </div>
  );
}

export function SpritePreview({ sprite, row = 0, scale = 3, maxSize, playing = true }: { sprite: SpriteData; row?: number; scale?: number; maxSize?: number; playing?: boolean }) {
  const editor = useStore();
  const url = editor.url(sprite.immagine);
  const { image, failed } = useImage(url);
  if (failed) return <div className="manca">mancante</div>;
  if (!image) return <div className="carica" style={{ width: maxSize ?? 48, height: maxSize ?? 48 }} />;
  const { rects, durations } = spriteFrames(sprite, { width: image.naturalWidth, height: image.naturalHeight }, row);
  return <FramePlayer url={url} rects={rects} durations={durations} scale={scale} maxSize={maxSize} playing={playing} />;
}

function SpriteEditor({ id, sprite, onRenamed, onDeleted }: { id: string; sprite: SpriteData; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const url = editor.url(sprite.immagine);
  const { image, failed } = useImage(url);
  const [name, setName] = useState(id);
  const [walking, setWalking] = useState(true);
  const usages = useMemo(() => editor.spriteUsages(id), [id, editor.version]);
  const kind = kindOf(sprite);
  const set = (change: Partial<SpriteData>) => {
    const next: SpriteData = { ...sprite, ...change };
    for (const key of Object.keys(next) as (keyof SpriteData)[]) if (next[key] === undefined || next[key] === false) delete next[key];
    editor.setSprite(id, next);
  };
  const size = image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined;

  const warnings: string[] = [];
  if (size && kind === "camminata") {
    const w = sprite.larghezza ?? size.width / 3;
    const h = sprite.altezza ?? size.height / 4;
    if (w * 3 !== size.width || h * 4 !== size.height) warnings.push(`Un foglio di camminata dovrebbe misurare ${w * 3}×${h * 4} px (3 colonne × 4 righe di ${w}×${h}); questo è ${size.width}×${size.height}.`);
  }
  if (size && kind === "striscia" && !sprite.larghezza && !sprite.altezza) {
    const total = sprite.verticale ? size.height : size.width;
    if (total % sprite.fotogrammi!) warnings.push(`${sprite.verticale ? "L'altezza" : "La larghezza"} (${total} px) non è divisibile per ${sprite.fotogrammi} fotogrammi.`);
  }

  return (
    <>
      <div className="pannello">
        <div className="identita-risorsa"><h2>{id}</h2><span>{KIND_LABEL[kind]}</span></div>
        <div className="anteprima-grande">
          {kind === "camminata" ? (
            <div className="direzioni">
              {FACINGS.map((facing) => (
                <figure key={facing.id}>
                  <SpritePreview sprite={sprite} row={facing.row} scale={4} maxSize={128} playing={walking} />
                  <figcaption>{facing.label}</figcaption>
                </figure>
              ))}
            </div>
          ) : <SpritePreview sprite={sprite} scale={4} maxSize={200} playing={walking} />}
        </div>
        {kind !== "statico" && <button className="piccolo" onClick={() => setWalking(!walking)}>{walking ? "⏸ Pausa" : "▶ Riproduci"}</button>}
        {failed && <p className="errore">Immagine non trovata: {sprite.immagine}</p>}
        {warnings.map((warning) => <p key={warning} className="avviso">{warning}</p>)}
      </div>
      <div className="pannello">
        <h3>Proprietà dello sprite</h3>
        <Field label="ID">
          <span className="riga">
            <input value={name} onChange={(event) => setName(event.target.value)} />
            <button className="piccolo" disabled={!name || name === id || Boolean(editor.game.sprite[name])} onClick={() => {
              if (usages.length && !confirm(`Lo sprite è usato da: ${usages.join(", ")}.\nAggiorno il giocatore; gli eventi nelle mappe vanno aggiornati dall'editor. Continuare?`)) return;
              editor.editGame((game) => {
                game.sprite[name] = sprite;
                delete game.sprite[id];
                if (game.giocatore?.sprite === id) game.giocatore.sprite = name;
                if (game.giocatore?.corsa === id) game.giocatore.corsa = name;
              });
              onRenamed(name);
            }}>Rinomina</button>
          </span>
        </Field>
        <Field label="Immagine"><ImageSelect value={sprite.immagine} folder="pacchetti/progetto/personaggi" onChange={(immagine) => set({ immagine })} /></Field>
        <Field label="Tipo">
          <select value={kind} onChange={(event) => {
            const next = event.target.value as Kind;
            if (next === "camminata") set({ camminata: true, fotogrammi: undefined, verticale: undefined, durata: undefined });
            else if (next === "striscia") set({ camminata: undefined, fotogrammi: Math.max(2, sprite.fotogrammi ?? 2), larghezza: undefined, altezza: undefined });
            else set({ camminata: undefined, fotogrammi: undefined, verticale: undefined, durata: undefined });
          }}>
            {(Object.keys(KIND_LABEL) as Kind[]).map((item) => <option key={item} value={item}>{KIND_LABEL[item]}</option>)}
          </select>
        </Field>
        {kind === "striscia" && (
          <>
            <div className="riga">
              <Field label="Fotogrammi"><NumberInput value={sprite.fotogrammi} min={2} onChange={(fotogrammi) => set({ fotogrammi })} /></Field>
              <Field label="Durata (ms)"><NumberInput value={sprite.durata ?? 150} min={10} step={10} onChange={(durata) => set({ durata })} /></Field>
            </div>
            <label className="spunta"><input type="checkbox" checked={Boolean(sprite.verticale)} onChange={(event) => set({ verticale: event.target.checked || undefined })} /> Striscia verticale (fotogrammi in colonna)</label>
          </>
        )}
        <div className="riga">
          <Field label="Larghezza" hint="Vuoto = calcolata dall'immagine"><input type="number" min={1} style={{ width: 72 }} placeholder={size ? String(kind === "camminata" ? size.width / 3 : kind === "striscia" && !sprite.verticale ? size.width / (sprite.fotogrammi ?? 1) : size.width) : ""} value={sprite.larghezza ?? ""} onChange={(event) => set({ larghezza: event.target.value ? Number(event.target.value) : undefined })} /></Field>
          <Field label="Altezza" hint="Vuoto = calcolata dall'immagine"><input type="number" min={1} style={{ width: 72 }} placeholder={size ? String(kind === "camminata" ? size.height / 4 : kind === "striscia" && sprite.verticale ? size.height / (sprite.fotogrammi ?? 1) : size.height) : ""} value={sprite.altezza ?? ""} onChange={(event) => set({ altezza: event.target.value ? Number(event.target.value) : undefined })} /></Field>
        </div>
        {size && <p className="nota">Immagine {size.width}×{size.height} px.</p>}
        {kind === "camminata" && <p className="nota">Colonne: ferma, passo 1, passo 2. Righe: giù, sinistra, destra, su.</p>}
        <p className="nota">Usato da: {usages.length ? usages.join(", ") : "nessun evento né dal giocatore"}.</p>
        <div className="bottoni">
          <button onClick={() => editor.open({ tab: "immagini", path: sprite.immagine })}>Mostra l'immagine</button>
          <button className="pericolo" onClick={() => {
            if (!confirm(`Eliminare lo sprite “${id}” da gioco.json? L'immagine resta.${usages.length ? `\n\nÈ usato da: ${usages.join(", ")}.` : ""}`)) return;
            editor.editGame((game) => {
              delete game.sprite[id];
            });
            onDeleted();
          }}>Elimina</button>
        </div>
      </div>
      {image && kind !== "statico" && (
        <div className="pannello">
          <h3>Foglio</h3>
          <div className="scorri piccolo">
            <SheetGrid
              url={url}
              frameW={kind === "camminata" ? sprite.larghezza ?? size!.width / 3 : sprite.larghezza ?? (sprite.verticale ? size!.width : size!.width / (sprite.fotogrammi ?? 1))}
              frameH={kind === "camminata" ? sprite.altezza ?? size!.height / 4 : sprite.altezza ?? (sprite.verticale ? size!.height / (sprite.fotogrammi ?? 1) : size!.height)}
              order={[]}
              zoom={Math.max(1, Math.min(4, Math.floor(300 / size!.width)))}
            />
          </div>
        </div>
      )}
    </>
  );
}

function NewSpriteDialog({ initialImage, onClose, onCreated }: { initialImage: string; onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const [image, setImage] = useState(initialImage);
  const [id, setId] = useState(initialImage ? slug(stem(initialImage)) : "");
  const { image: loaded } = useImage(editor.files.includes(image) ? editor.url(image) : undefined);
  const guess: Kind = loaded ? (loaded.naturalWidth % 3 === 0 && loaded.naturalHeight % 4 === 0 && loaded.naturalHeight / 4 >= loaded.naturalWidth / 3 ? "camminata" : loaded.naturalWidth > loaded.naturalHeight * 1.5 && loaded.naturalWidth % loaded.naturalHeight === 0 ? "striscia" : "statico") : "statico";
  const [kind, setKind] = useState<Kind>();
  const chosen = kind ?? guess;
  const exists = Boolean(editor.game.sprite?.[id]);
  return (
    <Modal title="Nuovo sprite" onClose={onClose}>
      <div className="modulo">
        <Field label="Immagine">
          <ImageSelect value={image} folder="pacchetti/progetto/personaggi" onChange={(path) => {
            setImage(path);
            if (!id) setId(slug(stem(path)));
          }} />
        </Field>
        {loaded && <div className="anteprima-grande"><Pixel url={editor.url(image)} max={160} /></div>}
        <Field label="ID"><input value={id} onChange={(event) => setId(slug(event.target.value))} /></Field>
        {exists && <p className="errore">Esiste già uno sprite con questo ID.</p>}
        <Field label="Tipo">
          <select value={chosen} onChange={(event) => setKind(event.target.value as Kind)}>
            {(Object.keys(KIND_LABEL) as Kind[]).map((item) => <option key={item} value={item}>{KIND_LABEL[item]}{item === guess ? " (proposto)" : ""}</option>)}
          </select>
        </Field>
        {loaded && chosen === "camminata" && <p className="nota">Pose da {loaded.naturalWidth / 3}×{loaded.naturalHeight / 4} px.</p>}
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists || !loaded} onClick={() => {
            const data: SpriteData = { immagine: image };
            if (chosen === "camminata") Object.assign(data, { larghezza: loaded!.naturalWidth / 3, altezza: loaded!.naturalHeight / 4, camminata: true });
            if (chosen === "striscia") Object.assign(data, { fotogrammi: Math.max(2, Math.round(loaded!.naturalWidth / loaded!.naturalHeight)), durata: 150 });
            editor.setSprite(id, data);
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
