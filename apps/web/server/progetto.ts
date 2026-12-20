import { copyFile, cp, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { createWorld, listPackages } from "./mondi.ts";

/** Estensioni che l'editor può leggere e scrivere nella cartella del progetto. */
const WRITABLE = new Set([".tmj", ".tsj", ".json", ".png"]);
/** Estensioni che la gestione risorse può spostare o eliminare. */
const MOVABLE = new Set([".tsj", ".png"]);
const TYPES: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".tmj": "application/json; charset=utf-8",
  ".tsj": "application/json; charset=utf-8",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PROJECT = resolve(HERE, "../../../assets/borgo-limelume");
export const DEFAULT_LIBRARY = resolve(HERE, "../../../gba-source");
/** Radice del repository PoketRole: è la cartella in cui lavora «Chiedi all'AI». */
export const REPOSITORY = resolve(HERE, "../../..");

/** Collegamento con lo strumento locale Chiedi-AI (chat con Claude o ChatGPT). */
export type AiOptions = { repository: string; sketches: string };

/** Percorso assoluto con `/`, come lo leggono i motori AI e Chiedi-AI. */
const slashes = (path: string) => path.replace(/\\/g, "/");

/** Restituisce il percorso assoluto di `path` se resta dentro `root`. */
function inside(root: string, path: string) {
  const target = resolve(root, path.replace(/^\/+/, ""));
  const rel = relative(root, target);
  if (!rel || rel.startsWith("..") || rel.includes(`..${sep}`) || resolve(rel) === rel) return undefined;
  return target;
}

async function body(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) throw new Error("Contenuto troppo grande.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function send(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(data));
}

async function listFiles(root: string, folder = ""): Promise<string[]> {
  const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => []);
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(root, path));
    else files.push(path);
  }
  return files;
}

const exists = (path: string) => stat(path).then(() => true, () => false);
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/** Id valido per un Mondo (cartella sotto `assets/`): solo minuscole, cifre e trattini. */
const WORLD_ID = /^[a-z0-9-]+$/;

/** Elenca i Mondi: le cartelle di `assetsDir` che contengono un `gioco.json`. */
async function listWorlds(assetsDir: string, baseId: string) {
  const entries = await readdir(assetsDir, { withFileTypes: true }).catch(() => []);
  const worlds: { id: string; nome: string; base: boolean; mappe: number; anteprima: boolean }[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !WORLD_ID.test(entry.name)) continue;
    const root = join(assetsDir, entry.name);
    const text = await readFile(join(root, "gioco.json"), "utf8").catch(() => undefined);
    if (!text) continue;
    let nome = entry.name;
    let mappe = 0;
    try {
      const data = JSON.parse(text) as { nome?: string; mappe?: string[] };
      nome = String(data.nome ?? entry.name);
      if (Array.isArray(data.mappe)) mappe = data.mappe.length;
    } catch { /* nome di ripiego */ }
    worlds.push({ id: entry.name, nome, base: entry.name === baseId, mappe, anteprima: await exists(join(root, "anteprima-mappa.png")) });
  }
  worlds.sort((a, b) => (a.base === b.base ? a.nome.localeCompare(b.nome) : a.base ? -1 : 1));
  return worlds;
}

async function serveFile(root: string, prefix: string, request: IncomingMessage, response: ServerResponse, pathname: string) {
  const path = inside(root, decodeURIComponent(pathname.slice(prefix.length)));
  if (!path) return send(response, 403, { errore: "Percorso non consentito." });
  const data = await readFile(path).catch(() => undefined);
  if (!data) return send(response, 404, { errore: "File non trovato." });
  response.statusCode = 200;
  response.setHeader("Content-Type", TYPES[extname(path).toLowerCase()] ?? "application/octet-stream");
  response.setHeader("Cache-Control", "no-store");
  response.end(request.method === "HEAD" ? undefined : data);
}

/** Dimensioni dei PNG della libreria lette da `indice.csv` (percorso → [larghezza, altezza]). */
async function libraryIndex(root: string) {
  const sizes = new Map<string, [number, number]>();
  const text = await readFile(join(root, "indice.csv"), "utf8").catch(() => "");
  for (const line of text.split(/\r?\n/).slice(1)) {
    const [, path, width, height] = line.split(",");
    if (path && width && height) sizes.set(path, [Number(width), Number(height)]);
  }
  return sizes;
}

