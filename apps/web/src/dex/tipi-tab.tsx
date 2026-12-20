/**
 * Scheda Tipi: tabella `tipi` (nome + colore), lista `fisici` e matrice `efficacia`
 * di gioco.json. Permette di creare nuovi tipi, rinominarli (aggiornando ovunque),
 * eliminarli e modificare i moltiplicatori di efficacia.
 */
import { useState } from "react";
import type { GameData } from "../shared/data.ts";
import { Empty, Field, Modal } from "../risorse/common.tsx";
import { useStore } from "../risorse/store.ts";
import { TypeChip, typeIds } from "./dex-common.tsx";

/** Valori di efficacia in ciclo (terza generazione) e come mostrarli. */
const CICLO = [1, 2, 0.5, 0];
const ETICHETTA: Record<number, string> = { 1: "", 2: "×2", 0.5: "½", 0: "0" };
const COLORE: Record<number, string> = { 1: "transparent", 2: "#2f7d3a", 0.5: "#7d3a2f", 0: "#3a3f4a" };

function eff(game: GameData, att: string, def: string) {
  return game.efficacia?.[att]?.[def] ?? 1;
}

/** Rinomina un tipo ovunque compaia: tipi, efficacia, fisici, specie, mosse. */
function renameType(game: GameData, from: string, to: string) {
  const tipi: GameData["tipi"] = {};
  for (const [k, v] of Object.entries(game.tipi ?? {})) tipi[k === from ? to : k] = v;
  game.tipi = tipi;
  const efficacia: GameData["efficacia"] = {};
  for (const [att, row] of Object.entries(game.efficacia ?? {})) {
    const nuovaRiga: Record<string, number> = {};
    for (const [def, mult] of Object.entries(row)) nuovaRiga[def === from ? to : def] = mult;
    efficacia[att === from ? to : att] = nuovaRiga;
  }
  game.efficacia = efficacia;
  game.fisici = (game.fisici ?? []).map((t) => (t === from ? to : t));
  for (const specie of Object.values(game.specie ?? {})) specie.tipi = specie.tipi.map((t) => (t === from ? to : t));
  for (const mossa of Object.values(game.mosse ?? {})) if (mossa.tipo === from) mossa.tipo = to;
}

function removeType(game: GameData, id: string) {
  delete game.tipi?.[id];
  delete game.efficacia?.[id];
  for (const row of Object.values(game.efficacia ?? {})) delete row[id];
  game.fisici = (game.fisici ?? []).filter((t) => t !== id);
}

/** Dove è usato un tipo (per avvisare prima di eliminarlo o rinominarlo). */
function typeUsages(game: GameData, id: string) {
  const specie = Object.entries(game.specie ?? {}).filter(([, s]) => s.tipi.includes(id)).map(([k, s]) => s.nome || k);
  const mosse = Object.entries(game.mosse ?? {}).filter(([, m]) => m.tipo === id).map(([k, m]) => m.nome || k);
  return { specie, mosse };
}

