import { mkdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { convertPackage, ImportError } from "./import.ts";

async function main(args: string[]) {
  if (args.length !== 2) {
    console.error("Uso: npm run import:assets -- <cartella-sorgente> <nuova-cartella-destinazione>");
    process.exitCode = 2;
    return;
  }
  const [source, target] = args;
  const { files, diagnostics, manifest } = await convertPackage(source);
  const directory = resolve(target);
  await mkdir(dirname(directory), { recursive: true });
  await mkdir(directory);

  const written: string[] = [];
  const folders = new Set<string>();
  try {
    for (const [file, contents] of files) {
      const location = join(directory, file);
      const parent = dirname(location);
      if (parent !== directory && !folders.has(parent)) {
        await mkdir(parent);
        folders.add(parent);
      }
      written.push(location);
      await writeFile(location, contents, { flag: "wx" });
    }
  } catch (error) {
    await Promise.allSettled(written.map((file) => unlink(file)));
    await Promise.allSettled([...folders].map((folder) => rmdir(folder)));
    await rmdir(directory).catch(() => undefined);
    throw error;
  }
  console.log(JSON.stringify({ output: directory, package: manifest.id, maps: manifest.maps.length, diagnostics }, null, 2));
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const diagnostics = error instanceof ImportError
    ? error.diagnostics
    : [{ severity: "error", message: error instanceof Error ? error.message : String(error) }];
  console.error(JSON.stringify({ diagnostics }, null, 2));
  process.exitCode = 1;
});
