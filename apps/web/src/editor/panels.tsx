import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BEHAVIORS, DIRECTIONS, ENCOUNTER_TERRAINS, TILE, getProp, getString, isWater, layerRole, objectCell, placeObject, readBorder, readConnections,
  readEncounters, setProp, tileBehavior, tileRect, type Connection, type Direction, type EncounterSlot, type TiledObject,
  type EncounterTable, type EncounterTerrain,
} from "../shared/tiled.ts";
import { checkScript, SCRIPT_COMMANDS } from "../shared/script-syntax.ts";
import { EVENT_STYLE, eventStyle, tilesetLabel } from "./MapCanvas.tsx";
import { store, useStore, type MapDoc, type StampCell } from "./store.ts";

export const MUSIC = ["", "borgo", "percorso", "casa", "lotta", "vittoria"];
export const BATTLE_BACKGROUNDS = ["prato", "erba", "interno", "acqua"];
const MOVEMENTS = ["fermo", "gira", "vaga", "fisso"];

// ———————————————————————————————————————————— Campi che modificano proprietà Tiled

/** Il primo cambiamento dopo il focus salva uno stato per “annulla”. */
let pendingSnapshot = false;
const focusField = () => {
  pendingSnapshot = true;
};
function beforeEdit() {
  if (pendingSnapshot) {
    store.snapshot();
    pendingSnapshot = false;
  }
}

type Owner = { properties?: { name: string; type: string; value: unknown }[] };

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="riga" title={hint}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function PropText({ owner, name, placeholder, multiline, list }: { owner: Owner; name: string; placeholder?: string; multiline?: boolean; list?: string }) {
  const value = getString(owner, name);
  const onChange = (next: string) => {
    beforeEdit();
    setProp(owner, name, next);
    store.touch();
  };
  return multiline ? (
    <textarea value={value} placeholder={placeholder} rows={3} onFocus={focusField} onChange={(event) => onChange(event.target.value)} />
  ) : (
    <input value={value} placeholder={placeholder} list={list} onFocus={focusField} onChange={(event) => onChange(event.target.value)} />
  );
}

function PropNumber({ owner, name, placeholder, min, max }: { owner: Owner; name: string; placeholder?: string; min?: number; max?: number }) {
  const raw = getProp(owner, name);
  return (
    <input
      type="number"
      value={raw === undefined ? "" : String(raw)}
      placeholder={placeholder}
      min={min}
      max={max}
      onFocus={focusField}
      onChange={(event) => {
        beforeEdit();
        const text = event.target.value;
        setProp(owner, name, text === "" ? undefined : Number(text), "int");
        store.touch();
      }}
    />
  );
}

