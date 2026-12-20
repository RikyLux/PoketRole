import { createWorld, listPackages, listWorlds, setActiveWorld, withWorld, type PackageInfo, type WorldInfo } from "../shared/mondo.ts";

const API = new URL("api/", document.baseURI);

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

function worldUrl(id: string, page = "index.html") {
  const url = new URL(page, document.baseURI);
  url.searchParams.set("mondo", id);
  return url;
}

function mapCount(count: number) {
  return count === 1 ? "1 mappa" : `${count} mappe`;
}

function addWorldCover(cover: HTMLElement, world: WorldInfo, lazy = false) {
  if (!world.anteprima) return;
  const image = new Image();
  image.alt = "";
  image.decoding = "async";
  if (lazy) image.loading = "lazy";
  image.addEventListener("error", () => image.remove(), { once: true });
  image.src = worldUrl(world.id, "progetto/anteprima-mappa.png").href;
  cover.append(image);
}

function worldCard(world: WorldInfo) {
  const card = document.createElement("a");
  card.className = "mondo-card";
  card.href = worldUrl(world.id).href;

  const cover = document.createElement("div");
  cover.className = "world-cover mondo-cover";
  cover.setAttribute("aria-hidden", "true");
  addWorldCover(cover, world, true);

  const info = document.createElement("div");
  info.className = "mondo-card-info";
  const title = document.createElement("h2");
  title.textContent = world.nome;
  const details = document.createElement("p");
  details.textContent = world.base ? `${mapCount(world.mappe)} · Mondo base` : mapCount(world.mappe);
  const arrow = document.createElement("span");
  arrow.className = "mondo-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";

  info.append(title, details, arrow);
  card.append(cover, info);
  return card;
}

function packageLabel(pkg: PackageInfo) {
  const label = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = pkg.nome;
  const details = document.createElement("small");
  const content = pkg.mappe ? mapCount(pkg.mappe) : "Solo grafica";
  details.textContent = pkg.core ? `Base · ${content}` : content;
  label.append(name, details);
  return label;
}

function setupWorldCreation() {
  const create = document.querySelector<HTMLButtonElement>("#mondi-crea")!;
  const dialog = document.querySelector<HTMLDialogElement>("#crea-mondo")!;
  const form = document.querySelector<HTMLFormElement>("#crea-form")!;
  const list = document.querySelector("#crea-pacchetti")!;
  const status = document.querySelector<HTMLElement>("#crea-stato")!;
  const confirm = document.querySelector<HTMLButtonElement>("#crea-conferma")!;
  const cancel = document.querySelector<HTMLButtonElement>("#crea-annulla")!;
  let submitting = false;
  let request: Promise<PackageInfo[]> | undefined;

  create.addEventListener("click", async () => {
    list.textContent = "Caricamento dei pacchetti…";
    status.hidden = true;
    confirm.disabled = true;
    dialog.showModal();
    const current = listPackages(API);
    request = current;
    try {
      const packages = await current;
      if (!dialog.open || request !== current) return;
      list.replaceChildren(...packages.map((pkg) => {
        const label = document.createElement("label");
        label.className = "crea-pacchetto";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = pkg.id;
        input.checked = true;
        input.disabled = pkg.core;
        label.append(input, packageLabel(pkg));
        return label;
      }));
      if (!packages.length) list.textContent = "Nessun pacchetto disponibile.";
      confirm.disabled = false;
    } catch (error) {
      if (request === current) list.textContent = errorMessage(error);
    }
  });

  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => {
    if (submitting) event.preventDefault();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const nome = String(new FormData(form).get("nome") ?? "").trim();
    if (confirm.disabled || !nome) return;
    const packages = Array.from(list.querySelectorAll<HTMLInputElement>("input:checked"), (input) => input.value);
    submitting = true;
    confirm.disabled = cancel.disabled = true;
    status.hidden = false;
    status.textContent = "Creazione del mondo in corso…";
    try {
      const world = await createWorld(API, nome, packages);
      location.assign(worldUrl(world.id));
    } catch (error) {
      status.textContent = errorMessage(error);
      submitting = false;
      confirm.disabled = cancel.disabled = false;
    }
  });
}

function setupWorldPackages(world: WorldInfo) {
  const details = document.querySelector<HTMLDetailsElement>("#home-pacchetti")!;
  const list = document.querySelector("#home-pacchetti-lista")!;
  let requested = false;
  details.addEventListener("toggle", async () => {
    if (!details.open || requested) return;
    requested = true;
    list.textContent = "Caricamento dei pacchetti…";
    try {
      const packages = await listPackages(API, world.id);
      if (packages.length) list.replaceChildren(...packages.map(packageLabel));
      else list.textContent = "Nessun pacchetto incluso.";
    } catch (error) {
      requested = false;
      list.textContent = errorMessage(error);
    }
  });
}

export function linkCurrentWorld() {
  document.querySelectorAll<HTMLAnchorElement>("[data-world-link]").forEach((link) => {
    link.href = withWorld(new URL(link.href)).href;
  });
}

export function homeStatus(message: string, error = false) {
  const status = document.querySelector<HTMLElement>("#home-stato")!;
  status.textContent = message;
  status.classList.toggle("errore", error);
  status.hidden = !message;
}

export async function showPortal(requestedWorld: string | null, play: (chooseMap: boolean) => Promise<void>) {
  const library = document.querySelector<HTMLElement>("#mondi")!;
  const status = document.querySelector<HTMLElement>("#mondi-stato")!;
  setupWorldCreation();

  let worlds: WorldInfo[];
  try {
    worlds = (await listWorlds(API)).mondi;
  } catch (error) {
    status.textContent = errorMessage(error);
    return;
  }
  const world = worlds.find(({ id }) => id === requestedWorld);
  if (!world) {
    status.hidden = !requestedWorld && worlds.length > 0;
    status.textContent = requestedWorld ? "Mondo non trovato." : "Nessun mondo trovato. Puoi crearne uno con «Nuovo mondo».";
    document.querySelector("#mondi-lista")!.replaceChildren(...worlds.map(worldCard));
    return;
  }

  setActiveWorld(world.id);
  document.title = `${world.nome} · PoketRole`;
  document.querySelector("#home-title")!.textContent = world.nome;
  document.querySelector("#home-numero-mappe")!.textContent = mapCount(world.mappe);
  addWorldCover(document.querySelector<HTMLElement>("#home-cover")!, world);
  setupWorldPackages(world);
  linkCurrentWorld();
  library.hidden = true;
  document.querySelector<HTMLElement>("#home")!.hidden = false;

  const playButton = document.querySelector<HTMLButtonElement>("#home-gioca")!;
  const options = document.querySelector<HTMLButtonElement>("#home-opzioni")!;
  let busy = false;
  const launch = async (chooseMap: boolean) => {
    if (busy) return;
    busy = true;
    playButton.setAttribute("aria-disabled", "true");
    options.setAttribute("aria-disabled", "true");
    homeStatus("Caricamento della partita…");
    try {
      await play(chooseMap);
      homeStatus("");
    } catch (error) {
      homeStatus(`Impossibile avviare la partita. ${errorMessage(error)}`, true);
    } finally {
      busy = false;
      playButton.removeAttribute("aria-disabled");
      options.removeAttribute("aria-disabled");
    }
  };
  if (!world.mappe) {
    playButton.disabled = options.disabled = true;
    homeStatus("Aggiungi una mappa dall’editor per poter giocare.");
  }
  playButton.addEventListener("click", () => void launch(false));
  options.addEventListener("click", () => void launch(true));
}
