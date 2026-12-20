/**
 * Scheda Formule: blocco `regole` di gioco.json. Espone i parametri numerici delle
 * formule (statistiche, danno, esperienza, cattura, fuga, stati). I valori mancanti
 * usano i default gen-3; "Ripristina" li riporta ai default togliendo gli override.
 */
import type { RulesConfig } from "../shared/data.ts";
import { DEFAULT_RULES, RULE_GROUPS, rulesOf } from "../shared/rules.ts";
import { Field, NumberInput } from "../risorse/common.tsx";
import { useStore } from "../risorse/store.ts";

export function FormuleTab() {
  const editor = useStore();
  const game = editor.game;
  const resolved = rulesOf(game);
  const regole = game.regole ?? {};
  const modificati = Object.keys(regole).filter((k) => regole[k as keyof RulesConfig] !== DEFAULT_RULES[k as keyof RulesConfig]).length;

  const set = (chiave: keyof RulesConfig, value: number) => editor.editGame((g) => {
    const next: Partial<RulesConfig> = { ...g.regole };
    if (value === DEFAULT_RULES[chiave]) delete next[chiave];
    else next[chiave] = value;
    if (Object.keys(next).length) g.regole = next;
    else delete g.regole;
  });

  return (
    <div className="formule-scheda">
      <div className="barra">
        <span className="nota">
          Parametri delle formule di lotta, crescita e cattura (ispirate alla terza generazione).
          I valori non modificati usano i default. {modificati ? <strong>{modificati} parametri personalizzati.</strong> : "Nessuna personalizzazione."}
        </span>
        <span className="spazio" />
        <button className="pericolo" disabled={!modificati} onClick={() => {
          if (!confirm("Riportare tutte le formule ai valori predefiniti (gen 3)?")) return;
          editor.editGame((g) => { delete g.regole; });
        }}>Ripristina default</button>
      </div>
      <div className="formule-griglia">
        {RULE_GROUPS.map((gruppo) => (
          <section key={gruppo.titolo} className="pannello">
            <h3>{gruppo.titolo}</h3>
            {gruppo.voci.map((voce) => {
              const value = resolved[voce.chiave];
              const def = DEFAULT_RULES[voce.chiave];
              const diverso = value !== def;
              return (
                <Field key={voce.chiave} label={voce.nome} hint={`${voce.aiuto ? voce.aiuto + " · " : ""}default ${def}`}>
                  <span className="riga">
                    <NumberInput value={value} min={voce.min ?? 0} step={voce.passo ?? 1} onChange={(v) => set(voce.chiave, v)} />
                    {diverso && <button className="piccolo" title="Riporta al default" onClick={() => set(voce.chiave, def)}>↺</button>}
                  </span>
                </Field>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
