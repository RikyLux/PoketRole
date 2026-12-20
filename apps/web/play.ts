import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { DEFAULT_PROJECT, projectPlugin } from "./server/progetto.ts";

const root = new URL("./", import.meta.url);

/** Avvia il gioco e l'editor compilati, servendo la cartella del progetto indicata. */
export async function serveGame(source: string = DEFAULT_PROJECT, port = 5181) {
  await access(new URL("dist/index.html", root)).catch(() => {
    throw new Error("Esegui prima npm run build dalla cartella di PoketRole.");
  });
  const project = resolve(source);
  await access(resolve(project, "gioco.json")).catch(() => {
    throw new Error(`Nella cartella ${project} manca gioco.json.`);
  });
  return preview({
    root: fileURLToPath(root),
    configFile: false,
    base: "./",
    preview: { host: "127.0.0.1", port, strictPort: true },
    plugins: [projectPlugin(project)],
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source] = process.argv.slice(2);
  try {
    const server = await serveGame(source ?? DEFAULT_PROJECT);
    server.printUrls();
    console.log("  Editor: aggiungi /editor.html all'indirizzo.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
