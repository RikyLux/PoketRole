import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { convertPackage, ImportError } from "../../tools/asset-importer/src/import.ts";
import { selectedLocalProject } from "../../tools/asset-importer/src/local-project.ts";

const root = new URL("./", import.meta.url);

export async function serveGame(source: string, port = 4173) {
  await access(new URL("dist/index.html", root)).catch(() => {
    throw new Error("Esegui prima npm run build dalla cartella di PoketRole.");
  });
  const { files, diagnostics } = await convertPackage(source);
  for (const { path, message } of diagnostics) console.warn(`${path}: ${message}`);

  return preview({
    root: fileURLToPath(root),
    preview: { host: "127.0.0.1", port },
    plugins: [{
      name: "poketrole-local-game",
      configurePreviewServer(server) {
        server.middlewares.use("/game", (request, response) => {
          const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname.slice(1);
          const file = files.get(path);
          if (file === undefined) {
            response.statusCode = 404;
            response.end();
            return;
          }
          response.setHeader("Content-Type", typeof file === "string" ? "application/json" : "image/png");
          response.setHeader("Cache-Control", "no-store");
          response.end(file);
        });
      },
    }],
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source] = process.argv.slice(2);
  if (process.argv.length > 3) {
    console.error("Uso: npm run play [-- <cartella con poketrole.json>]");
    process.exitCode = 2;
  } else {
    try {
      (await serveGame(source ?? await selectedLocalProject())).printUrls();
    } catch (error) {
      if (error instanceof ImportError) {
        for (const { path, message } of error.diagnostics) console.error(`${path}: ${message}`);
      } else {
        console.error(error instanceof Error ? error.message : String(error));
      }
      process.exitCode = 1;
    }
  }
}
