/**
 * Gestione dei Mondi lato server: elenco dei pacchetti di un Mondo e creazione di un
 * nuovo Mondo self-contained a partire dai pacchetti scelti.
 *
 * Un Mondo è una cartella sotto `assets/`. Ogni Mondo contiene i propri pacchetti
 * (`pacchetti/<id>/`), le proprie mappe (`tiled/…`) e il suo `gioco.json` (il database).
 * Le voci del database portano `"pacchetto": "<id>"`; quelle senza tag sono il pacchetto
 * «core» (disegnato a mano, con tipi, mosse base e il motore), che va sempre incluso.
 */
import { cp, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const exists = (path: string) => stat(path).then(() => true, () => false);

type AnyRecord = Record<string, { pacchetto?: string; camminata?: boolean; immagine?: string }>;
type Gioco = {
  nome: string;
  mappe: string[];
  inizio: { mappa: string; spawn: string; direzione?: string };
  giocatore: { sprite: string; corsa?: string; lotta?: string } & Record<string, unknown>;
  transizioni?: string[];
  sprite: AnyRecord;
  specie: AnyRecord;
  mosse: AnyRecord;
  oggetti: AnyRecord;
  animazioni?: AnyRecord;
  sfondi?: AnyRecord;
} & Record<string, unknown>;

/** Sezioni del database filtrate per pacchetto. */
const FILTERED = ["sprite", "specie", "mosse", "oggetti", "animazioni", "sfondi"] as const;

/** Trasforma un nome in un id di cartella: minuscole, trattini, solo lettere e cifre. */
export function slugify(nome: string) {
  return nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

/** Id delle mappe di primo livello (`tiled/*.tmj`): sono le mappe del pacchetto core. */
async function rootMaps(root: string) {
  const entries = await readdir(join(root, "tiled"), { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".tmj")).map((e) => `tiled/${e.name}`);
}

/** Mappe di un pacchetto non-core (`tiled/<id>/**.tmj`). */
async function packageMaps(root: string, id: string): Promise<string[]> {
  const base = join(root, "tiled", id);
  const walk = async (rel: string): Promise<string[]> => {
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    const out: string[] = [];
    for (const entry of entries) {
      const next = `${rel}/${entry.name}`;
      if (entry.isDirectory()) out.push(...await walk(next));
      else if (entry.name.toLowerCase().endsWith(".tmj")) out.push(next);
    }
    return out;
  };
  return (await exists(base)) ? walk(`tiled/${id}`) : [];
}

/** Legge il `gioco.json` di un Mondo e deduce quali pacchetti sono «core» (senza tag). */
async function readGioco(root: string) {
  const data = JSON.parse(await readFile(join(root, "gioco.json"), "utf8")) as Gioco;
  const tagged = new Set<string>();
  for (const section of FILTERED)
    for (const value of Object.values(data[section] ?? {})) if (value.pacchetto) tagged.add(value.pacchetto);
  return { data, tagged };
}

/** Elenca i pacchetti di un Mondo con nome, ruolo core e se porta mappe. */
export async function listPackages(root: string) {
  const dirs = await readdir(join(root, "pacchetti"), { withFileTypes: true }).catch(() => []);
  const { tagged } = await readGioco(root).catch(() => ({ tagged: new Set<string>() }));
  const packages: { id: string; nome: string; core: boolean; mappe: number }[] = [];
  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    const text = await readFile(join(root, "pacchetti", dir.name, "pacchetto.json"), "utf8").catch(() => undefined);
    if (!text) continue;
    let nome = dir.name;
    try { nome = String((JSON.parse(text) as { nome?: string }).nome ?? dir.name); } catch { /* ripiego */ }
    const core = !tagged.has(dir.name);
    const mappe = core ? (await rootMaps(root)).length : (await packageMaps(root, dir.name)).length;
    packages.push({ id: dir.name, nome, core, mappe });
  }
  packages.sort((a, b) => (a.core === b.core ? a.nome.localeCompare(b.nome) : a.core ? -1 : 1));
  return packages;
}

/** Tiene una voce del database se è core (senza tag) o del pacchetto scelto. */
const keep = (value: { pacchetto?: string }, chosen: Set<string>) => !value.pacchetto || chosen.has(value.pacchetto);

/**
 * Crea un nuovo Mondo `assets/<id>/` copiando i pacchetti scelti dal Mondo sorgente e
 * filtrando il database. Il pacchetto core è sempre incluso. Non tocca il Mondo sorgente.
 */
export async function createWorld(assetsDir: string, sourceRoot: string, nome: string, pacchetti: string[]) {
  const trimmed = nome.trim();
  if (!trimmed) throw new Error("Serve un nome per il Mondo.");
  const id = slugify(trimmed);
  if (!id) throw new Error("Il nome deve contenere lettere o cifre.");
  const target = join(assetsDir, id);
  if (await exists(target)) throw new Error(`Esiste già un Mondo «${id}».`);

  const all = await listPackages(sourceRoot);
  const coreIds = all.filter((p) => p.core).map((p) => p.id);
  const known = new Set(all.map((p) => p.id));
  const chosen = new Set<string>([...coreIds, ...pacchetti.filter((p) => known.has(p))]);

  const { data } = await readGioco(sourceRoot);

  // Database filtrato per pacchetto.
  const out: Gioco = { ...data, nome: trimmed };
  for (const section of FILTERED) {
    const source = data[section];
    if (!source) continue;
    out[section] = Object.fromEntries(Object.entries(source).filter(([, value]) => keep(value, chosen)));
  }
  const unchosen = all.map((p) => p.id).filter((p) => !chosen.has(p));
  out.transizioni = (data.transizioni ?? []).filter((path) => !unchosen.some((p) => path.includes(`pacchetti/${p}/`)));

  // Mappe: le radici (core) più quelle dei pacchetti scelti.
  const maps: string[] = [...(chosen.size ? await rootMaps(sourceRoot) : [])];
  for (const pkg of chosen) if (!coreIds.includes(pkg)) maps.push(...await packageMaps(sourceRoot, pkg));
  out.mappe = maps;
  const ids = maps.map((path) => basename(path).replace(/\.tmj$/i, ""));

  // Giocatore: se lo sprite scelto manca, ripiega su uno sprite con camminata disponibile.
  const sprites = out.sprite ?? {};
  const giocatore = { ...data.giocatore };
  if (!sprites[giocatore.sprite]) {
    const fallback = Object.keys(sprites).find((key) => sprites[key]?.camminata) ?? Object.keys(sprites)[0] ?? "";
    giocatore.sprite = fallback;
  }
  if (giocatore.corsa && !sprites[giocatore.corsa]) delete giocatore.corsa;
  if (giocatore.lotta && !sprites[giocatore.lotta]) delete giocatore.lotta;
  out.giocatore = giocatore;

  // Partenza: tiene quella del sorgente se la mappa c'è, altrimenti la prima mappa.
  if (!ids.includes(data.inizio.mappa)) out.inizio = { mappa: ids[0] ?? "", spawn: "", direzione: data.inizio.direzione };

  // Copia dei file: pacchetti scelti, mappe e immagini di anteprima.
  await mkdir(join(target, "tiled"), { recursive: true });
  for (const pkg of chosen) {
    const from = join(sourceRoot, "pacchetti", pkg);
    if (await exists(from)) await cp(from, join(target, "pacchetti", pkg), { recursive: true });
  }
  for (const path of maps) {
    const from = join(sourceRoot, path);
    if (await exists(from)) await cp(from, join(target, path), { recursive: true });
  }
  // Tileset condivisi eventualmente a `tiled/*.tsj`.
  for (const entry of await readdir(join(sourceRoot, "tiled"), { withFileTypes: true }).catch(() => []))
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".tsj"))
      await cp(join(sourceRoot, "tiled", entry.name), join(target, "tiled", entry.name));
  for (const image of ["anteprima-mappa.png", "anteprima-sprite.png"])
    if (await exists(join(sourceRoot, image))) await cp(join(sourceRoot, image), join(target, image));

  await writeFile(join(target, "gioco.json"), `${JSON.stringify(out, null, 2)}\n`, "utf8");
  return { id, nome: trimmed };
}
