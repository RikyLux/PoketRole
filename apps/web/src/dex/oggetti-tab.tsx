/** Scheda Oggetti: registro `oggetti` di gioco.json, con sprite associato. */
import { useState } from "react";
import type { ItemData } from "../shared/data.ts";
import { Empty, Field, ImageSelect, Modal, NumberInput, Pixel } from "../risorse/common.tsx";
import { slug, useStore } from "../risorse/store.ts";
import { deleteEntry, prune, setEntry } from "./dex-common.tsx";

const TIPI: ItemData["tipo"][] = ["cura", "sfera", "stato", "chiave", "rianima"];
const TIPO_LABEL: Record<ItemData["tipo"], string> = {
  cura: "Cura", sfera: "Sfera", stato: "Stato", chiave: "Chiave", rianima: "Rianima",
};
const TIPO_HINT: Record<ItemData["tipo"], string> = {
  cura: "Ripristina i PS (valore = PS curati)",
  sfera: "Cattura i mostri (valore = bonus di cattura)",
  stato: "Guarisce gli stati alterati",
  chiave: "Oggetto chiave della trama, non consumabile",
  rianima: "Rianima un mostro esausto (valore = frazione di PS)",
};

export function OggettiTab() {
  const editor = useStore();
  const oggetti = editor.game.oggetti ?? {};
  const ids = Object.keys(oggetti).sort((a, b) => (oggetti[a]!.nome || a).localeCompare(oggetti[b]!.nome || b));
  const [selected, setSelected] = useState(ids[0] ?? "");
  const [filter, setFilter] = useState("");
  const [tipo, setTipo] = useState<ItemData["tipo"] | "">("");
  const [creating, setCreating] = useState(false);

  const search = filter.trim().toLowerCase();
  const shown = ids.filter((id) => (!tipo || oggetti[id]!.tipo === tipo)
    && (id.toLowerCase().includes(search) || (oggetti[id]!.nome ?? "").toLowerCase().includes(search)));
  const current = oggetti[selected];

  return (
    <div className="due-colonne">
      <section className="centro">
        <div className="barra">
          <input type="search" aria-label="Cerca oggetto" placeholder={`Cerca tra ${ids.length} oggetti…`} value={filter} onChange={(event) => setFilter(event.target.value)} />
          <select aria-label="Filtra per tipo" value={tipo} onChange={(event) => setTipo(event.target.value as ItemData["tipo"] | "")}>
            <option value="">Tutti i tipi</option>
            {TIPI.map((item) => <option key={item} value={item}>{TIPO_LABEL[item]}</option>)}
          </select>
          <span className="spazio" />
          <button className="primario" onClick={() => setCreating(true)}>+ Nuovo oggetto</button>
        </div>
        <div className="scorri">
          <div className="galleria">
            {shown.map((id) => (
              <button key={id} aria-pressed={id === selected} className={`carta ${id === selected ? "attivo" : ""}`} onClick={() => setSelected(id)}>
                <span className="sprite-copertina">{oggetti[id]!.sprite ? <Pixel url={editor.url(oggetti[id]!.sprite!)} max={48} /> : <span className="senza-sprite" aria-hidden="true">?</span>}</span>
                <strong title={id}>{oggetti[id]!.nome || id}</strong>
                <small>{TIPO_LABEL[oggetti[id]!.tipo]}</small>
              </button>
            ))}
          </div>
          {!shown.length && <Empty>{ids.length ? "Nessun oggetto corrisponde alla ricerca." : "Crea il primo oggetto con il pulsante Nuovo oggetto."}</Empty>}
        </div>
      </section>
      <aside className="dettaglio" aria-label="Dettagli oggetto">
        {current ? <ItemEditor key={selected} id={selected} item={current} onRenamed={setSelected} onDeleted={() => setSelected("")} /> : <Empty>Scegli un oggetto.</Empty>}
      </aside>
      {creating && <NewItemDialog onClose={() => setCreating(false)} onCreated={(id) => {
        setSelected(id);
        setCreating(false);
      }} />}
    </div>
  );
}

