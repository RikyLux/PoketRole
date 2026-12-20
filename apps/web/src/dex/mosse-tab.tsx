/** Scheda Mosse: registro `mosse` di gioco.json. Le mosse si applicano ai mostri dalla scheda Dex. */
import { useMemo, useState } from "react";
import type { DamageClass, GameData, MoveData, MoveEffect, Stat } from "../shared/data.ts";
import { MOVE_CATEGORY_LABEL, STAT_NAMES, STATUS_LABEL, type StatusCondition } from "../shared/data.ts";
import { moveCategory } from "../shared/rules.ts";
import { Empty, Field, Modal, NumberInput } from "../risorse/common.tsx";
import { slug, useStore } from "../risorse/store.ts";
import { ANIMATIONS, TypeChip, deleteEntry, prune, setEntry, typeIds } from "./dex-common.tsx";

const STAT_KEYS: (Stat | "precisione" | "elusione")[] = ["ps", "att", "dif", "atsp", "difsp", "vel", "precisione", "elusione"];
const STATUS_KEYS = Object.keys(STATUS_LABEL) as StatusCondition[];
type CategoryChoice = DamageClass | "tipo" | "stato";

function categoryFields(choice: CategoryChoice): Pick<MoveData, "categoria" | "classeDanno"> {
  return {
    categoria: choice === "stato" ? "stato" : "danno",
    classeDanno: choice === "fisica" || choice === "speciale" ? choice : undefined,
  };
}

function categoryLabel(data: GameData, move: MoveData) {
  if (move.categoria === "danno" && !move.classeDanno
      && ["EFFECT_HIDDEN_POWER", "EFFECT_WEATHER_BALL"].includes(move.emerald?.effetto ?? "")) return "Variabile";
  return MOVE_CATEGORY_LABEL[moveCategory(data, move)];
}

function CategoryField({ value, automaticLabel, onChange }: { value: CategoryChoice; automaticLabel: string; onChange: (value: CategoryChoice) => void }) {
  return (
    <Field label="Categoria" hint="Fisica usa Attacco e Difesa. Speciale usa Attacco Speciale e Difesa Speciale.">
      <select aria-label="Categoria" value={value} onChange={(event) => onChange(event.target.value as CategoryChoice)}>
        <option value="tipo">Dal tipo · {automaticLabel}</option>
        <option value="fisica">Fisica</option>
        <option value="speciale">Speciale</option>
        <option value="stato">Stato</option>
      </select>
    </Field>
  );
}

