/** Pezzi condivisi dalle schede del Dex: tipi, rinomina delle voci, costanti. */
import type { ReactNode } from "react";
import type { GameData, Growth } from "../shared/data.ts";
import { store } from "../risorse/store.ts";

export const GROWTHS: Growth[] = ["veloce", "medio-veloce", "medio-lenta", "lenta"];
export const GROWTH_LABEL: Record<Growth, string> = {
  veloce: "Veloce", "medio-veloce": "Medio-veloce", "medio-lenta": "Medio-lenta", lenta: "Lenta",
};

/** Animazioni di mossa riconosciute dal motore (campo `animazione`). */
export const ANIMATIONS = ["colpo", "fiamma", "foglie", "onda", "lampo", "polvere", "aura"] as const;

/** Elenco ordinato degli id dei tipi definiti nel Mondo (tabella `tipi`). */
export function typeIds() {
  return Object.keys(store.game.tipi ?? {}).sort();
}

export function typeColor(type: string) {
  return store.game.tipi?.[type]?.colore ?? "#8a8f98";
}

/** Pastiglia colorata con il nome di un tipo. */
export function TypeChip({ type, children }: { type: string; children?: ReactNode }) {
  const color = typeColor(type);
  return (
    <span className="tipo-chip" style={{ background: color }}>
      {children ?? type}
    </span>
  );
}

/**
 * Rinomina una chiave di un record conservando l'ordine di inserimento.
 * Restituisce un nuovo oggetto; non modifica l'originale.
 */
export function renamedRecord<T>(record: Record<string, T>, from: string, to: string): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) out[key === from ? to : key] = value;
  return out;
}

/** Toglie i campi vuoti (undefined, stringa vuota) da una copia della voce. */
export function prune<T extends Record<string, unknown>>(value: T): T {
  const out = { ...value };
  for (const key of Object.keys(out) as (keyof T)[]) {
    const item = out[key];
    if (item === undefined || item === "" || item === null) delete out[key];
  }
  return out;
}

/** Registri di gioco.json modificabili dal Dex. */
export type Registry = "specie" | "mosse" | "oggetti";

/** Scrive una voce (con eventuale rinomina) in un registro, conservando l'ordine. */
export function setEntry<K extends Registry>(registry: K, id: string, data: GameData[K][string], previous?: string) {
  const key: Registry = registry;
  store.editGame((game) => {
    const bag = game as unknown as Record<Registry, Record<string, unknown>>;
    const record = bag[key] ?? (bag[key] = {});
    if (previous && previous !== id) {
      const renamed = renamedRecord(record, previous, id);
      renamed[id] = data;
      bag[key] = renamed;
    } else {
      record[id] = data;
    }
  });
}

export function deleteEntry(registry: Registry, id: string) {
  store.editGame((game) => {
    const bag = game as unknown as Record<Registry, Record<string, unknown>>;
    delete bag[registry]?.[id];
  });
}