function PropSelect({ owner, name, options, empty }: { owner: Owner; name: string; options: { value: string; label: string }[]; empty?: string }) {
  const value = getString(owner, name);
  const known = options.some((option) => option.value === value);
  return (
    <select
      value={value}
      onFocus={focusField}
      onChange={(event) => {
        beforeEdit();
        setProp(owner, name, event.target.value || undefined);
        store.touch();
      }}
    >
      {empty !== undefined && <option value="">{empty}</option>}
      {!known && value && <option value={value}>{value} (?)</option>}
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

function PropBool({ owner, name, fallback = false }: { owner: Owner; name: string; fallback?: boolean }) {
  const raw = getProp(owner, name);
  const value = raw === undefined ? fallback : raw === true || raw === "true";
  return (
    <input
      type="checkbox"
      checked={value}
      onChange={(event) => {
        store.snapshot();
        setProp(owner, name, event.target.checked, "bool");
        store.touch();
      }}
    />
  );
}

function ScriptField({ owner, name = "script", placeholder }: { owner: Owner; name?: string; placeholder?: string }) {
  const value = getString(owner, name);
  const errors = useMemo(() => (value ? checkScript(value) : []), [value]);
  const [help, setHelp] = useState(false);
  return (
    <div className="script">
      <div className="script-testa">
        <span>Script</span>
        <button type="button" className="piccolo" onClick={() => setHelp(!help)}>{help ? "Nascondi guida" : "Guida comandi"}</button>
      </div>
      <textarea
        className="codice"
        rows={Math.min(14, Math.max(4, value.split("\n").length + 1))}
        value={value}
        placeholder={placeholder ?? "dici Ciao {GIOCATORE}!"}
        spellCheck={false}
        onFocus={focusField}
        onChange={(event) => {
          beforeEdit();
          setProp(owner, name, event.target.value);
          store.touch();
        }}
      />
      {errors.map((error) => <div key={error} className="errore">{error}</div>)}
      {help && (
        <div className="guida">
          {Object.entries(SCRIPT_COMMANDS).filter(([, text]) => !text.startsWith("come ")).map(([command, text]) => (
            <div key={command}><code>{command}</code> {text.replace(/^\S+\s*/, "")}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// ———————————————————————————————————————————— Elenco mappe

export function MapList() {
  const editor = useStore();
  const [filter, setFilter] = useState("");
  const docs = [...editor.docs.values()];
  const inGame = editor.data.mappe.map((path) => editor.docs.get(path)).filter(Boolean) as MapDoc[];
  const query = filter.trim().toLocaleLowerCase("it");
  const match = (doc: MapDoc) => `${doc.id} ${getString(doc.map, "nome")}`.toLocaleLowerCase("it").includes(query);
  const visible = inGame.filter(match);
  const others = docs.filter((doc) => !editor.data.mappe.includes(doc.path) && match(doc));
  const item = (doc: MapDoc, extra?: ReactNode) => (
    <li key={doc.path}>
      <button className="mappa-link" aria-current={doc === editor.current ? "true" : undefined} onClick={() => editor.open(doc.path)} title={doc.path}>
        <span className="mappa-link-icona" aria-hidden="true">▦</span>
        <span className="mappa-link-testo">
          <strong className="nome">{getString(doc.map, "nome") || doc.id}</strong>
          <span className="id">{doc.map.width} × {doc.map.height} celle</span>
        </span>
        {doc.dirty && <span className="modificata" title="Modifiche non salvate">●</span>}
        {editor.data.inizio?.mappa === doc.id && <span className="inizio" title="Il gioco inizia qui">★</span>}
      </button>
      {extra}
    </li>
  );
  return (
    <div className="elenco-mappe">
      <div className="mappe-comandi">
        <h2 className="pannello-titolo">Mappe <span>{docs.length}</span></h2>
        <input className="filtro" type="search" aria-label="Cerca mappe" placeholder="Cerca una mappa…" value={filter} onChange={(event) => setFilter(event.target.value)} />
        <button className="pieno" onClick={() => { editor.newMapOpen = true; editor.changed(); }}>+ Nuova mappa</button>
      </div>
      <div className="mappe-risultati">
        <ul>{visible.map((doc) => item(doc))}</ul>
        {others.length > 0 && (
          <>
            <div className="titolo-sezione piccolo">Fuori dal gioco</div>
            <ul>
              {others.map((doc) => item(doc, (
              <button
                className="piccolo"
                title="Aggiungi al gioco"
                onClick={() => editor.addToGame(doc.path)}
              >+ Aggiungi al gioco</button>
              )))}
            </ul>
          </>
        )}
        {!visible.length && !others.length && <p className="nota">{query ? "Nessuna mappa corrisponde." : "Non ci sono ancora mappe."}</p>}
      </div>
    </div>
  );
}

// ———————————————————————————————————————————— Palette delle tile

export function Palette() {
  const editor = useStore();
  const doc = editor.current;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const [scale, setScale] = useState(2);
  const tilesets = doc ? editor.tilesetsOf(doc).filter((tileset) => tileset.image) : [];
  const tileset = tilesets.find((item) => item.key === editor.paletteTileset) ?? tilesets[0];
  const [hover, setHover] = useState<number | undefined>();

  useEffect(() => {
    const element = canvas.current;
    if (!element || !tileset?.image) return;
    const columns = tileset.columns;
    const rows = Math.ceil((tileset.data.tilecount || 1) / columns);
    element.width = columns * TILE;
    element.height = rows * TILE;
    const context = element.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#2a2d35";
    context.fillRect(0, 0, element.width, element.height);
    for (let id = 0; id < tileset.data.tilecount; id++) {
      const { x, y, w, h } = tileRect(tileset.data, id);
      context.drawImage(tileset.image, x, y, w, h, (id % columns) * TILE, Math.floor(id / columns) * TILE, TILE, TILE);
    }
    // timbro attuale
    const stamp = editor.stamp;
    const ids = stamp.cells.filter((cell): cell is NonNullable<StampCell> => !!cell && cell.tileset === tileset.key).map((cell) => cell.id);
    if (ids.length) {
      const xs = ids.map((id) => id % columns);
      const ys = ids.map((id) => Math.floor(id / columns));
      const x = Math.min(...xs), y = Math.min(...ys);
      context.strokeStyle = "#ff3b3b";
      context.lineWidth = 1;
      context.strokeRect(x * TILE + 0.5, y * TILE + 0.5, (Math.max(...xs) - x + 1) * TILE - 1, (Math.max(...ys) - y + 1) * TILE - 1);
    }
  }, [tileset, editor.version]);

  if (!doc) return null;
  if (!tileset) return <button onClick={() => editor.setTab("tileset")}>Sfoglia i tileset del progetto</button>;

  const cellAt = (event: React.MouseEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    const s = rect.width / canvas.current!.width;
    const x = Math.max(0, Math.min(tileset.columns - 1, Math.floor((event.clientX - rect.left) / s / TILE)));
    const y = Math.max(0, Math.floor((event.clientY - rect.top) / s / TILE));
    return { x, y };
  };
  const select = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
    const w = Math.abs(a.x - b.x) + 1, h = Math.abs(a.y - b.y) + 1;
    const cells: StampCell[] = [];
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const id = y * tileset.columns + x;
        cells.push(id < (tileset.data.tilecount || Infinity) ? { tileset: tileset.key, id } : null);
      }
    }
    editor.stamp = { w, h, cells };
    if (editor.tool !== "secchiello") editor.tool = "pennello";
    editor.changed();
  };
  const hoverTile = hover !== undefined ? tileset.tiles.get(hover) : undefined;
  return (
    <div className="palette">
      <div className="palette-testa">
        <select aria-label="Tileset della palette" value={tileset.key} onChange={(event) => { editor.paletteTileset = event.target.value; editor.changed(); }}>
          {tilesets.map((item) => <option key={item.key} value={item.key}>{tilesetLabel(item.key, item.data.name)}</option>)}
        </select>
        <button className="piccolo" aria-label={`Cambia zoom della palette, attuale ${scale}×`} onClick={() => setScale(scale === 1 ? 2 : scale === 2 ? 3 : 1)}>{scale}×</button>
      </div>
      <div className="nota palette-info">
        {hover !== undefined ? `#${hover} ${getString(hoverTile, "Elemento")} ${tileBehavior(hoverTile) ? `[${tileBehavior(hoverTile)}]` : ""}` : editor.stamp.cells.some(Boolean) ? `Timbro ${editor.stamp.w}×${editor.stamp.h}` : "Scegli una tile per dipingere."}
      </div>
      <button onClick={() => editor.setTab("tileset")}>Sfoglia i tileset del progetto</button>
      <div className="palette-scorri">
        <canvas
          ref={canvas}
          style={{ width: tileset.columns * TILE * scale }}
          onMouseDown={(event) => {
            const cell = cellAt(event);
            drag.current = cell;
            select(cell, cell);
          }}
          onMouseMove={(event) => {
            const cell = cellAt(event);
            setHover(cell.y * tileset.columns + cell.x);
            if (drag.current && event.buttons & 1) select(drag.current, cell);
          }}
          onMouseUp={() => { drag.current = undefined; }}
          onMouseLeave={() => { drag.current = undefined; setHover(undefined); }}
        />
      </div>
      <div className="nota">Trascina per selezionare più tile. Usa il tasto destro sulla mappa per copiarle.</div>
    </div>
  );
}

// ———————————————————————————————————————————— Strumenti e livelli

export function ToolPanel() {
  const editor = useStore();
  const doc = editor.current;
  if (!doc) return null;
  const tools: { id: typeof editor.tool; label: string; key: string }[] = [
    { id: "pennello", label: "✎ Pennello", key: "B" },
    { id: "secchiello", label: "◧ Riempi", key: "F" },
    { id: "gomma", label: "⌫ Gomma", key: "E" },
    { id: "contagocce", label: "⊙ Contagocce", key: "I" },
  ];
  const layers = editor.tileLayers(doc).filter((layer) => layerRole(layer) !== "collisioni");
  return (
    <div className="sezione">
      <div className="titolo-sezione">Strumenti</div>
      <div className="strumenti">
        {tools.filter((tool) => editor.tab === "mappa" || tool.id !== "contagocce").map((tool) => (
          <button key={tool.id} aria-pressed={editor.tool === tool.id} className={editor.tool === tool.id ? "attivo" : ""} title={`Tasto ${tool.key}`} onClick={() => { editor.tool = tool.id; editor.changed(); }}>
            {tool.label}
          </button>
        ))}
      </div>
      {editor.tab === "mappa" && (
        <>
          <div className="titolo-sezione">Livelli</div>
          <ul className="livelli">
            {[...layers].reverse().map((layer) => (
              <li key={layer.id} className={layer.id === editor.activeLayer ? "attivo" : ""}>
                <button
                  className="occhio"
                  aria-label={`Visibilità del livello ${layer.name}`}
                  aria-pressed={!editor.hidden.has(layer.id)}
                  title="Visibilità del livello"
                  onClick={() => {
                    if (editor.hidden.has(layer.id)) editor.hidden.delete(layer.id);
                    else editor.hidden.add(layer.id);
                    editor.changed();
                  }}
                >{editor.hidden.has(layer.id) ? "◌" : "●"}</button>
                <button className="livello" aria-pressed={layer.id === editor.activeLayer} onClick={() => { editor.activeLayer = layer.id; editor.changed(); }}>
                  <span>{layer.name}</span>
                  <small>{layerRole(layer) === "sopra" ? "sopra il giocatore" : "sotto"}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className="titolo-sezione">Palette</div>
          <Palette />
        </>
      )}
      {editor.tab === "collisioni" && (
        <div className="nota">
          <p><b>Sinistro</b>: blocca la cella. <b>Destro</b> o gomma: la libera. Il secchiello riempie un'area.</p>
          <p className="legenda"><i style={{ background: "rgba(230,40,40,.7)" }} /> bloccata (livello Collisioni)</p>
          <p className="legenda"><i style={{ background: "rgba(230,120,40,.7)" }} /> bloccata dalla tile (proprietà “collisione”)</p>
          <p className="legenda"><i style={{ background: "rgba(60,200,80,.7)" }} /> erba alta · <i style={{ background: "rgba(60,120,240,.7)" }} /> acqua · ↓←→ sporgenze</p>
          <p>I comportamenti si assegnano alle tile nella scheda <b>Tileset</b>.</p>
        </div>
      )}
    </div>
  );
}

// ———————————————————————————————————————————— Eventi

function spriteOptions(doc: MapDoc) {
  return store.spriteTiles(doc);
}

function EventAppearance({ doc, object }: { doc: MapDoc; object: TiledObject }) {
  const sprites = spriteOptions(doc);
  const registry = Object.keys(store.data.sprite ?? {});
  const current = object.gid ? `gid:${object.gid}` : getString(object, "sprite") ? `sprite:${getString(object, "sprite")}` : "";
  return (
    <Row label="Aspetto" hint="Immagine sulla mappa: una tile del tileset sprite (come in Tiled) o uno sprite animato di gioco.json">
      <select
        value={current}
        onChange={(event) => {
          store.snapshot();
          const value = event.target.value;
          const cell = objectCell(object);
          delete object.gid;
          setProp(object, "sprite", undefined);
          object.width = TILE;
          object.height = TILE;
          if (value.startsWith("gid:")) {
            const sprite = sprites.find((item) => `gid:${item.gid}` === value);
            if (sprite) Object.assign(object, { gid: sprite.gid, width: sprite.width, height: sprite.height });
          } else if (value.startsWith("sprite:")) {
            setProp(object, "sprite", value.slice(7));
          }
          placeObject(object, cell.x, cell.y);
          store.touch();
        }}
      >
        <option value="">— nessuno (invisibile) —</option>
        <optgroup label="Tile sprite della mappa">
          {sprites.map((sprite) => <option key={sprite.gid} value={`gid:${sprite.gid}`}>{sprite.label}</option>)}
        </optgroup>
        <optgroup label="Sprite animati (gioco.json)">
          {registry.map((id) => <option key={id} value={`sprite:${id}`}>{id}</option>)}
        </optgroup>
      </select>
    </Row>
  );
}

function OtherProperties({ object, known }: { object: TiledObject; known: string[] }) {
  const [name, setName] = useState("");
  const extra = (object.properties ?? []).filter((property) => !known.includes(property.name));
  return (
    <details className="altre" open={extra.length > 0}>
      <summary>Altre proprietà ({extra.length})</summary>
      {extra.map((property) => (
        <div className="riga-prop" key={property.name}>
          <span>{property.name}</span>
          <input
            value={String(property.value ?? "")}
            onFocus={focusField}
            onChange={(event) => {
              beforeEdit();
              const raw = event.target.value;
              const value = property.type === "int" || property.type === "float" ? Number(raw) : property.type === "bool" ? raw === "true" : raw;
              setProp(object, property.name, value, property.type);
              store.touch();
            }}
          />
          <button className="piccolo" title="Elimina" onClick={() => { store.snapshot(); setProp(object, property.name, undefined); store.touch(); }}>✕</button>
        </div>
      ))}
      <div className="riga-prop">
        <input placeholder="nuova proprietà" value={name} onChange={(event) => setName(event.target.value.trim())} />
        <button
          className="piccolo"
          disabled={!name}
          onClick={() => {
            store.snapshot();
            setProp(object, name, "valore");
            setName("");
            store.touch();
          }}
        >Aggiungi</button>
      </div>
    </details>
  );
}

const KNOWN_PROPS: Record<string, string[]> = {
  npc: ["direzione", "movimento", "raggio", "script", "condizione", "sprite"],
  allenatore: ["nome", "direzione", "vista", "squadra", "sfida", "sconfitta", "dopo", "ricompensa", "script", "condizione", "sprite", "movimento"],
  creatura: ["specie", "livello", "testo", "script", "condizione", "sprite"],
  oggetto: ["oggetto", "quantita", "script", "condizione", "sprite"],
  nascosto: ["oggetto", "quantita", "script", "condizione"],
  cartello: ["testo", "script", "condizione"],
  trigger: ["script", "solo_una_volta", "condizione", "testo"],
  warp: ["mappa", "arrivo", "uscita", "condizione", "attivazione"],
  spawn: ["direzione"],
};

/** Raggruppamento degli eventi come le schede di Porymap (Objects, Warps, Triggers, BGs). */
const EVENT_GROUPS: { label: string; types: string[]; other?: boolean }[] = [
  { label: "Personaggi e oggetti", types: ["npc", "allenatore", "creatura", "oggetto"], other: true },
  { label: "Warp e arrivi", types: ["warp", "spawn"] },
  { label: "Trigger", types: ["trigger"] },
  { label: "Cartelli e nascosti", types: ["cartello", "nascosto"] },
];
const GROUPED_TYPES = new Set(EVENT_GROUPS.flatMap((group) => group.types));

export function EventPanel() {
  const editor = useStore();
  const doc = editor.current;
  const [newType, setNewType] = useState("npc");
  if (!doc) return null;
  const objects = editor.objects(doc);
  const object = editor.selected();
  const directions = DIRECTIONS.map((direction) => ({ value: direction, label: direction }));
  const species = Object.entries(editor.data.specie).map(([id, item]) => ({ value: id, label: `${item.nome} (${id})` }));
  const items = Object.entries(editor.data.oggetti).map(([id, item]) => ({ value: id, label: `${item.nome} (${id})` }));
  const maps = [...editor.docs.values()].map((item) => ({ value: item.id, label: `${getString(item.map, "nome") || item.id} (${item.id})` }));
  const place = editor.cursorCell ?? { x: Math.floor(doc.map.width / 2), y: Math.floor(doc.map.height / 2) };

  return (
    <div className="sezione eventi">
      <div className="aggiungi">
        <select value={newType} onChange={(event) => setNewType(event.target.value)}>
          {Object.entries(EVENT_STYLE).map(([type, style]) => <option key={type} value={type}>{style.label}</option>)}
        </select>
        <button onClick={() => editor.addEvent(newType, place.x, place.y)} title="Clicca una cella vuota sulla mappa per scegliere dove">
          + Aggiungi in ({place.x}, {place.y})
        </button>
      </div>
      <div className="gruppi-eventi">
        {EVENT_GROUPS.map((group) => {
          const members = objects.filter((item) => group.types.includes(item.type) || (group.other && !GROUPED_TYPES.has(item.type)));
          return (
            <details key={group.label} open={members.length > 0}>
              <summary>{group.label} <small>{members.length}</small></summary>
              <ul className="lista-eventi">
                {members.map((item) => {
                  const style = eventStyle(item.type);
                  const cell = objectCell(item);
                  return (
                    <li key={item.id} className={item.id === editor.selectedEvent ? "attivo" : ""} onClick={() => { editor.selectedEvent = item.id; editor.changed(); }} title={style.label}>
                      <i style={{ background: style.color }}>{style.letter}</i>
                      <span>{item.name || `#${item.id}`}</span>
                      <small>{cell.x},{cell.y}</small>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
      {object ? (
        <div className="modulo" key={object.id}>
          <div className="titolo-sezione">
            {eventStyle(object.type).label} #{object.id}
            <span className="azioni">
              <button className="piccolo" onClick={() => editor.duplicateEvent()}>Duplica</button>
              <button className="piccolo pericolo" onClick={() => editor.deleteEvent()}>Elimina</button>
            </span>
          </div>
          <Row label="Nome">
            <input value={object.name} onFocus={focusField} onChange={(event) => { beforeEdit(); object.name = event.target.value; editor.touch(); }} />
          </Row>
          <Row label="Tipo">
            <select value={object.type} onChange={(event) => { editor.snapshot(); object.type = event.target.value; editor.touch(); }}>
              {Object.entries(EVENT_STYLE).map(([type, style]) => <option key={type} value={type}>{style.label}</option>)}
            </select>
          </Row>
          <Row label="Posizione">
            <span className="coppia">
              {(["x", "y"] as const).map((axis) => (
                <input
                  key={axis}
                  type="number"
                  value={objectCell(object)[axis]}
                  onFocus={focusField}
                  onChange={(event) => {
                    beforeEdit();
                    const cell = objectCell(object);
                    const value = Number(event.target.value);
                    placeObject(object, axis === "x" ? value : cell.x, axis === "y" ? value : cell.y);
                    editor.touch();
                  }}
                />
              ))}
            </span>
          </Row>
          {["npc", "allenatore", "oggetto", "creatura"].includes(object.type) && <EventAppearance doc={doc} object={object} />}

          {(object.type === "npc" || object.type === "allenatore" || object.type === "spawn") && (
            <Row label="Direzione"><PropSelect owner={object} name="direzione" options={directions} /></Row>
          )}
          {object.type === "npc" && (
            <>
              <Row label="Movimento" hint="fermo: non si muove · gira: si guarda intorno · vaga: cammina nel raggio · fisso: non si gira nemmeno quando gli parli">
                <PropSelect owner={object} name="movimento" options={MOVEMENTS.map((value) => ({ value, label: value }))} empty="fermo" />
              </Row>
              {getString(object, "movimento") === "vaga" && <Row label="Raggio"><PropNumber owner={object} name="raggio" placeholder="2" min={1} /></Row>}
              <ScriptField owner={object} />
            </>
          )}
          {object.type === "allenatore" && (
            <>
              <Row label="Nome in lotta"><PropText owner={object} name="nome" placeholder="Esploratore Leo" /></Row>
              <Row label="Vista" hint="Quante caselle vede davanti a sé"><PropNumber owner={object} name="vista" placeholder="4" min={0} max={8} /></Row>
              <Row label="Squadra" hint="specie:livello separati da virgole">
                <PropText owner={object} name="squadra" placeholder="muscorno:5, sassorno:6" list="elenco-specie" />
              </Row>
              <Row label="Sfida"><PropText owner={object} name="sfida" multiline placeholder="Frase prima della lotta (| = nuova pagina)" /></Row>
              <Row label="Sconfitta"><PropText owner={object} name="sconfitta" placeholder="Frase quando perde" /></Row>
              <Row label="Dopo"><PropText owner={object} name="dopo" multiline placeholder="Frase se gli riparli dopo" /></Row>
              <Row label="Ricompensa $"><PropNumber owner={object} name="ricompensa" placeholder="100" min={0} /></Row>
              <TrainerCheck value={getString(object, "squadra")} />
            </>
          )}
          {object.type === "creatura" && (
            <>
              <Row label="Specie"><PropSelect owner={object} name="specie" options={species} /></Row>
              <Row label="Livello"><PropNumber owner={object} name="livello" placeholder="5" min={1} max={100} /></Row>
              <Row label="Testo"><PropText owner={object} name="testo" placeholder="Il verso prima della lotta" /></Row>
            </>
          )}
          {(object.type === "oggetto" || object.type === "nascosto") && (
            <>
              <Row label="Oggetto"><PropSelect owner={object} name="oggetto" options={items} /></Row>
              <Row label="Quantità"><PropNumber owner={object} name="quantita" placeholder="1" min={1} /></Row>
            </>
          )}
          {object.type === "cartello" && (
            <>
              <Row label="Testo" hint="| separa le pagine"><PropText owner={object} name="testo" multiline placeholder="BORGO LIMELUME|Dove la luce nasce." /></Row>
              <details><summary>Script (al posto del testo)</summary><ScriptField owner={object} /></details>
            </>
          )}
          {object.type === "trigger" && (
            <>
              <Row label="Una volta sola"><PropBool owner={object} name="solo_una_volta" /></Row>
              <ScriptField owner={object} placeholder={"dici Aspetta!\nmuovi_giocatore giu 1"} />
            </>
          )}
          {object.type === "warp" && (
            <>
              <Row label="Destinazione"><PropSelect owner={object} name="mappa" options={maps} empty="—" /></Row>
              <Row label="Arrivo" hint="Nome di un evento spawn o warp nella mappa di destinazione">
                <PropSelect
                  owner={object}
                  name="arrivo"
                  empty="(primo punto di arrivo)"
                  options={(editor.docById(getString(object, "mappa"))?.map.layers ?? [])
                    .flatMap((layer) => layer.objects ?? [])
                    .filter((item) => item.type === "spawn" || item.type === "warp")
                    .map((item) => ({ value: item.name, label: `${item.name} (${item.type})` }))}
                />
              </Row>
              <Row label="Attivazione">
                <PropSelect owner={object} name="attivazione" options={[
                  { value: "", label: "Camminando sulla cella" }, { value: "interagisci", label: "Premendo E" },
                ]} />
              </Row>
              <Row label="Uscita" hint="Se si arriva su questa porta, il passo che si fa per uscire"><PropSelect owner={object} name="uscita" options={directions} empty="giu" /></Row>
              <WarpJump object={object} />
            </>
          )}
          {object.type !== "spawn" && (
            <Row label="Condizione" hint="Visibile solo se: flag oppure !flag (es. !starter)">
              <PropText owner={object} name="condizione" placeholder="es. starter oppure !starter" />
            </Row>
          )}
          {(object.type === "allenatore" || object.type === "creatura" || object.type === "oggetto" || object.type === "nascosto") && (
            <details><summary>Script personalizzato</summary><ScriptField owner={object} /></details>
          )}
          <OtherProperties object={object} known={KNOWN_PROPS[object.type] ?? []} />
        </div>
      ) : (
        <p className="nota">Clicca un evento sulla mappa per modificarlo, trascinalo per spostarlo. Clicca una cella vuota e poi “Aggiungi” per crearne uno. <b>Canc</b> elimina.</p>
      )}
      <datalist id="elenco-specie">{species.map((item) => <option key={item.value} value={`${item.value}:5`} />)}</datalist>
    </div>
  );
}

function TrainerCheck({ value }: { value: string }) {
  const problems = value.split(",").map((part) => part.trim()).filter(Boolean).filter((part) => {
    const [species, level] = part.split(":");
    return !store.data.specie[species!.trim()] || !(Number(level) >= 1);
  });
  return problems.length ? <div className="errore">Squadra non valida: {problems.join(", ")}</div> : null;
}

function WarpJump({ object }: { object: TiledObject }) {
  const target = store.docById(getString(object, "mappa"));
  if (!target) return getString(object, "mappa") ? <div className="errore">La mappa “{getString(object, "mappa")}” non esiste.</div> : null;
  return <button className="piccolo" onClick={() => { store.open(target.path); store.setTab("eventi"); }}>Vai alla destinazione →</button>;
}

// ———————————————————————————————————————————— Intestazione

export function HeaderPanel() {
  const editor = useStore();
  const doc = editor.current;
  const [size, setSize] = useState({ w: 0, h: 0, anchor: "0,0" });
  useEffect(() => {
    if (doc) setSize({ w: doc.map.width, h: doc.map.height, anchor: "0,0" });
  }, [doc, doc?.map.width, doc?.map.height]);
  if (!doc) return null;
  const map = doc.map;
  const border = readBorder(map);
  const spawns = editor.objects(doc).filter((object) => object.type === "spawn");
  const start = editor.data.inizio;
  return (
    <div className="sezione modulo">
      <div className="titolo-sezione">Intestazione</div>
      <Row label="Nome"><PropText owner={map} name="nome" placeholder={doc.id} /></Row>
      <Row label="Musica">
        <PropSelect owner={map} name="musica" options={MUSIC.filter(Boolean).map((value) => ({ value, label: value }))} empty="(nessuna)" />
      </Row>
      <Row label="Sfondo lotta">
        <PropSelect owner={map} name="sfondo_lotta" options={[...new Set([...BATTLE_BACKGROUNDS, ...Object.keys(editor.data.sfondi ?? {})])].map((value) => ({ value, label: value }))} empty="prato" />
      </Row>
      <Row label="Mostra nome" hint="Il cartello col nome compare entrando nella mappa"><PropBool owner={map} name="mostra_nome" fallback /></Row>
      <Row label="Acqua navigabile" hint="Con l'oggetto di navigazione del mondo, il giocatore può entrare nelle celle d'acqua libere.">
        <PropBool owner={map} name="navigabile" />
      </Row>
      <Row label="Meteo in lotta">
        <PropSelect owner={map} name="meteo" options={[
          { value: "", label: "Nessuno" }, { value: "pioggia", label: "Pioggia" }, { value: "sole", label: "Sole" },
          { value: "sabbia", label: "Tempesta di sabbia" }, { value: "grandine", label: "Grandine" },
        ]} />
      </Row>
      <Row label="Colore fondo">
        <input
          type="color"
          value={map.backgroundcolor?.slice(0, 7) ?? "#000000"}
          onFocus={focusField}
          onChange={(event) => { beforeEdit(); map.backgroundcolor = event.target.value; editor.touch(); }}
        />
      </Row>

      <div className="titolo-sezione">Bordo</div>
      <p className="nota">Blocco di tile ripetuto fuori dalla mappa (come gli alberi ai margini). Seleziona un'area col <b>tasto destro</b> sulla mappa.</p>
      <div className="riga">
        <span>Attuale</span>
        <span>{border ? `${border.w}×${border.h} da (${border.x}, ${border.y})` : "nessuno"}</span>
      </div>
      <div className="bottoni">
        <button
          disabled={!editor.lastRect}
          onClick={() => {
            const rect = editor.lastRect!;
            editor.snapshot();
            setProp(map, "bordo", `${rect.x},${rect.y},${rect.w},${rect.h}`);
            editor.touch();
          }}
        >Usa la selezione{editor.lastRect ? ` (${editor.lastRect.w}×${editor.lastRect.h})` : ""}</button>
        <button onClick={() => { editor.snapshot(); setProp(map, "bordo", undefined); editor.touch(); }}>Togli</button>
      </div>

      <div className="titolo-sezione">Dimensioni</div>
      <div className="riga">
        <span>Larghezza × altezza</span>
        <span className="coppia">
          <input type="number" min={1} max={256} value={size.w} onChange={(event) => setSize({ ...size, w: Number(event.target.value) })} />
          <input type="number" min={1} max={256} value={size.h} onChange={(event) => setSize({ ...size, h: Number(event.target.value) })} />
        </span>
      </div>
      <Row label="Ancora" hint="Dove resta il contenuto attuale">
        <select value={size.anchor} onChange={(event) => setSize({ ...size, anchor: event.target.value })}>
          <option value="0,0">in alto a sinistra (aggiunge a destra/in basso)</option>
          <option value="1,0">in alto a destra (aggiunge a sinistra)</option>
          <option value="0,1">in basso a sinistra (aggiunge in alto)</option>
          <option value="1,1">in basso a destra</option>
          <option value="0.5,0.5">al centro</option>
        </select>
      </Row>
      <button
        disabled={size.w === map.width && size.h === map.height}
        onClick={() => {
          const [ax, ay] = size.anchor.split(",").map(Number);
          editor.resize(doc, size.w, size.h, ax!, ay!);
        }}
      >Ridimensiona</button>

      <div className="titolo-sezione">Inizio del gioco</div>
      {spawns.length ? (
        <div className="bottoni">
          <select
            value={start?.mappa === doc.id ? start.spawn : ""}
            onChange={(event) => {
              if (!event.target.value) return;
              editor.data.inizio = { mappa: doc.id, spawn: event.target.value, direzione: String(getProp(spawns.find((s) => s.name === event.target.value), "direzione") ?? "giu") };
              editor.gameDirty = true;
              editor.changed();
            }}
          >
            <option value="">{start?.mappa === doc.id ? "" : `(ora: ${start?.mappa ?? "—"})`}</option>
            {spawns.map((spawn) => <option key={spawn.id} value={spawn.name}>parti da “{spawn.name}”</option>)}
          </select>
        </div>
      ) : (
        <p className="nota">Aggiungi un evento “Punto di arrivo” per poter far iniziare il gioco qui.</p>
      )}
    </div>
  );
}

// ———————————————————————————————————————————— Collegamenti

export function ConnectionsPanel() {
  const editor = useStore();
  const doc = editor.current;
  if (!doc) return null;
  const list = readConnections(doc.map);
  const others = [...editor.docs.values()].filter((item) => item !== doc);
  const update = (next: Connection[]) => editor.setConnections(doc, next);
  return (
    <div className="sezione modulo">
      <div className="titolo-sezione">Collegamenti</div>
      <p className="nota">Le mappe collegate si attraversano senza caricamento, come i percorsi. Il collegamento inverso viene aggiornato da solo. Doppio clic su una mappa collegata per aprirla.</p>
      {list.map((connection, index) => (
        <div className="collegamento" key={index}>
          <select value={connection.direzione} onChange={(event) => update(list.map((item, i) => i === index ? { ...item, direzione: event.target.value as Direction } : item))}>
            {DIRECTIONS.map((direction) => <option key={direction} value={direction}>{direction}</option>)}
          </select>
          <select value={connection.mappa} onChange={(event) => update(list.map((item, i) => i === index ? { ...item, mappa: event.target.value } : item))}>
            {!editor.docById(connection.mappa) && <option value={connection.mappa}>{connection.mappa} (?)</option>}
            {others.map((item) => <option key={item.id} value={item.id}>{item.id}</option>)}
          </select>
          <label title="Spostamento lungo il bordo, in tile">
            offset
            <input type="number" value={connection.offset} onChange={(event) => update(list.map((item, i) => i === index ? { ...item, offset: Number(event.target.value) } : item))} />
          </label>
          <button className="piccolo" title="Sposta di una tile" onClick={() => update(list.map((item, i) => i === index ? { ...item, offset: item.offset - 1 } : item))}>−</button>
          <button className="piccolo" title="Sposta di una tile" onClick={() => update(list.map((item, i) => i === index ? { ...item, offset: item.offset + 1 } : item))}>+</button>
          <button className="piccolo pericolo" onClick={() => update(list.filter((_, i) => i !== index))}>✕</button>
        </div>
      ))}
      <button
        disabled={!others.length}
        onClick={() => {
          const used = new Set(list.map((item) => item.direzione));
          const direzione = DIRECTIONS.find((direction) => !used.has(direction)) ?? "destra";
          update([...list, { direzione, mappa: others[0]!.id, offset: 0 }]);
        }}
      >+ Aggiungi collegamento</button>
    </div>
  );
}

// ———————————————————————————————————————————— Incontri

export function EncountersPanel() {
  const editor = useStore();
  const doc = editor.current;
  const [terrain, setTerrain] = useState<EncounterTerrain>("erba");
  if (!doc) return null;
  const table = readEncounters(doc.map);
  const labels = { erba: "Erba alta", grotta: "Grotta", acqua: "In acqua", pesca: "Pesca" } as const;
  const save = (next: EncounterTable) => {
    editor.snapshot();
    setProp(doc.map, "incontri", ENCOUNTER_TERRAINS.some((kind) => next[kind].length) ? JSON.stringify(next) : undefined);
    editor.touch();
  };
  const slots = table[terrain];
  const total = slots.reduce((sum, slot) => sum + slot.peso, 0) || 1;
  const species = Object.entries(editor.data.specie);
  const matchingTerrain = editor.tileLayers(doc).some((layer) => layer.data!.some((gid) => {
    const cell = editor.cellOf(doc, gid);
    const behavior = cell ? tileBehavior(editor.tileData(cell)) : undefined;
    if (terrain === "acqua" || terrain === "pesca") return isWater(behavior);
    return behavior === (terrain === "erba" ? "erba-alta" : "grotta");
  }));
  return (
    <div className="sezione modulo">
      <div className="titolo-sezione">Creature selvatiche</div>
      <Row label="Ambiente">
        <select value={terrain} onChange={(event) => setTerrain(event.target.value as EncounterTerrain)}>
          {ENCOUNTER_TERRAINS.map((kind) => <option key={kind} value={kind}>{labels[kind]}</option>)}
        </select>
      </Row>
      {!matchingTerrain && <p className="nota">Aggiungi alla mappa le tile adatte a questi incontri.</p>}
      <Row label="Frequenza per passo" hint="Il tasso vale per erba, grotta e acqua. La pesca si avvia interagendo con l'acqua.">
        <span className="coppia">
          <input type="range" min={0} max={60} value={table.tasso} onChange={(event) => save({ ...table, tasso: Number(event.target.value) })} />
          <b>{table.tasso}</b>
        </span>
      </Row>
      <table className="tabella">
        <thead><tr><th>Specie</th><th>Liv. min</th><th>max</th><th>Peso</th><th>%</th><th /></tr></thead>
        <tbody>
          {slots.map((slot, index) => {
            const change = (patch: Partial<EncounterSlot>) => save({ ...table, [terrain]: slots.map((item, i) => i === index ? { ...item, ...patch } : item) });
            return (
              <tr key={index}>
                <td>
                  <select value={slot.specie} onChange={(event) => change({ specie: event.target.value })}>
                    {!editor.data.specie[slot.specie] && <option value={slot.specie}>{slot.specie} (?)</option>}
                    {species.map(([id, item]) => <option key={id} value={id}>{item.nome}</option>)}
                  </select>
                </td>
                <td><input type="number" min={1} max={100} value={slot.min} onChange={(event) => change({ min: Number(event.target.value) })} /></td>
                <td><input type="number" min={1} max={100} value={slot.max} onChange={(event) => change({ max: Number(event.target.value) })} /></td>
                <td><input type="number" min={1} value={slot.peso} onChange={(event) => change({ peso: Number(event.target.value) })} /></td>
                <td>{Math.round((slot.peso / total) * 100)}%</td>
                <td><button className="piccolo pericolo" onClick={() => save({ ...table, [terrain]: slots.filter((_, i) => i !== index) })}>✕</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button disabled={!species.length} onClick={() => save({ ...table, [terrain]: [...slots, { specie: species[0]![0], min: 2, max: 4, peso: 10 }] })}>+ Aggiungi specie</button>
    </div>
  );
}

// ———————————————————————————————————————————— Tileset

export function TilesetView() {
  const editor = useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = [...editor.tilesets.values()].filter((doc) => doc.built.image);
  const [path, setPath] = useState(editor.paletteTileset || list[0]?.path || "");
  const doc = editor.tilesets.get(path) ?? list[0];
  const scale = 3;
  useEffect(() => {
    const element = canvas.current;
    if (!element || !doc?.built.image) return;
    element.width = doc.built.image.width;
    element.height = doc.built.image.height;
    const context = element.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#2a2d35";
    context.fillRect(0, 0, element.width, element.height);
    context.drawImage(doc.built.image, 0, 0);
    context.font = "bold 9px monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (let id = 0; id < (doc.data.tilecount || 0); id++) {
      const tile = doc.built.tiles.get(id);
      const { x, y, w, h } = tileRect(doc.data, id);
      const behavior = tileBehavior(tile);
      if (getProp(tile, "collisione") === true) {
        context.fillStyle = "rgba(230, 40, 40, 0.45)";
        context.fillRect(x, y, w, h);
      }
      if (behavior) {
        context.fillStyle = behavior === "erba-alta" ? "rgba(60,200,80,.8)" : behavior === "acqua" ? "rgba(60,120,240,.85)" : "rgba(240,80,200,.85)";
        const size = Math.min(5, w - 1, h - 1);
        context.fillRect(x + w - size - 1, y + 1, size, size);
      }
      if (tile?.animation?.length) {
        context.fillStyle = "#ffe14d";
        context.fillText("~", x + 4, y + 4);
      }
    }
    const selected = editor.selectedTile;
    if (selected && selected.tileset === doc.path) {
      const { x, y, w, h } = tileRect(doc.data, selected.id);
      context.strokeStyle = "#ff3b3b";
      context.lineWidth = 1;
      context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }, [doc, editor.version]);

  if (!doc?.built.image) return <div className="vuoto">Nessun tileset con immagine nel progetto.</div>;
  return (
    <div className="vista-tileset">
      <div className="palette-testa">
        <select aria-label="Tileset del progetto" value={doc.path} onChange={(event) => setPath(event.target.value)}>
          {list.map((item) => <option key={item.path} value={item.path}>{tilesetLabel(item.path, item.data.name)}{item.dirty ? " ●" : ""}</option>)}
        </select>
        <span className="nota">Clicca una tile per modificarne le proprietà. Quadratino verde = erba alta, blu = acqua, rosa = altro comportamento, rosso = blocca, ~ = animata.</span>
      </div>
      <canvas
        ref={canvas}
        style={{ width: doc.built.image.width * scale }}
        onMouseDown={(event) => {
          const element = event.currentTarget;
          const rect = element.getBoundingClientRect();
          const px = (event.clientX - rect.left) * element.width / rect.width;
          const py = (event.clientY - rect.top) * element.height / rect.height;
          const { margin = 0, spacing = 0, tilewidth, tileheight } = doc.data;
          const x = Math.floor((px - margin) / (tilewidth + spacing));
          const y = Math.floor((py - margin) / (tileheight + spacing));
          if (x < 0 || x >= doc.built.columns || y < 0) return;
          const id = y * doc.built.columns + x;
          const tile = tileRect(doc.data, id);
          if (id < doc.data.tilecount && px < tile.x + tile.w && py < tile.y + tile.h) {
            editor.selectedTile = { tileset: doc.path, id };
            editor.changed();
          }
        }}
      />
    </div>
  );
}

export function TilePanel() {
  const editor = useStore();
  const selected = editor.selectedTile;
  if (!selected) return <div className="sezione"><p className="nota">Seleziona una tile a sinistra.</p></div>;
  const tile = editor.tileData(selected);
  const doc = editor.tilesets.get(selected.tileset);
  const set = (name: string, value: unknown, type?: string) => editor.setTileProperty(selected, name, value, type);
  return (
    <div className="sezione modulo">
      <div className="titolo-sezione">Tile #{selected.id} — {tilesetLabel(selected.tileset, doc?.data.name)}</div>
      <TilePreview cell={selected} />
      <Row label="Elemento" hint="Nome descrittivo (in Tiled: proprietà Elemento)">
        <input value={getString(tile, "Elemento")} onChange={(event) => set("Elemento", event.target.value)} />
      </Row>
      <Row label="Comportamento">
        <select value={getString(tile, "comportamento")} onChange={(event) => set("comportamento", event.target.value || undefined)}>
          {BEHAVIORS.map((behavior) => <option key={behavior} value={behavior}>{behavior || "(dedotto dall'Elemento)"}</option>)}
        </select>
      </Row>
      <div className="nota">Comportamento effettivo: <b>{tileBehavior(tile) || "nessuno"}</b></div>
      <Row label="Blocca il passaggio" hint="Ovunque sia usata, questa tile non è attraversabile">
        <input type="checkbox" checked={getProp(tile, "collisione") === true} onChange={(event) => set("collisione", event.target.checked ? true : undefined, "bool")} />
      </Row>
      {tile?.animation?.length ? (
        <div className="nota">Animata: {tile.animation.map((frame) => `#${frame.tileid} (${frame.duration} ms)`).join(" → ")}</div>
      ) : null}
      {doc?.dirty && <div className="nota">Tileset modificato: salva con Ctrl+S.</div>}
    </div>
  );
}

function TilePreview({ cell }: { cell: { tileset: string; id: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const doc = store.tilesets.get(cell.tileset);
  useEffect(() => {
    const element = canvas.current;
    if (!element || !doc?.built.image) return;
    const context = element.getContext("2d")!;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, TILE, TILE);
    const columns = doc.built.columns;
    context.drawImage(doc.built.image, (cell.id % columns) * TILE, Math.floor(cell.id / columns) * TILE, TILE, TILE, 0, 0, TILE, TILE);
  }, [cell.tileset, cell.id, doc]);
  return <canvas ref={canvas} width={TILE} height={TILE} className="anteprima-tile" />;
}

// ———————————————————————————————————————————— Nuova mappa

export function NewMapDialog() {
  const editor = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const tilesets = [...editor.tilesets.values()];
  const [form, setForm] = useState({
    id: "nuova-mappa", name: "Nuova mappa", width: 20, height: 15, music: "percorso", background: "prato",
    tilesets: tilesets.filter((doc) => /limelume|sprite/i.test(doc.path)).map((doc) => doc.path),
    fill: true,
  });
  useEffect(() => {
    if (editor.newMapOpen) dialog.current?.showModal();
  }, [editor.newMapOpen]);
  if (!editor.newMapOpen) return null;
  const close = () => {
    editor.newMapOpen = false;
    editor.changed();
  };
  const firstCell = editor.stamp.cells.find(Boolean) ?? null;
  const valid = /^[a-z0-9][a-z0-9-]*$/.test(form.id) && !editor.docById(form.id) && form.width > 0 && form.height > 0;
  return (
    <dialog ref={dialog} className="dialogo" aria-labelledby="titolo-nuova-mappa" onCancel={(event) => {
      event.preventDefault();
      close();
    }}>
      <div className="modulo">
        <h2 id="titolo-nuova-mappa">Nuova mappa</h2>
        <Row label="ID file" hint="Minuscole, numeri e trattini: diventa tiled/<id>.tmj">
          <input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value.toLowerCase().replace(/\s+/g, "-") })} />
        </Row>
        {!valid && <div className="errore">ID non valido o già usato.</div>}
        <Row label="Nome"><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Row>
        <div className="riga">
          <span>Dimensioni</span>
          <span className="coppia">
            <input type="number" aria-label="Larghezza mappa" min={1} max={256} value={form.width} onChange={(event) => setForm({ ...form, width: Number(event.target.value) })} />
            <input type="number" aria-label="Altezza mappa" min={1} max={256} value={form.height} onChange={(event) => setForm({ ...form, height: Number(event.target.value) })} />
          </span>
        </div>
        <Row label="Musica">
          <select value={form.music} onChange={(event) => setForm({ ...form, music: event.target.value })}>
            {MUSIC.map((value) => <option key={value} value={value}>{value || "(nessuna)"}</option>)}
          </select>
        </Row>
        <Row label="Sfondo lotta">
          <select value={form.background} onChange={(event) => setForm({ ...form, background: event.target.value })}>
            {[...new Set([...BATTLE_BACKGROUNDS, ...Object.keys(editor.data.sfondi ?? {})])].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </Row>
        <div className="titolo-sezione piccolo">Tileset</div>
        {tilesets.map((doc) => (
          <label className="spunta" key={doc.path}>
            <input
              type="checkbox"
              checked={form.tilesets.includes(doc.path)}
              onChange={(event) => setForm({ ...form, tilesets: event.target.checked ? [...form.tilesets, doc.path] : form.tilesets.filter((item) => item !== doc.path) })}
            />
            {tilesetLabel(doc.path, doc.data.name)} <small>({doc.data.tilecount} tile{doc.built.image ? "" : ", sprite"})</small>
          </label>
        ))}
        <label className="spunta">
          <input type="checkbox" checked={form.fill} disabled={!firstCell} onChange={(event) => setForm({ ...form, fill: event.target.checked })} />
          Riempi il terreno con la tile selezionata {firstCell ? `(${tilesetLabel(firstCell.tileset)} #${firstCell.id})` : "(nessuna)"}
        </label>
        <div className="bottoni">
          <button onClick={close}>Annulla</button>
          <button
            className="primario"
            disabled={!valid || !form.tilesets.length}
            onClick={() => editor.createMap({
              id: form.id, name: form.name, width: form.width, height: form.height, music: form.music, background: form.background,
              tilesets: form.tilesets, fill: form.fill ? firstCell : undefined,
            })}
          >Crea</button>
        </div>
      </div>
    </dialog>
  );
}
