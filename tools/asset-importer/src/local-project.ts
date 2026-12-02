import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { id } from "@poketrole/map-format";
import { layoutsFile, PackageReader, sourcePackage, validate } from "./source.ts";

const selectionFile = fileURLToPath(new URL("../../../local-data/project.json", import.meta.url));
const groupsFile = "data/maps/map_groups.json";
const nativeLayouts = "data/layouts/layouts.json";
const descriptor = "poketrole.json";
const selection = z.object({ source: z.string().min(1) });
const mapIds = z.array(id);
const mapGroups = z.object({ group_order: mapIds.min(1) }).catchall(z.unknown());

export async function registerLocalProject(path: string, destination = selectionFile) {
  const source = await realpath(path).catch(() => {
    throw new Error(`Cartella del progetto illeggibile (${resolve(path)}).`);
  });
  if (!(await stat(source)).isDirectory()) throw new Error(`Indica una cartella di progetto (${source}).`);

  const reader = new PackageReader(source);
  const hasDescriptor = await stat(resolve(source, descriptor)).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  let mapCount: number;
  let groupCount: number | undefined;
  let layoutPath = nativeLayouts;
  if (hasDescriptor) {
    const config = await reader.json(descriptor, sourcePackage);
    layoutPath = config.layouts;
    mapCount = config.maps.length;
  } else {
    const groups = await reader.json(groupsFile, mapGroups);
    groupCount = groups.group_order.length;
    mapCount = groups.group_order.reduce((total, key) =>
      total + validate(mapIds, groups[key], `${groupsFile}:${key}`).length, 0);
  }
  const layoutCount = (await reader.json(layoutPath, layoutsFile)).layouts.length;
  const project = { source, mapCount, groupCount, layoutCount };

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(project, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, destination);
  } finally {
    await unlink(temporary).catch(() => {});
  }
  return { ...project, hasDescriptor };
}

export async function selectedLocalProject(path = selectionFile) {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("Seleziona un progetto con npm run import:project -- <cartella>.");
    }
    throw error;
  }
  return validate(selection, JSON.parse(contents), path).source;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path || process.argv.length !== 3) {
    console.error("Uso: npm run import:project -- <cartella del progetto Porymap>");
    process.exitCode = 2;
  } else {
    try {
      const { source, mapCount, groupCount, layoutCount, hasDescriptor } = await registerLocalProject(path);
      console.log(`Progetto collegato: ${source}`);
      console.log(`${mapCount} mappe, ${layoutCount} layout${groupCount === undefined ? "" : `, ${groupCount} gruppi`}.`);
      if (!hasDescriptor) console.log("L’avvio del motore nativo richiede poketrole.json nella cartella del progetto.");
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