function ItemEditor({ id, item, onRenamed, onDeleted }: { id: string; item: ItemData; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const [name, setName] = useState(id);
  const set = (change: Partial<ItemData>) => setEntry("oggetti", id, prune({ ...item, ...change }) as ItemData);

  return (
    <>
      <div className="pannello">
        <div className="identita-risorsa"><h2>{item.nome || id}</h2><span>{TIPO_LABEL[item.tipo]}</span></div>
        <div className="anteprima-grande">
          {item.sprite ? <Pixel url={editor.url(item.sprite)} max={120} /> : <span className="nota">Nessuno sprite.</span>}
        </div>
      </div>
      <div className="pannello">
        <h3>Proprietà</h3>
        <Field label="ID">
          <span className="riga">
            <input value={name} onChange={(event) => setName(slug(event.target.value))} />
            <button className="piccolo" disabled={!name || name === id || Boolean(editor.game.oggetti?.[name])} onClick={() => {
              setEntry("oggetti", name, item, id);
              onRenamed(name);
            }}>Rinomina</button>
          </span>
        </Field>
        <Field label="Nome"><input value={item.nome ?? ""} onChange={(event) => set({ nome: event.target.value })} /></Field>
        <Field label="Tipo" hint={TIPO_HINT[item.tipo]}>
          <select value={item.tipo} onChange={(event) => set({ tipo: event.target.value as ItemData["tipo"] })}>
            {TIPI.map((value) => <option key={value} value={value}>{TIPO_LABEL[value]}</option>)}
          </select>
        </Field>
        <div className="riga">
          <Field label="Valore" hint={TIPO_HINT[item.tipo]}><NumberInput value={item.valore ?? 0} min={0} onChange={(valore) => set({ valore: valore || undefined })} /></Field>
          <Field label="Prezzo" hint="0 = non in vendita"><NumberInput value={item.prezzo ?? 0} min={0} onChange={(prezzo) => set({ prezzo: prezzo || undefined })} /></Field>
        </div>
        <Field label="Sprite"><ImageSelect value={item.sprite ?? ""} folder="pacchetti/progetto/oggetti" onChange={(sprite) => set({ sprite: sprite || undefined })} /></Field>
        <Field label="Descrizione"><textarea rows={2} value={item.descrizione ?? ""} onChange={(event) => set({ descrizione: event.target.value || undefined })} /></Field>
        <div className="bottoni">
          <button className="pericolo" onClick={() => {
            if (!confirm(`Eliminare l'oggetto “${item.nome || id}” da gioco.json?`)) return;
            deleteEntry("oggetti", id);
            onDeleted();
          }}>Elimina</button>
        </div>
      </div>
    </>
  );
}

function NewItemDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const [nome, setNome] = useState("");
  const [id, setId] = useState("");
  const [tipo, setTipo] = useState<ItemData["tipo"]>("cura");
  const exists = Boolean(editor.game.oggetti?.[id]);

  return (
    <Modal title="Nuovo oggetto" onClose={onClose}>
      <div className="modulo">
        <Field label="Nome"><input value={nome} autoFocus onChange={(event) => {
          const previous = slug(nome);
          setNome(event.target.value);
          if (!id || id === previous) setId(slug(event.target.value));
        }} /></Field>
        <Field label="ID"><input value={id} onChange={(event) => setId(slug(event.target.value))} /></Field>
        {exists && <p className="errore">Esiste già un oggetto con questo ID.</p>}
        <Field label="Tipo">
          <select value={tipo} onChange={(event) => setTipo(event.target.value as ItemData["tipo"])}>
            {TIPI.map((item) => <option key={item} value={item}>{TIPO_LABEL[item]}</option>)}
          </select>
        </Field>
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists} onClick={() => {
            setEntry("oggetti", id, { nome: nome || id, tipo });
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
