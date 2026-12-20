/**
 * Il «Mondo» attivo: nome, mappe, salvataggi e pacchetti sono propri di ogni Mondo.
 * La scelta fatta nella schermata iniziale viene ricordata nel browser e passata al
 * server come `?mondo=<id>` su ogni richiesta a `progetto/…` e `api/…`.
 */

const KEY = "poketrole/mondo";

export type WorldInfo = { id: string; nome: string; base: boolean; mappe: number; anteprima: boolean };

/** L'id del Mondo attivo: dalla querystring della pagina o, in mancanza, dal browser. */
export function activeWorld(): string | null {
  try {
    const fromUrl = new URLSearchParams(location.search).get("mondo");
    if (fromUrl) return fromUrl;
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Ricorda (o dimentica) il Mondo attivo nel browser. */
export function setActiveWorld(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* localStorage non disponibile: si resta sul Mondo base */
  }
}

/** Aggiunge `?mondo=<id>` a un URL verso il server, se un Mondo è attivo. */
export function withWorld(url: URL): URL {
  const id = activeWorld();
  if (id) url.searchParams.set("mondo", id);
  return url;
}

/** Elenca i Mondi disponibili (cartelle di `assets/` con un `gioco.json`). */
export async function listWorlds(apiBase: URL): Promise<{ mondi: WorldInfo[]; base: string }> {
  const response = await fetch(new URL("mondi", apiBase), { cache: "no-store" });
  if (!response.ok) throw new Error(`Impossibile elencare i Mondi (${response.status}).`);
  return response.json() as Promise<{ mondi: WorldInfo[]; base: string }>;
}

export type PackageInfo = { id: string; nome: string; core: boolean; mappe: number };

/** Elenca i pacchetti disponibili (del Mondo base, per la creazione). */
export async function listPackages(apiBase: URL, world?: string): Promise<PackageInfo[]> {
  const url = new URL("pacchetti", apiBase);
  if (world) url.searchParams.set("mondo", world);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Impossibile elencare i pacchetti (${response.status}).`);
  return (await response.json() as { pacchetti: PackageInfo[] }).pacchetti;
}

/** Crea un nuovo Mondo con il nome e i pacchetti scelti; ritorna l'id assegnato. */
export async function createWorld(apiBase: URL, nome: string, pacchetti: string[]): Promise<Pick<WorldInfo, "id" | "nome">> {
  const response = await fetch(new URL("mondi", apiBase), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nome, pacchetti }),
  });
  const data = await response.json().catch(() => ({})) as Pick<WorldInfo, "id" | "nome"> & { errore?: string };
  if (!response.ok) throw new Error(data.errore ?? `Errore ${response.status}`);
  return data;
}