export function MosseTab() {
  const editor = useStore();
  const mosse = editor.game.mosse ?? {};
  const ids = Object.keys(mosse).sort((a, b) => (mosse[a]!.nome || a).localeCompare(mosse[b]!.nome || b));
  const [selected, setSelected] = useState(ids[0] ?? "");
  const [filter, setFilter] = useState("");
  const [tipo, setTipo] = useState("");
  const [creating, setCreating] = useState(false);

  const search = filter.trim().toLowerCase();
  const shown = ids.filter((id) => (!tipo || mosse[id]!.tipo === tipo)
    && (id.toLowerCase().includes(search) || (mosse[id]!.nome ?? "").toLowerCase().includes(search)));
  const current = mosse[selected];

  return (
    <div className="due-colonne">
      <section className="centro">
        <div className="barra">
          <input type="search" aria-label="Cerca mossa" placeholder={`Cerca tra ${ids.length} mosse…`} value={filter} onChange={(event) => setFilter(event.target.value)} />
          <select aria-label="Filtra per tipo" value={tipo} onChange={(event) => setTipo(event.target.value)}>
            <option value="">Tutti i tipi</option>
            {typeIds().map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <span className="spazio" />
          <button className="primario" onClick={() => setCreating(true)}>+ Nuova mossa</button>
        </div>
        <div className="scorri">
          <div className="elenco-mosse">
            {shown.map((id) => {
              const move = mosse[id]!;
              return (
                <button key={id} aria-pressed={id === selected} className={`riga-mossa ${id === selected ? "attivo" : ""}`} onClick={() => setSelected(id)}>
                  <TypeChip type={move.tipo} />
                  <span className="riga-mossa-nome"><strong>{move.nome || id}</strong><small>{id}</small></span>
                  <span className="riga-mossa-dati">
                    <span>{categoryLabel(editor.game, move)}</span>
                    {move.categoria === "danno" && <span>Pot. {move.potenza}</span>}
                    <span>PP {move.pp}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {!shown.length && <Empty>{ids.length ? "Nessuna mossa corrisponde alla ricerca." : "Crea la prima mossa con il pulsante Nuova mossa."}</Empty>}
        </div>
      </section>
      <aside className="dettaglio" aria-label="Dettagli mossa">
        {current ? <MoveEditor key={selected} id={selected} move={current} onRenamed={setSelected} onDeleted={() => setSelected("")} /> : <Empty>Scegli una mossa.</Empty>}
      </aside>
      {creating && <NewMoveDialog onClose={() => setCreating(false)} onCreated={(id) => {
        setSelected(id);
        setCreating(false);
      }} />}
    </div>
  );
}

function MoveEditor({ id, move, onRenamed, onDeleted }: { id: string; move: MoveData; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const [name, setName] = useState(id);
  const types = typeIds();

  const set = (change: Partial<MoveData>) => setEntry("mosse", id, prune({ ...move, ...change }) as MoveData);
  const setEffect = (change: Partial<MoveEffect>) => {
    const next = prune({ ...(move.effetto ?? {}), ...change }) as MoveEffect;
    set({ effetto: Object.keys(next).length ? next : undefined });
  };
  const effect = move.effetto ?? {};

  const learnedBy = useMemo(
    () => Object.entries(editor.game.specie ?? {})
      .filter(([, species]) => species.mosse?.some(([, moveId]) => moveId === id))
      .map(([speciesId, species]) => species.nome || speciesId),
    [id, editor.version],
  );

  return (
    <>
      <div className="pannello">
        <div className="identita-risorsa"><h2>{move.nome || id}</h2><span>{categoryLabel(editor.game, move)} · <TypeChip type={move.tipo} /></span></div>
      </div>
      <div className="pannello">
        <h3>Dati principali</h3>
        <Field label="ID">
          <span className="riga">
            <input value={name} onChange={(event) => setName(slug(event.target.value))} />
            <button className="piccolo" disabled={!name || name === id || Boolean(editor.game.mosse?.[name])} onClick={() => {
              setEntry("mosse", name, move, id);
              onRenamed(name);
            }}>Rinomina</button>
          </span>
        </Field>
        <Field label="Nome"><input value={move.nome ?? ""} onChange={(event) => set({ nome: event.target.value })} /></Field>
        <div className="riga">
          <Field label="Tipo">
            <select value={move.tipo} onChange={(event) => set({ tipo: event.target.value })}>
              {!types.includes(move.tipo) && <option value={move.tipo}>{move.tipo}</option>}
              {types.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          <CategoryField
            value={move.categoria === "stato" ? "stato" : move.classeDanno ?? "tipo"}
            automaticLabel={categoryLabel(editor.game, { ...move, ...categoryFields("tipo") })}
            onChange={(choice) => set(categoryFields(choice))}
          />
        </div>
        <div className="riga">
          <Field label="Potenza" hint="0 per le mosse di stato"><NumberInput value={move.potenza} min={0} max={250} onChange={(potenza) => set({ potenza })} /></Field>
          <Field label="Precisione" hint="0 = senza controllo di precisione"><NumberInput value={move.precisione} min={0} max={100} onChange={(precisione) => set({ precisione })} /></Field>
          <Field label="PP"><NumberInput value={move.pp} min={1} max={64} onChange={(pp) => set({ pp })} /></Field>
          <Field label="Priorità" hint="Da -6 a +6"><NumberInput value={move.priorita ?? 0} min={-6} max={6} onChange={(priorita) => set({ priorita: priorita || undefined })} /></Field>
        </div>
        <Field label="Animazione">
          <select value={move.animazione ?? ""} onChange={(event) => set({ animazione: event.target.value || undefined })}>
            <option value="">(nessuna)</option>
            {ANIMATIONS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Descrizione"><textarea rows={2} value={move.descrizione ?? ""} onChange={(event) => set({ descrizione: event.target.value || undefined })} /></Field>
        {move.emerald && <Field label="Codice effetto Emerald"><code>{move.emerald.effetto}</code></Field>}
      </div>

      <div className="pannello">
        <h3>Effetto secondario</h3>
        <p className="nota">Lascia i campi vuoti per non avere effetti. Per le mosse di danno, la probabilità regola la frequenza dell'effetto.</p>
        <div className="riga">
          <Field label="Statistica">
            <select value={effect.statistica ?? ""} onChange={(event) => setEffect({ statistica: (event.target.value || undefined) as MoveEffect["statistica"] })}>
              <option value="">(nessuna)</option>
              {STAT_KEYS.map((item) => <option key={item} value={item}>{STAT_NAMES[item]}</option>)}
            </select>
          </Field>
          <Field label="Stadi" hint="Positivo aumenta, negativo riduce"><NumberInput value={effect.stadi ?? 0} min={-6} max={6} onChange={(stadi) => setEffect({ stadi: stadi || undefined })} /></Field>
          <Field label="Bersaglio">
            <select value={effect.bersaglio ?? ""} onChange={(event) => setEffect({ bersaglio: (event.target.value || undefined) as MoveEffect["bersaglio"] })}>
              <option value="">(predefinito)</option>
              <option value="nemico">Nemico</option>
              <option value="se">Chi la usa</option>
            </select>
          </Field>
        </div>
        <div className="riga">
          <Field label="Stato alterato">
            <select value={effect.stato ?? ""} onChange={(event) => setEffect({ stato: (event.target.value || undefined) as StatusCondition | undefined })}>
              <option value="">(nessuno)</option>
              {STATUS_KEYS.map((item) => <option key={item} value={item}>{STATUS_LABEL[item]}</option>)}
            </select>
          </Field>
          <Field label="Probabilità %" hint="Probabilità dell'effetto secondario"><NumberInput value={effect.probabilita ?? 0} min={0} max={100} onChange={(probabilita) => setEffect({ probabilita: probabilita || undefined })} /></Field>
        </div>
        <div className="riga">
          <Field label="Assorbe" hint="Frazione del danno recuperata (0.5 = metà)"><NumberInput value={effect.assorbe ?? 0} min={0} max={1} step={0.1} onChange={(assorbe) => setEffect({ assorbe: assorbe || undefined })} /></Field>
          <Field label="Cura" hint="Frazione dei PS max curati"><NumberInput value={effect.cura ?? 0} min={0} max={1} step={0.1} onChange={(cura) => setEffect({ cura: cura || undefined })} /></Field>
          <Field label="Contraccolpo" hint="Frazione del danno subita"><NumberInput value={effect.contraccolpo ?? 0} min={0} max={1} step={0.1} onChange={(contraccolpo) => setEffect({ contraccolpo: contraccolpo || undefined })} /></Field>
        </div>
      </div>

      <div className="pannello">
        <h3>Insegnata a</h3>
        <p className="nota">{learnedBy.length ? learnedBy.join(", ") : "Nessun mostro impara ancora questa mossa. Aprila dalla scheda Dex per aggiungerla a un mostro."}</p>
        <div className="bottoni">
          <button className="pericolo" onClick={() => {
            if (!confirm(`Eliminare la mossa “${move.nome || id}” da gioco.json?${learnedBy.length ? `\n\nÈ insegnata a: ${learnedBy.join(", ")}. Resterà nelle loro liste come riferimento mancante.` : ""}`)) return;
            deleteEntry("mosse", id);
            onDeleted();
          }}>Elimina</button>
        </div>
      </div>
    </>
  );
}

function NewMoveDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const types = typeIds();
  const [nome, setNome] = useState("");
  const [id, setId] = useState("");
  const [tipo, setTipo] = useState(types[0] ?? "normale");
  const [category, setCategory] = useState<CategoryChoice>("tipo");
  const exists = Boolean(editor.game.mosse?.[id]);

  return (
    <Modal title="Nuova mossa" onClose={onClose}>
      <div className="modulo">
        <Field label="Nome"><input value={nome} autoFocus onChange={(event) => {
          setNome(event.target.value);
          if (!id || id === slug(nome)) setId(slug(event.target.value));
        }} /></Field>
        <Field label="ID"><input value={id} onChange={(event) => setId(slug(event.target.value))} /></Field>
        {exists && <p className="errore">Esiste già una mossa con questo ID.</p>}
        <Field label="Tipo">
          <select value={tipo} onChange={(event) => setTipo(event.target.value)}>
            {types.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <CategoryField value={category} automaticLabel={MOVE_CATEGORY_LABEL[moveCategory(editor.game, { tipo, categoria: "danno" })]} onChange={setCategory} />
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists} onClick={() => {
            const data: MoveData = { nome: nome || id, tipo, ...categoryFields(category), potenza: category === "stato" ? 0 : 40, precisione: 100, pp: 15 };
            setEntry("mosse", id, data);
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
