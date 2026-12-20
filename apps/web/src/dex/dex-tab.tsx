/** Scheda Dex: registro `specie` di gioco.json — statistiche, mosse imparate e sprite dei mostri. */
import { useMemo, useState } from "react";
import type { SpeciesData, Stat, Stats } from "../shared/data.ts";
import { STATS, STAT_NAMES } from "../shared/data.ts";
import { Empty, Field, ImageSelect, Modal, NumberInput, Pixel } from "../risorse/common.tsx";
import { slug, useStore } from "../risorse/store.ts";
import { GROWTHS, GROWTH_LABEL, TypeChip, deleteEntry, prune, setEntry, typeColor, typeIds } from "./dex-common.tsx";

const BASE_DEFAULT: Stats = { ps: 50, att: 50, dif: 50, atsp: 50, difsp: 50, vel: 50 };

export function DexTab() {
  const editor = useStore();
  const specie = editor.game.specie ?? {};
  const ids = Object.keys(specie).sort((a, b) => (specie[a]!.nome || a).localeCompare(specie[b]!.nome || b));
  const [selected, setSelected] = useState(ids[0] ?? "");
  const [filter, setFilter] = useState("");
  const [tipo, setTipo] = useState("");
  const [creating, setCreating] = useState(false);

  const search = filter.trim().toLowerCase();
  const shown = ids.filter((id) => (!tipo || specie[id]!.tipi?.includes(tipo))
    && (id.toLowerCase().includes(search) || (specie[id]!.nome ?? "").toLowerCase().includes(search)));
  const current = specie[selected];

  return (
    <div className="due-colonne">
      <section className="centro">
        <div className="barra">
          <input type="search" aria-label="Cerca mostro" placeholder={`Cerca tra ${ids.length} mostri…`} value={filter} onChange={(event) => setFilter(event.target.value)} />
          <select aria-label="Filtra per tipo" value={tipo} onChange={(event) => setTipo(event.target.value)}>
            <option value="">Tutti i tipi</option>
            {typeIds().map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <span className="spazio" />
          <button className="primario" onClick={() => setCreating(true)}>+ Nuovo mostro</button>
        </div>
        <div className="scorri">
          <div className="galleria">
            {shown.map((id) => {
              const species = specie[id]!;
              return (
                <button key={id} aria-pressed={id === selected} className={`carta ${id === selected ? "attivo" : ""}`} onClick={() => setSelected(id)}>
                  <span className="sprite-copertina">{species.fronte ? <Pixel url={editor.url(species.fronte)} max={64} /> : <span className="senza-sprite" aria-hidden="true">?</span>}</span>
                  <strong title={id}>{species.nome || id}</strong>
                  <span className="tipi-riga">{(species.tipi ?? []).map((item) => <TypeChip key={item} type={item} />)}</span>
                </button>
              );
            })}
          </div>
          {!shown.length && <Empty>{ids.length ? "Nessun mostro corrisponde alla ricerca." : "Crea il primo mostro con il pulsante Nuovo mostro."}</Empty>}
        </div>
      </section>
      <aside className="dettaglio" aria-label="Dettagli mostro">
        {current ? <SpeciesEditor key={selected} id={selected} species={current} onRenamed={setSelected} onDeleted={() => setSelected("")} /> : <Empty>Scegli un mostro.</Empty>}
      </aside>
      {creating && <NewSpeciesDialog onClose={() => setCreating(false)} onCreated={(id) => {
        setSelected(id);
        setCreating(false);
      }} />}
    </div>
  );
}

function SpeciesEditor({ id, species, onRenamed, onDeleted }: { id: string; species: SpeciesData; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const [name, setName] = useState(id);
  const set = (change: Partial<SpeciesData>) => setEntry("specie", id, prune({ ...species, ...change }) as SpeciesData);
  const base = { ...BASE_DEFAULT, ...species.base };

  return (
    <>
      <div className="pannello">
        <div className="identita-risorsa">
          <h2>{species.nome || id}</h2>
          <span className="tipi-riga">{(species.tipi ?? []).map((item) => <TypeChip key={item} type={item} />)}</span>
        </div>
        <div className="anteprima-grande sprite-mostro">
          {species.fronte ? <Pixel url={editor.url(species.fronte)} max={140} /> : <span className="nota">Nessuno sprite fronte.</span>}
          {species.retro && <Pixel url={editor.url(species.retro)} max={96} />}
        </div>
      </div>

      <div className="pannello">
        <h3>Identità</h3>
        <Field label="ID">
          <span className="riga">
            <input value={name} onChange={(event) => setName(slug(event.target.value))} />
            <button className="piccolo" disabled={!name || name === id || Boolean(editor.game.specie?.[name])} onClick={() => {
              setEntry("specie", name, species, id);
              // aggiorna i riferimenti nelle evoluzioni di altre specie
              editor.editGame((game) => {
                for (const other of Object.values(game.specie ?? {})) {
                  if (other.evoluzione?.in === id) other.evoluzione.in = name;
                }
              });
              onRenamed(name);
            }}>Rinomina</button>
          </span>
        </Field>
        <Field label="Nome"><input value={species.nome ?? ""} onChange={(event) => set({ nome: event.target.value })} /></Field>
        <TypesEditor types={species.tipi ?? []} onChange={(tipi) => set({ tipi })} />
        <Field label="Descrizione"><textarea rows={2} value={species.descrizione ?? ""} onChange={(event) => set({ descrizione: event.target.value || undefined })} /></Field>
      </div>

      <div className="pannello">
        <h3>Statistiche base</h3>
        <StatBars base={base} onChange={(stat, value) => set({ base: { ...base, [stat]: value } })} />
      </div>

      <div className="pannello">
        <h3>Crescita e cattura</h3>
        <div className="riga">
          <Field label="Esperienza" hint="Esperienza base al KO"><NumberInput value={species.esperienza ?? 100} min={0} width={88} onChange={(esperienza) => set({ esperienza })} /></Field>
          <Field label="Cattura" hint="Più alto = più facile da catturare"><NumberInput value={species.cattura ?? 45} min={0} max={255} onChange={(cattura) => set({ cattura })} /></Field>
        </div>
        <Field label="Curva di crescita">
          <select value={species.crescita ?? "medio-veloce"} onChange={(event) => set({ crescita: event.target.value as SpeciesData["crescita"] })}>
            {GROWTHS.map((item) => <option key={item} value={item}>{GROWTH_LABEL[item]}</option>)}
          </select>
        </Field>
        <EvolutionEditor species={species} currentId={id} onChange={(evoluzione) => set({ evoluzione })} />
      </div>

      <div className="pannello">
        <h3>Sprite</h3>
        <Field label="Fronte" hint="Immagine frontale (64×64)"><ImageSelect value={species.fronte ?? ""} folder="pacchetti/progetto/creature" onChange={(fronte) => set({ fronte })} /></Field>
        <Field label="Retro" hint="Vista da dietro; vuoto = fronte specchiato"><ImageSelect value={species.retro ?? ""} folder="pacchetti/progetto/creature" onChange={(retro) => set({ retro })} /></Field>
        <Field label="Mappa" hint="Sprite di overworld (facoltativo)"><ImageSelect value={species.mappa ?? ""} folder="pacchetti/progetto/creature" onChange={(mappa) => set({ mappa: mappa || undefined })} /></Field>
        <Field label="Movimento" hint="Striscia verticale di pose, animata in lotta"><ImageSelect value={species.movimento ?? ""} folder="pacchetti/progetto/creature" onChange={(movimento) => set({ movimento: movimento || undefined })} /></Field>
      </div>

      <div className="pannello">
        <h3>Mosse imparate</h3>
        <Learnset learnset={species.mosse ?? []} onChange={(mosse) => set({ mosse })} />
      </div>

      <div className="pannello">
        <div className="bottoni">
          <button className="pericolo" onClick={() => {
            if (!confirm(`Eliminare il mostro “${species.nome || id}” da gioco.json? Gli sprite restano sul disco.`)) return;
            deleteEntry("specie", id);
            onDeleted();
          }}>Elimina</button>
        </div>
      </div>
    </>
  );
}

function TypesEditor({ types, onChange }: { types: string[]; onChange: (types: string[]) => void }) {
  const all = typeIds();
  const add = all.find((item) => !types.includes(item)) ?? all[0];
  return (
    <Field label="Tipi" hint="Uno o due tipi">
      <div className="tipi-editor">
        {types.map((type, index) => (
          <span key={index} className="tipo-pill">
            <select value={type} style={{ background: typeColor(type) }} onChange={(event) => {
              const next = [...types];
              next[index] = event.target.value;
              onChange(next);
            }}>
              {!all.includes(type) && <option value={type}>{type}</option>}
              {all.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <button className="icona" aria-label="Rimuovi tipo" onClick={() => onChange(types.filter((_, i) => i !== index))}>✕</button>
          </span>
        ))}
        {types.length < 2 && add && <button className="piccolo" onClick={() => onChange([...types, add])}>+ Tipo</button>}
      </div>
    </Field>
  );
}

function StatBars({ base, onChange }: { base: Stats; onChange: (stat: Stat, value: number) => void }) {
  const total = STATS.reduce((sum, stat) => sum + (base[stat] || 0), 0);
  return (
    <div className="statistiche">
      {STATS.map((stat) => (
        <div key={stat} className="stat-riga">
          <span className="stat-nome">{STAT_NAMES[stat]}</span>
          <NumberInput value={base[stat]} min={1} max={255} width={60} label={STAT_NAMES[stat]} onChange={(value) => onChange(stat, value)} />
          <span className="stat-barra"><i style={{ width: `${Math.min(100, (base[stat] || 0) / 255 * 100)}%`, background: statColor(base[stat] || 0) }} /></span>
        </div>
      ))}
      <div className="stat-riga totale">
        <span className="stat-nome">TOTALE</span>
        <strong>{total}</strong>
        <span className="stat-barra"><i style={{ width: `${Math.min(100, total / 720 * 100)}%` }} /></span>
      </div>
    </div>
  );
}

function statColor(value: number) {
  const hue = Math.min(120, Math.max(0, (value / 160) * 120));
  return `hsl(${hue} 60% 48%)`;
}

function EvolutionEditor({ species, currentId, onChange }: { species: SpeciesData; currentId: string; onChange: (evo: SpeciesData["evoluzione"]) => void }) {
  const editor = useStore();
  const specie = editor.game.specie ?? {};
  const options = Object.keys(specie).filter((id) => id !== currentId).sort((a, b) => (specie[a]!.nome || a).localeCompare(specie[b]!.nome || b));
  const evo = species.evoluzione;
  return (
    <>
      <label className="spunta">
        <input type="checkbox" checked={Boolean(evo)} onChange={(event) => onChange(event.target.checked ? { livello: 16, in: options[0] ?? "" } : undefined)} />
        Si evolve
      </label>
      {evo && (
        <div className="riga">
          <Field label="Al livello"><NumberInput value={evo.livello} min={1} max={100} onChange={(livello) => onChange({ ...evo, livello })} /></Field>
          <Field label="In">
            <select value={evo.in} onChange={(event) => onChange({ ...evo, in: event.target.value })}>
              {!options.includes(evo.in) && evo.in && <option value={evo.in}>{evo.in} (mancante)</option>}
              {options.map((id) => <option key={id} value={id}>{specie[id]!.nome || id}</option>)}
            </select>
          </Field>
        </div>
      )}
    </>
  );
}

function Learnset({ learnset, onChange }: { learnset: [number, string][]; onChange: (list: [number, string][]) => void }) {
  const editor = useStore();
  const mosse = editor.game.mosse ?? {};
  const moveIds = useMemo(() => Object.keys(mosse).sort((a, b) => (mosse[a]!.nome || a).localeCompare(mosse[b]!.nome || b)), [editor.version]);
  const rows = [...learnset].sort((a, b) => a[0] - b[0]);

  const update = (next: [number, string][]) => onChange([...next].sort((a, b) => a[0] - b[0]));

  if (!moveIds.length) return <p className="nota">Nessuna mossa definita. Crea le mosse nella scheda Mosse, poi assegnale qui.</p>;

  return (
    <div className="learnset">
      <table>
        <thead><tr><th>Liv.</th><th>Mossa</th><th aria-label="Azioni"></th></tr></thead>
        <tbody>
          {rows.map((row, index) => {
            const key = `${row[0]}-${row[1]}-${index}`;
            return (
              <tr key={key}>
                <td>
                  <NumberInput value={row[0]} min={1} max={100} width={54} label="Livello" onChange={(livello) => {
                    const next = rows.map((item, i) => (i === index ? [livello, item[1]] as [number, string] : item));
                    update(next);
                  }} />
                </td>
                <td>
                  <select value={row[1]} onChange={(event) => {
                    const next = rows.map((item, i) => (i === index ? [item[0], event.target.value] as [number, string] : item));
                    update(next);
                  }}>
                    {!mosse[row[1]] && <option value={row[1]}>{row[1]} (mancante)</option>}
                    {moveIds.map((moveId) => <option key={moveId} value={moveId}>{mosse[moveId]!.nome || moveId}</option>)}
                  </select>
                </td>
                <td><button className="icona" aria-label="Togli mossa" onClick={() => update(rows.filter((_, i) => i !== index))}>✕</button></td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={3} className="nota">Nessuna mossa imparata.</td></tr>}
        </tbody>
      </table>
      <button className="piccolo" onClick={() => {
        const level = rows.length ? Math.min(100, rows[rows.length - 1]![0] + 1) : 1;
        update([...rows, [level, moveIds[0]!]]);
      }}>+ Aggiungi mossa</button>
    </div>
  );
}

function NewSpeciesDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const types = typeIds();
  const [nome, setNome] = useState("");
  const [id, setId] = useState("");
  const [tipo, setTipo] = useState(types[0] ?? "normale");
  const [fronte, setFronte] = useState("");
  const exists = Boolean(editor.game.specie?.[id]);

  return (
    <Modal title="Nuovo mostro" onClose={onClose}>
      <div className="modulo">
        <Field label="Nome"><input value={nome} autoFocus onChange={(event) => {
          const previous = slug(nome);
          setNome(event.target.value);
          if (!id || id === previous) setId(slug(event.target.value));
        }} /></Field>
        <Field label="ID"><input value={id} onChange={(event) => setId(slug(event.target.value))} /></Field>
        {exists && <p className="errore">Esiste già un mostro con questo ID.</p>}
        <Field label="Tipo">
          <select value={tipo} onChange={(event) => setTipo(event.target.value)}>
            {types.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Sprite fronte"><ImageSelect value={fronte} folder="pacchetti/progetto/creature" onChange={setFronte} /></Field>
        {fronte && <div className="anteprima-grande"><Pixel url={editor.url(fronte)} max={120} /></div>}
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists} onClick={() => {
            const data: SpeciesData = {
              nome: nome || id,
              tipi: [tipo],
              base: { ...BASE_DEFAULT },
              esperienza: 100,
              cattura: 45,
              crescita: "medio-veloce",
              mosse: [],
              fronte,
              retro: fronte,
            };
            setEntry("specie", id, data);
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