export function TipiTab() {
  const editor = useStore();
  const game = editor.game;
  const ids = typeIds();
  const [selected, setSelected] = useState(ids[0] ?? "");
  const [creating, setCreating] = useState(false);

  const cycle = (att: string, def: string) => {
    const current = eff(game, att, def);
    const next = CICLO[(CICLO.indexOf(current) + 1) % CICLO.length] ?? 1;
    editor.editGame((g) => {
      g.efficacia ??= {};
      const row = (g.efficacia[att] ??= {});
      if (next === 1) delete row[def];
      else row[def] = next;
      if (!Object.keys(g.efficacia[att]!).length) delete g.efficacia[att];
    });
  };

  const current = ids.includes(selected) ? selected : "";

  return (
    <div className="due-colonne tipi-scheda">
      <section className="centro">
        <div className="barra">
          <strong>Matrice di efficacia</strong>
          <span className="nota">riga = tipo che attacca · colonna = tipo che difende. Clicca una cella per cambiare: vuoto = ×1, ×2, ½, 0.</span>
          <span className="spazio" />
          <button className="primario" onClick={() => setCreating(true)}>+ Nuovo tipo</button>
        </div>
        <div className="scorri matrice-scorri">
          {ids.length ? (
            <table className="matrice-tipi">
              <thead>
                <tr>
                  <th className="angolo"><span>att \ dif</span></th>
                  {ids.map((def) => (
                    <th key={def} title={def}><span className="intestazione-def">{def.slice(0, 3)}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ids.map((att) => (
                  <tr key={att} className={att === current ? "riga-attiva" : ""}>
                    <th scope="row">
                      <button className="cella-tipo" onClick={() => setSelected(att)}><TypeChip type={att} /></button>
                    </th>
                    {ids.map((def) => {
                      const value = eff(game, att, def);
                      return (
                        <td key={def}>
                          <button
                            className="cella-eff"
                            style={{ background: COLORE[value] ?? "transparent" }}
                            title={`${att} → ${def}: ×${value}`}
                            onClick={() => cycle(att, def)}
                          >
                            {ETICHETTA[value] ?? `×${value}`}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>Nessun tipo. Creane uno con il pulsante Nuovo tipo.</Empty>}
        </div>
      </section>
      <aside className="dettaglio" aria-label="Dettagli tipo">
        {current ? <TypeEditor key={current} id={current} onRenamed={setSelected} onDeleted={() => setSelected(ids.find((t) => t !== current) ?? "")} /> : <Empty>Scegli un tipo dalla matrice.</Empty>}
      </aside>
      {creating && <NewTypeDialog onClose={() => setCreating(false)} onCreated={(id) => { setSelected(id); setCreating(false); }} />}
    </div>
  );
}

function TypeEditor({ id, onRenamed, onDeleted }: { id: string; onRenamed: (id: string) => void; onDeleted: () => void }) {
  const editor = useStore();
  const game = editor.game;
  const data = game.tipi[id]!;
  const [name, setName] = useState(id);
  const fisico = (game.fisici ?? []).includes(id);
  const uses = typeUsages(game, id);

  const setColore = (colore: string) => editor.editGame((g) => { g.tipi[id] = { ...g.tipi[id]!, colore }; });
  const toggleFisico = () => editor.editGame((g) => {
    const list = new Set(g.fisici ?? []);
    if (list.has(id)) list.delete(id); else list.add(id);
    g.fisici = [...list];
  });

  return (
    <>
      <div className="pannello">
        <div className="identita-risorsa"><h2><TypeChip type={id} /></h2><span>{uses.specie.length} mostri · {uses.mosse.length} mosse</span></div>
      </div>
      <div className="pannello">
        <h3>Dati del tipo</h3>
        <Field label="Nome (ID)">
          <span className="riga">
            <input value={name} onChange={(event) => setName(event.target.value.trim())} />
            <button className="piccolo" disabled={!name || name === id || Boolean(game.tipi[name])} onClick={() => {
              editor.editGame((g) => renameType(g, id, name));
              onRenamed(name);
            }}>Rinomina</button>
          </span>
        </Field>
        <Field label="Colore">
          <span className="riga">
            <input type="color" value={data.colore} onChange={(event) => setColore(event.target.value)} />
            <input value={data.colore} onChange={(event) => setColore(event.target.value)} style={{ width: 96 }} />
          </span>
        </Field>
        <Field label="Categoria predefinita" hint="Si applica alle mosse impostate su Dal tipo.">
          <label className="riga interruttore">
            <input type="checkbox" checked={fisico} onChange={toggleFisico} /> Mosse fisiche
          </label>
        </Field>
      </div>
      <div className="pannello">
        <h3>Usato da</h3>
        <p className="nota"><strong>Mostri:</strong> {uses.specie.length ? uses.specie.join(", ") : "nessuno"}</p>
        <p className="nota"><strong>Mosse:</strong> {uses.mosse.length ? uses.mosse.join(", ") : "nessuna"}</p>
        <div className="bottoni">
          <button className="pericolo" onClick={() => {
            const avviso = (uses.specie.length || uses.mosse.length)
              ? `\n\nResterà come riferimento mancante in: ${[...uses.specie, ...uses.mosse].join(", ")}.`
              : "";
            if (!confirm(`Eliminare il tipo “${id}” da gioco.json?${avviso}`)) return;
            editor.editGame((g) => removeType(g, id));
            onDeleted();
          }}>Elimina tipo</button>
        </div>
      </div>
    </>
  );
}

const COLORI_DEFAULT = ["#a8a878", "#f08030", "#6890f0", "#e8c020", "#58b048", "#88d0d0", "#c03028", "#a040a0", "#d0b060", "#a890f0", "#f85888", "#98b020", "#b8a038", "#705898", "#7038f8", "#705848", "#a8a8c0"];

function NewTypeDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const editor = useStore();
  const [nome, setNome] = useState("");
  const [colore, setColore] = useState(COLORI_DEFAULT[Math.floor(Math.random() * COLORI_DEFAULT.length)]!);
  const id = nome.trim();
  const exists = Boolean(editor.game.tipi[id]);

  return (
    <Modal title="Nuovo tipo" onClose={onClose}>
      <div className="modulo">
        <Field label="Nome" hint="Diventa anche l'identificatore (es. «Suono»).">
          <input value={nome} autoFocus onChange={(event) => setNome(event.target.value)} />
        </Field>
        {exists && <p className="errore">Esiste già un tipo con questo nome.</p>}
        <Field label="Colore">
          <span className="riga">
            <input type="color" value={colore} onChange={(event) => setColore(event.target.value)} />
            <input value={colore} onChange={(event) => setColore(event.target.value)} style={{ width: 96 }} />
          </span>
        </Field>
        <div className="bottoni">
          <button onClick={onClose}>Annulla</button>
          <button className="primario" disabled={!id || exists} onClick={() => {
            editor.editGame((g) => { g.tipi[id] = { colore }; });
            onCreated(id);
          }}>Crea</button>
        </div>
      </div>
    </Modal>
  );
}