/**
 * Middleware che espone la cartella del progetto e la libreria di grafica:
 * - `GET /progetto/<file>` legge un file del progetto;
 * - `GET /api/file-list` elenca i file del progetto;
 * - `PUT /api/file?path=<file>` scrive un file .tmj/.tsj/.json/.png, con copia di sicurezza;
 * - `DELETE /api/file?path=<file>` sposta un .png/.tsj nel cestino di `local-data/backup`;
 * - `POST /api/sposta?da=<file>&a=<file>` rinomina o sposta un .png/.tsj;
 * - `GET /libreria/<file>` e `GET /api/libreria` leggono la libreria (sola lettura);
 * - `POST /api/importa?da=<libreria>&a=<progetto>` copia un PNG dalla libreria al progetto;
 * - `GET /api/ai` dice alle pagine dove lavora «Chiedi all'AI» e su che porta risponde;
 * - `POST /api/schizzo?nome=<testo>` salva il disegno dello studio AI in `local-data/schizzi-ai`.
 */
export function projectMiddleware(projectRoot: string, backupRoot?: string, libraryRoot?: string, ai?: AiOptions) {
  const baseRoot = resolve(projectRoot);
  /** Cartella che contiene tutti i Mondi (di solito `assets/`). */
  const assetsDir = dirname(baseRoot);
  const baseId = basename(baseRoot);
  const library = libraryRoot ? resolve(libraryRoot) : undefined;

  /** Radice del Mondo richiesto (`?mondo=<id>`); in mancanza, il Mondo base. */
  function worldRoot(url: URL) {
    const mondo = url.searchParams.get("mondo");
    if (mondo && WORLD_ID.test(mondo) && inside(assetsDir, mondo)) return join(assetsDir, mondo);
    return baseRoot;
  }

  async function backup(relativePath: string, path: string, folder = "") {
    if (!backupRoot || !await exists(path)) return;
    const target = join(backupRoot, folder, `${relativePath.replace(/[\\/]/g, "__")}.${stamp()}.bak`);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(path, target).catch(() => undefined);
  }

  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    const root = worldRoot(url);
    try {
      if (url.pathname === "/api/mondi" && method === "GET") {
        return send(response, 200, { mondi: await listWorlds(assetsDir, baseId), base: baseId });
      }
      if (url.pathname === "/api/pacchetti" && method === "GET") {
        return send(response, 200, { pacchetti: await listPackages(root) });
      }
      if (url.pathname === "/api/mondi" && method === "POST") {
        const payload = JSON.parse((await body(request)).toString("utf8") || "{}") as { nome?: string; pacchetti?: string[] };
        try {
          const world = await createWorld(assetsDir, baseRoot, String(payload.nome ?? ""),
            Array.isArray(payload.pacchetti) ? payload.pacchetti.map(String) : []);
          return send(response, 200, { ok: true, ...world });
        } catch (error) {
          return send(response, 400, { errore: error instanceof Error ? error.message : String(error) });
        }
      }
      if (url.pathname.startsWith("/progetto/") && (method === "GET" || method === "HEAD")) {
        return await serveFile(root, "/progetto/", request, response, url.pathname);
      }
      if (url.pathname.startsWith("/libreria/") && (method === "GET" || method === "HEAD")) {
        if (!library) return send(response, 404, { errore: "Nessuna libreria configurata." });
        return await serveFile(library, "/libreria/", request, response, url.pathname);
      }
      if (url.pathname === "/api/file-list" && method === "GET") {
        return send(response, 200, { radice: root, file: (await listFiles(root)).sort() });
      }
      if (url.pathname === "/api/libreria" && method === "GET") {
        if (!library || !await exists(library)) return send(response, 200, { radice: library ?? "", file: [] });
        const sizes = await libraryIndex(library);
        const file = (await listFiles(library))
          .filter((path) => path.toLowerCase().endsWith(".png"))
          .sort()
          .map((path) => ({ percorso: path, larghezza: sizes.get(path)?.[0], altezza: sizes.get(path)?.[1] }));
        return send(response, 200, { radice: library, file });
      }
      if (url.pathname === "/api/file" && (method === "PUT" || method === "POST")) {
        const relativePath = url.searchParams.get("path") ?? "";
        const path = inside(root, relativePath);
        const extension = extname(path ?? "").toLowerCase();
        if (!path || !WRITABLE.has(extension)) {
          return send(response, 403, { errore: "Si possono salvare solo file .tmj, .tsj, .json e .png del progetto." });
        }
        const data = await body(request);
        if (extension === ".png") {
          if (!data.subarray(0, 8).equals(PNG_SIGNATURE)) return send(response, 400, { errore: "Il file non è un PNG valido." });
          if (url.searchParams.get("sovrascrivi") !== "1" && await exists(path)) {
            return send(response, 409, { errore: `Esiste già ${relativePath}.` });
          }
        } else {
          try {
            JSON.parse(data.toString("utf8"));
          } catch {
            return send(response, 400, { errore: "Il contenuto non è JSON valido." });
          }
        }
        await mkdir(dirname(path), { recursive: true });
        await backup(relativePath, path);
        const temporary = `${path}.${process.pid}.tmp`;
        await writeFile(temporary, data);
        await rename(temporary, path);
        return send(response, 200, { ok: true, path: relativePath });
      }
      if (url.pathname === "/api/file" && method === "DELETE") {
        const relativePath = url.searchParams.get("path") ?? "";
        const path = inside(root, relativePath);
        if (!path || !MOVABLE.has(extname(path).toLowerCase())) {
          return send(response, 403, { errore: "Si possono eliminare solo immagini .png e tileset .tsj." });
        }
        if (!await exists(path)) return send(response, 404, { errore: "File non trovato." });
        if (!backupRoot) return send(response, 403, { errore: "Cestino non configurato: eliminazione non consentita." });
        await backup(relativePath, path, "eliminati");
        await unlink(path);
        return send(response, 200, { ok: true, path: relativePath });
      }
      if (url.pathname === "/api/sposta" && method === "POST") {
        const from = url.searchParams.get("da") ?? "";
        const to = url.searchParams.get("a") ?? "";
        const source = inside(root, from);
        const target = inside(root, to);
        if (!source || !target || !MOVABLE.has(extname(source).toLowerCase()) || extname(source).toLowerCase() !== extname(target).toLowerCase()) {
          return send(response, 403, { errore: "Spostamento non consentito: stessa estensione (.png o .tsj) e dentro il progetto." });
        }
        if (!await exists(source)) return send(response, 404, { errore: "File non trovato." });
        if (await exists(target)) return send(response, 409, { errore: `Esiste già ${to}.` });
        await mkdir(dirname(target), { recursive: true });
        await rename(source, target);
        return send(response, 200, { ok: true, path: to });
      }
      if (url.pathname === "/api/ai" && method === "GET") {
        return send(response, 200, {
          attivo: Boolean(ai) && process.env.CHIEDI_AI !== "0",
          porta: Number(process.env.CHIEDI_AI_PORT) || 5199,
          cartella: ai ? slashes(ai.repository) : "",
          progetto: slashes(root),
          schizzi: ai ? slashes(ai.sketches) : "",
        });
      }
      if (url.pathname === "/api/schizzo" && method === "POST") {
        if (!ai) return send(response, 404, { errore: "Studio AI non configurato." });
        const data = await body(request);
        if (!data.subarray(0, 8).equals(PNG_SIGNATURE)) return send(response, 400, { errore: "Il disegno non è un PNG valido." });
        const name = (url.searchParams.get("nome") ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
        const path = join(ai.sketches, `${stamp()}${name ? `-${name}` : ""}.png`);
        await mkdir(ai.sketches, { recursive: true });
        await writeFile(path, data);
        return send(response, 200, { ok: true, percorso: slashes(path) });
      }
      if (url.pathname === "/api/importa" && method === "POST") {
        if (!library) return send(response, 404, { errore: "Nessuna libreria configurata." });
        const from = url.searchParams.get("da") ?? "";
        const to = url.searchParams.get("a") ?? "";
        const source = inside(library, from);
        const target = inside(root, to);
        if (!source || !target || extname(source).toLowerCase() !== ".png" || extname(target).toLowerCase() !== ".png") {
          return send(response, 403, { errore: "Si possono importare solo PNG dentro il progetto." });
        }
        if (!await exists(source)) return send(response, 404, { errore: "File della libreria non trovato." });
        if (await exists(target)) return send(response, 409, { errore: `Esiste già ${to}.` });
        await mkdir(dirname(target), { recursive: true });
        await cp(source, target);
        return send(response, 200, { ok: true, path: to });
      }
    } catch (error) {
      return send(response, 500, { errore: error instanceof Error ? error.message : String(error) });
    }
    next();
  };
}

export function projectPlugin(
  projectRoot = process.env.POKETROLE_PROJECT ?? DEFAULT_PROJECT,
  libraryRoot = process.env.POKETROLE_LIBRARY ?? DEFAULT_LIBRARY,
): Plugin {
  const backups = resolve(REPOSITORY, "local-data/backup");
  const ai: AiOptions = { repository: REPOSITORY, sketches: resolve(REPOSITORY, "local-data/schizzi-ai") };
  return {
    name: "poketrole-progetto",
    configureServer(server) {
      server.middlewares.use(projectMiddleware(projectRoot, backups, libraryRoot, ai));
    },
    configurePreviewServer(server) {
      server.middlewares.use(projectMiddleware(projectRoot, backups, libraryRoot, ai));
    },
  };
}
