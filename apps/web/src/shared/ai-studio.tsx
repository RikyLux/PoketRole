/**
 * Studio AI: descrivi e disegna cosa vuoi (mappa, eventi, sprite, animazione, tile) e
 * «Chiedi all'AI» apre la chat con Claude o ChatGPT già compilata, con il disegno allegato.
 * Il disegno si salva in `local-data/schizzi-ai`; l'AI lo apre dal percorso e scrive i file del progetto.
 * Resta montato anche da chiuso, così il disegno non si perde tra un'apertura e l'altra.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent, type PointerEvent } from "react";
import { aiInfo, aiState, askAI, retryChiediAI, saveSketch, subscribeAI } from "./chiedi-ai.ts";
import mapPrompt from "../../../../docs/PROMPT-MAPPE.md?raw";
import { activeWorld } from "./mondo.ts";
import { PALETTE } from "./schizzo.ts";
import "./ai-studio.css";

export type AiKind = "mappa" | "eventi" | "sprite" | "animazione" | "tile" | "altro";

/** Sfondo su cui disegnare, offerto dalla pagina (per esempio la mappa aperta nell'editor). */
export type AiBackground = { id: string; label: string; draw: () => HTMLCanvasElement | undefined; note: string };

type KindInfo = { label: string; richiesta: string; placeholder: string; size: [number, number]; cell: [number, number]; brush: number; transparent: boolean };

const KINDS: Record<AiKind, KindInfo> = {
  mappa: {
    label: "Mappa", richiesta: "Crea o modifica la mappa", size: [480, 320], cell: [16, 16], brush: 4, transparent: false,
    placeholder: "Es. un borgo fluviale da 26×20 celle. Collega l'ingresso a ovest alla piazza, alle due case e al ponte verso il frutteto. Usa i tileset EM.",
  },
  eventi: {
    label: "Eventi", richiesta: "Aggiungi o modifica gli eventi", size: [480, 320], cell: [16, 16], brush: 4, transparent: false,
    placeholder: "Es. un pescatore sul molo che regala una pozione solo la prima volta; un cartello all'ingresso; un allenatore che ti sfida quando passi davanti.",
  },
  sprite: {
    label: "Sprite", richiesta: "Disegna lo sprite", size: [48, 96], cell: [16, 24], brush: 1, transparent: true,
    placeholder: "Es. una pescatrice anziana con cappello di paglia: foglio da camminata 3×4 da 16×24 px (righe giù, sinistra, destra, su). Registrala in gioco.json come «pescatrice».",
  },
  animazione: {
    label: "Animazione", richiesta: "Crea l'animazione", size: [192, 32], cell: [32, 32], brush: 1, transparent: true,
    placeholder: "Es. un effetto di bolle per una mossa d'acqua: 6 fotogrammi da 32×32, 80 ms ciascuno, senza ciclo.",
  },
  tile: {
    label: "Tile", richiesta: "Disegna i tile", size: [128, 64], cell: [16, 16], brush: 1, transparent: true,
    placeholder: "Es. tile da 16×16 per un molo di legno con pali, bordo d'acqua e acqua animata; aggiungili al tileset limelume.",
  },
  altro: {
    label: "Altro", richiesta: "", size: [480, 320], cell: [16, 16], brush: 3, transparent: false,
    placeholder: "Descrivi cosa vuoi fare nel progetto…",
  },
};
const KIND_ORDER: AiKind[] = ["mappa", "eventi", "sprite", "animazione", "tile", "altro"];

const MEANING = new Map(PALETTE.map((entry) => [entry.color, entry.meaning]));

type Tool = "matita" | "gomma" | "linea" | "rettangolo" | "pieno" | "secchiello" | "testo";
const TOOLS: { id: Tool; label: string; title: string }[] = [
  { id: "matita", label: "✎", title: "Matita (P) — tasto destro: gomma" },
  { id: "gomma", label: "⌫", title: "Gomma (E)" },
  { id: "linea", label: "╱", title: "Linea (L)" },
  { id: "rettangolo", label: "▭", title: "Rettangolo (R)" },
  { id: "pieno", label: "■", title: "Rettangolo pieno (Maiusc+R)" },
  { id: "secchiello", label: "◍", title: "Riempi (F)" },
  { id: "testo", label: "T", title: "Scritta (T): un'etichetta per spiegare una zona" },
];
const TOOL_KEYS: Record<string, Tool> = { p: "matita", b: "matita", e: "gomma", l: "linea", r: "rettangolo", R: "pieno", f: "secchiello", t: "testo" };
const MAX_SIZE = 2048;

type Point = { x: number; y: number };

function useAiState() {
  return useSyncExternalStore(subscribeAI, aiState);
}

function blankCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function linePoints(from: Point, to: Point) {
  const points: Point[] = [];
  let { x, y } = from;
  const dx = Math.abs(to.x - x);
  const dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    points.push({ x, y });
    if (x === to.x && y === to.y) return points;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

function floodFill(context: CanvasRenderingContext2D, start: Point, color: string) {
  const { width, height } = context.canvas;
  const image = context.getImageData(0, 0, width, height);
  const data = new Uint32Array(image.data.buffer);
  const probe = blankCanvas(1, 1).getContext("2d")!;
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const fill = new Uint32Array(probe.getImageData(0, 0, 1, 1).data.buffer)[0]!;
  const target = data[start.y * width + start.x]!;
  if (target === fill) return;
  const stack = [start.y * width + start.x];
  while (stack.length) {
    const index = stack.pop()!;
    if (data[index] !== target) continue;
    data[index] = fill;
    const x = index % width;
    if (x > 0) stack.push(index - 1);
    if (x < width - 1) stack.push(index + 1);
    if (index >= width) stack.push(index - width);
    if (index < width * (height - 1)) stack.push(index + width);
  }
  context.putImageData(image, 0, 0);
}

const slug = (text: string) => text.split(/\s+/).slice(0, 5).join(" ");

/** Richiesta al generatore di mappe della pagina: i pixel da leggere e dove mettere il risultato. */
export type MapGenerationRequest = { pixels: ImageData; cell: [number, number]; target: "nuova" | "aperta"; id: string; name: string };

const mapId = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 4).join("-");
const mapName = (id: string) => id.split("-").filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");

export function AiStudio({ open, app, kind: initialKind = "mappa", backgrounds = [], context, beforeSend, onGenerateMap, onClose }: {
  open: boolean;
  /** Nome della pagina per Chiedi-AI (es. «PoketRole · Editor»). */
  app: string;
  kind?: AiKind;
  backgrounds?: AiBackground[];
  /** Righe sul punto dell'app in cui si trova l'utente: mappa aperta, selezione… */
  context: () => string;
  /** Prima di inviare (per esempio: salvare le modifiche, perché l'AI legge e scrive i file sul disco). */
  beforeSend?: () => Promise<boolean>;
  /** Se la pagina lo offre, «Genera mappa» trasforma subito il disegno in tile, senza chat. */
  onGenerateMap?: (request: MapGenerationRequest) => { ok: boolean; message: string };
  onClose: () => void;
}) {
  const ai = useAiState();
  const [kind, setKind] = useState<AiKind>(initialKind);
  const [text, setText] = useState("");
  const [size, setSize] = useState<[number, number]>(KINDS[initialKind].size);
  const [cell, setCell] = useState<[number, number]>(KINDS[initialKind].cell);
  const [grid, setGrid] = useState(true);
  const [tool, setTool] = useState<Tool>("matita");
  const [color, setColor] = useState(PALETTE[0]!.color);
  const [brush, setBrush] = useState(KINDS[initialKind].brush);
  const [background, setBackground] = useState("vuoto");
  /** Immagine data dalla pagina (la mappa) e immagine incollata o caricata dall'utente. */
  const [fromPage, setFromPage] = useState<HTMLCanvasElement>();
  const [pasted, setPasted] = useState<HTMLCanvasElement>();
  const [attach, setAttach] = useState(true);
  const [newChat, setNewChat] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [drawn, setDrawn] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [newMapId, setNewMapId] = useState("");

  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const backCanvas = useRef<HTMLCanvasElement>(null);
  const drawCanvas = useRef<HTMLCanvasElement>(null);
  const overCanvas = useRef<HTMLCanvasElement>(null);
  const undo = useRef<ImageData[]>([]);
  const stroke = useRef<{ start: Point; last: Point; erase: boolean } | undefined>(undefined);
  const hover = useRef<Point | undefined>(undefined);

  const info = KINDS[kind];
  const [width, height] = size;
  const chosen = backgrounds.find((item) => item.id === background);
  const picture = background === "immagine" ? pasted : chosen ? fromPage : undefined;

  // Le tele si dimensionano a mano: riassegnare width a un canvas lo svuota, anche con lo stesso valore.
  useLayoutEffect(() => {
    for (const canvas of [backCanvas.current, drawCanvas.current]) {
      if (!canvas) continue;
      canvas.width = width;
      canvas.height = height;
    }
  }, []);

  useEffect(() => {
    if (open) root.current?.focus();
  }, [open]);

  // — sfondo: vuoto, immagine incollata o mappa offerta dalla pagina (che fissa anche le dimensioni)
  useEffect(() => {
    if (!open) return;
    if (chosen) {
      const source = chosen.draw();
      if (source) {
        setFromPage(source);
        if (source.width !== width || source.height !== height) resize(source.width, source.height);
      }
    }
  }, [background, open]);

  useLayoutEffect(() => {
    const back = backCanvas.current?.getContext("2d");
    if (!back) return;
    back.clearRect(0, 0, width, height);
    if (picture) {
      back.imageSmoothingEnabled = false;
      back.drawImage(picture, 0, 0);
    }
  }, [picture, background, width, height]);

  // — ingrandimento: intero quando possibile, per vedere i pixel netti
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element || !open) return;
    const fit = () => {
      const scale = Math.min((element.clientWidth - 16) / width, (element.clientHeight - 16) / height);
      setZoom(scale >= 1 ? Math.max(1, Math.floor(scale)) : Math.max(0.1, scale));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height, open]);

  useLayoutEffect(() => drawOverlay(), [zoom, grid, cell, width, height, tool, brush, color]);

  function drawContext() {
    return drawCanvas.current!.getContext("2d", { willReadFrequently: true })!;
  }

  function resize(nextWidth: number, nextHeight: number) {
    const w = Math.max(1, Math.min(MAX_SIZE, Math.round(nextWidth) || 1));
    const h = Math.max(1, Math.min(MAX_SIZE, Math.round(nextHeight) || 1));
    const canvas = drawCanvas.current;
    if (canvas) {
      const copy = blankCanvas(canvas.width, canvas.height);
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d")!.drawImage(copy, 0, 0);
    }
    if (backCanvas.current) {
      backCanvas.current.width = w;
      backCanvas.current.height = h;
    }
    undo.current = [];
    setSize([w, h]);
  }

  function chooseKind(next: AiKind) {
    setKind(next);
    const preset = KINDS[next];
    setCell(preset.cell);
    setBrush(preset.brush);
    if (!drawn && !chosen && background === "vuoto") resize(preset.size[0], preset.size[1]);
    if (chosen && !["mappa", "eventi", "altro"].includes(next)) setBackground("vuoto");
  }

  function drawOverlay(preview?: (context: CanvasRenderingContext2D) => void) {
    const canvas = overCanvas.current;
    if (!canvas) return;
    const w = Math.round(width * zoom);
    const h = Math.round(height * zoom);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, w, h);
    if (grid && cell[0] > 0 && cell[1] > 0 && cell[0] * zoom >= 4 && cell[1] * zoom >= 4) {
      context.strokeStyle = "rgba(255,255,255,0.18)";
      context.lineWidth = 1;
      context.beginPath();
      for (let x = cell[0]; x < width; x += cell[0]) {
        context.moveTo(Math.round(x * zoom) + 0.5, 0);
        context.lineTo(Math.round(x * zoom) + 0.5, h);
      }
      for (let y = cell[1]; y < height; y += cell[1]) {
        context.moveTo(0, Math.round(y * zoom) + 0.5);
        context.lineTo(w, Math.round(y * zoom) + 0.5);
      }
      context.stroke();
    }
    if (preview) {
      context.save();
      context.scale(zoom, zoom);
      preview(context);
      context.restore();
    } else if (hover.current && ["matita", "gomma", "linea", "rettangolo", "pieno"].includes(tool)) {
      const half = Math.floor((brush - 1) / 2);
      context.strokeStyle = tool === "gomma" ? "#fff" : color;
      context.strokeRect((hover.current.x - half) * zoom + 0.5, (hover.current.y - half) * zoom + 0.5, brush * zoom - 1, brush * zoom - 1);
    }
  }

  function stamp(context: CanvasRenderingContext2D, point: Point, erase: boolean) {
    const half = Math.floor((brush - 1) / 2);
    if (erase) context.clearRect(point.x - half, point.y - half, brush, brush);
    else context.fillRect(point.x - half, point.y - half, brush, brush);
  }

  function shape(context: CanvasRenderingContext2D, from: Point, to: Point, kindOfShape: Tool, erase = false) {
    context.fillStyle = color;
    if (kindOfShape === "linea") {
      for (const point of linePoints(from, to)) stamp(context, point, erase);
      return;
    }
    const x = Math.min(from.x, to.x);
    const y = Math.min(from.y, to.y);
    const w = Math.abs(to.x - from.x) + 1;
    const h = Math.abs(to.y - from.y) + 1;
    if (kindOfShape === "pieno") {
      context.fillRect(x, y, w, h);
      return;
    }
    const corners = [{ x, y }, { x: x + w - 1, y }, { x: x + w - 1, y: y + h - 1 }, { x, y: y + h - 1 }];
    corners.forEach((corner, index) => {
      for (const point of linePoints(corner, corners[(index + 1) % 4]!)) stamp(context, point, erase);
    });
  }

  function remember() {
    const context = drawContext();
    undo.current.push(context.getImageData(0, 0, width, height));
    if (undo.current.length > 40) undo.current.shift();
  }

  function committed() {
    setDrawn(true);
  }

  /** Colori della tavolozza presenti nel disegno (dopo gli annulla), per la legenda. */
  function usedColors() {
    const { data } = drawContext().getImageData(0, 0, width, height);
    const wanted = new Map(PALETTE.map((entry) => [entry.color, entry.color]));
    const found = new Set<string>();
    const hex = (value: number) => value.toString(16).padStart(2, "0");
    for (let index = 0; index < data.length && found.size < wanted.size; index += 4) {
      if (data[index + 3] !== 255) continue;
      const value = `#${hex(data[index]!)}${hex(data[index + 1]!)}${hex(data[index + 2]!)}`;
      if (wanted.has(value)) found.add(value);
    }
    return PALETTE.map((entry) => entry.color).filter((value) => found.has(value));
  }

  function pointAt(event: PointerEvent) {
    const rect = overCanvas.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * width))),
      y: Math.max(0, Math.min(height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * height))),
    };
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    root.current?.focus();
    const point = pointAt(event);
    const erase = tool === "gomma" || event.button === 2;
    const context = drawContext();
    if (tool === "testo") {
      const label = window.prompt("Scritta da mettere sul disegno (per esempio «casa del sindaco»):");
      if (!label) return;
      remember();
      context.fillStyle = color;
      context.font = `bold ${Math.max(8, brush * 3 + 6)}px system-ui, sans-serif`;
      context.textBaseline = "top";
      context.fillText(label, point.x, point.y);
      committed();
      return;
    }
    remember();
    if (tool === "secchiello" && !erase) {
      floodFill(context, point, color);
      committed();
      return;
    }
    overCanvas.current!.setPointerCapture(event.pointerId);
    stroke.current = { start: point, last: point, erase };
    if (tool === "matita" || tool === "gomma" || erase) {
      context.fillStyle = color;
      stamp(context, point, erase);
    }
  }

  function onPointerMove(event: PointerEvent) {
    const point = pointAt(event);
    hover.current = point;
    const current = stroke.current;
    if (!current) {
      drawOverlay();
      return;
    }
    if (tool === "matita" || tool === "gomma" || current.erase) {
      const context = drawContext();
      context.fillStyle = color;
      for (const step of linePoints(current.last, point)) stamp(context, step, current.erase);
      current.last = point;
      drawOverlay();
    } else {
      current.last = point;
      drawOverlay((overlay) => shape(overlay, current.start, point, tool));
    }
  }

  function onPointerUp() {
    const current = stroke.current;
    if (!current) return;
    stroke.current = undefined;
    if (!(tool === "matita" || tool === "gomma" || current.erase)) shape(drawContext(), current.start, current.last, tool);
    committed();
    drawOverlay();
  }

  function undoLast() {
    const last = undo.current.pop();
    if (last && last.width === width && last.height === height) drawContext().putImageData(last, 0, 0);
  }

  function clearDrawing() {
    if (drawn && !window.confirm("Cancellare il disegno?")) return;
    remember();
    drawContext().clearRect(0, 0, width, height);
    setDrawn(false);
  }

  async function loadPicture(file: Blob) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIZE / bitmap.width, MAX_SIZE / bitmap.height);
    const canvas = blankCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d")!;
    context.imageSmoothingEnabled = scale < 1;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    setPasted(canvas);
    setBackground("immagine");
    resize(canvas.width, canvas.height);
  }

  function onPaste(event: ClipboardEvent) {
    const file = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"))?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void loadPicture(file);
  }

  function onKeyDown(event: KeyboardEvent) {
    // La pagina sotto ha le sue scorciatoie (Ctrl+Z, pennelli…): qui valgono quelle dello studio.
    event.stopPropagation();
    const target = event.target as HTMLElement;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void send();
    } else if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoLast();
    } else if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const next = TOOL_KEYS[event.key];
      if (next) setTool(next);
      else if (event.key.toLowerCase() === "g") setGrid((value) => !value);
    }
  }

  function exportCanvas() {
    const canvas = blankCanvas(width, height);
    const context = canvas.getContext("2d")!;
    if (!info.transparent && background === "vuoto") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(backCanvas.current!, 0, 0);
    context.drawImage(drawCanvas.current!, 0, 0);
    return canvas;
  }

  function compose(sketch?: string) {
    const lines = [info.richiesta ? `${info.richiesta}: ${text.trim()}` : text.trim()];
    if (sketch) {
      const columns = Math.floor(width / cell[0]);
      const rows = Math.floor(height / cell[1]);
      lines.push("", `Disegno allegato: ${sketch}`);
      lines.push(`- ${width}×${height} px, celle da ${cell[0]}×${cell[1]} px (${columns}×${rows}).`);
      if (background !== "vuoto") lines.push(`- Sfondo: ${chosen?.note ?? "immagine di riferimento incollata dall'utente"}. Quello che ho disegnato sopra è la modifica che voglio.`);
      const legend = usedColors().map((value) => (MEANING.get(value) ? `${value} = ${MEANING.get(value)}` : "")).filter(Boolean);
      if (legend.length && ["mappa", "eventi", "altro"].includes(kind)) lines.push(`- Legenda dei colori: ${legend.join("; ")}.`);
      if (!["mappa", "eventi", "altro"].includes(kind)) lines.push("- È una bozza in pixel: rifinisci tu il disegno nello stile del progetto.");
    }
    if (kind === "mappa") lines.push("", mapPrompt.trim());
    return lines.join("\n");
  }

  function composeContext() {
    const paths = aiInfo();
    const active = activeWorld();
    const world = active && /^[a-z0-9-]+$/.test(active) ? active : null;
    return [
      context().trim(),
      world ? `Mondo attivo: ${world}` : "",
      paths?.progetto ? `Progetto di gioco: ${paths.progetto}` : world ? `Progetto di gioco nel repository: assets/${world}` : "",
      "Guida per l'AI: docs/GUIDA-AI.md (mappe, eventi, sprite, animazioni, tile e verifiche).",
      "L'editor tiene i dati in memoria: dopo aver scritto i file l'utente ricarica la pagina (F5); se hai il controllo della pagina ricaricala tu.",
    ].filter(Boolean).join("\n").slice(0, 3000);
  }

  async function send(copyOnly = false) {
    if (busy) return;
    if (!text.trim()) {
      setMessage("Scrivi prima cosa vuoi creare.");
      return;
    }
    if (beforeSend && !(await beforeSend())) return;
    setBusy(true);
    setMessage("");
    try {
      const sketch = attach && (drawn || background !== "vuoto") ? await saveSketch(exportCanvas(), `${kind} ${slug(text)}`) : undefined;
      const request = { text: compose(sketch), context: composeContext(), files: sketch ? [sketch] : [], newChat };
      if (!copyOnly && askAI(request)) {
        onClose();
        return;
      }
      await navigator.clipboard.writeText(`${request.text}\n\nContesto:\n${request.context}`);
      setMessage(copyOnly
        ? "Richiesta copiata: incollala in Claude Code o in ChatGPT aperti nella cartella di PoketRole."
        : "Chiedi all'AI non risponde: ho copiato la richiesta negli appunti.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  /** Con la mappa aperta come sfondo si modifica quella; altrimenti si crea una mappa nuova. */
  const mapTarget = chosen ? "aperta" : "nuova";
  const suggestedId = mapId(text) || "nuova-mappa";

  async function generateMap() {
    if (!onGenerateMap || busy) return;
    if (mapTarget === "aperta" && !drawn) {
      setMessage("Disegna sopra la mappa le zone da cambiare: le celle non disegnate restano come sono.");
      return;
    }
    if (mapTarget === "nuova" && !drawn && background !== "immagine") {
      setMessage("Disegna prima la mappa con i colori della legenda (o incolla un disegno con Ctrl+V).");
      return;
    }
    if (mapTarget === "aperta" && (cell[0] !== 16 || cell[1] !== 16)) {
      setMessage("Sulla mappa aperta la griglia deve essere 16×16: ogni cella della griglia è una cella della mappa.");
      return;
    }
    const id = (newMapId || suggestedId).trim();
    // Sulla mappa conta solo quello che hai disegnato; un'immagine incollata invece è il disegno stesso.
    const source = background === "immagine" ? exportCanvas() : drawCanvas.current!;
    const pixels = source.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height);
    const result = onGenerateMap({ pixels, cell, target: mapTarget, id, name: mapName(id) });
    setMessage(result.message);
    if (!result.ok) return;
    if (mapTarget === "aperta") {
      // Il disegno ora è nella mappa: lo tolgo (Ctrl+Z lo riporta) e aggiorno lo sfondo.
      remember();
      drawContext().clearRect(0, 0, width, height);
      setDrawn(false);
      const updated = chosen?.draw();
      if (updated) setFromPage(updated);
    }
    onClose();
  }

  const cssSize = { width: Math.round(width * zoom), height: Math.round(height * zoom) };
  return (
    <div className="ais-velo" hidden={!open} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="ais" ref={root} tabIndex={-1} role="dialog" aria-label="Crea con l'AI" onKeyDown={onKeyDown} onPaste={onPaste}>
        <header className="ais-testa">
          <strong>✦ Crea con l'AI</strong>
          <nav className="ais-tipi">
            {KIND_ORDER.map((id) => (
              <button key={id} type="button" className={id === kind ? "attivo" : ""} aria-pressed={id === kind} onClick={() => chooseKind(id)}>{KINDS[id].label}</button>
            ))}
          </nav>
          <span className="ais-spazio" />
          <button type="button" onClick={onClose} title="Chiudi (Esc): il disegno resta">✕</button>
        </header>

        {ai !== "pronto" && (
          <div className="ais-avviso">
            {ai === "attesa" ? "Collegamento a Chiedi all'AI…" : (
              <>
                <span>Chiedi all'AI non è attivo. Avvialo (<code>Chiedi-AI\avvia-server.vbs</code> o <code>node server.mjs</code>) e premi Riprova; intanto puoi copiare la richiesta.</span>
                <button type="button" onClick={() => void retryChiediAI(app)}>Riprova</button>
              </>
            )}
          </div>
        )}

        <div className="ais-corpo">
          <section className="ais-disegno">
            <div className="ais-strumenti">
              {TOOLS.map((item) => (
                <button key={item.id} type="button" className={tool === item.id ? "attivo" : ""} title={item.title} onClick={() => setTool(item.id)}>{item.label}</button>
              ))}
              <span className="ais-sep" />
              {PALETTE.map((entry) => (
                <button
                  key={entry.color}
                  type="button"
                  className={`ais-colore${color === entry.color ? " scelto" : ""}`}
                  style={{ background: entry.color }}
                  title={entry.meaning ? `${entry.color} — ${entry.meaning}` : entry.color}
                  aria-label={entry.meaning || entry.color}
                  onClick={() => setColor(entry.color)}
                />
              ))}
              <input type="color" value={color} onChange={(event) => setColor(event.target.value)} title="Altro colore" />
              <label title="Spessore in pixel">
                <input type="range" min={1} max={16} value={brush} onChange={(event) => setBrush(Number(event.target.value))} />
                <span>{brush}px</span>
              </label>
              <span className="ais-sep" />
              <button type="button" onClick={undoLast} title="Annulla (Ctrl+Z)">↶</button>
              <button type="button" onClick={clearDrawing} title="Cancella il disegno">Pulisci</button>
            </div>

            <div className="ais-tela" ref={stage}>
              <div className="ais-fogli" style={cssSize}>
                <canvas ref={backCanvas} style={cssSize} />
                <canvas ref={drawCanvas} style={cssSize} />
                <canvas
                  ref={overCanvas}
                  style={cssSize}
                  className={`ais-sopra strumento-${tool}`}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onPointerLeave={() => { hover.current = undefined; if (!stroke.current) drawOverlay(); }}
                  onContextMenu={(event) => event.preventDefault()}
                />
              </div>
            </div>

            <div className="ais-opzioni">
              <label>Sfondo
                <select value={background} onChange={(event) => setBackground(event.target.value)}>
                  <option value="vuoto">{info.transparent ? "Trasparente" : "Bianco"}</option>
                  {backgrounds.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  {pasted && <option value="immagine">Immagine incollata</option>}
                </select>
              </label>
              <label className="ais-file" title="Un'immagine di riferimento: puoi anche incollarla con Ctrl+V">
                Carica immagine…
                <input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void loadPicture(file); event.target.value = ""; }} />
              </label>
              <label>Tela
                <input type="number" min={1} max={MAX_SIZE} value={width} disabled={Boolean(chosen)} onChange={(event) => resize(Number(event.target.value), height)} />
                ×
                <input type="number" min={1} max={MAX_SIZE} value={height} disabled={Boolean(chosen)} onChange={(event) => resize(width, Number(event.target.value))} />
                px
              </label>
              <label>
                <input type="checkbox" checked={grid} onChange={(event) => setGrid(event.target.checked)} />
                Griglia
                <input type="number" min={1} max={256} value={cell[0]} onChange={(event) => setCell([Math.max(1, Number(event.target.value) || 1), cell[1]])} />
                ×
                <input type="number" min={1} max={256} value={cell[1]} onChange={(event) => setCell([cell[0], Math.max(1, Number(event.target.value) || 1)])} />
              </label>
              <span className="ais-nota">{zoom >= 1 ? `${zoom}×` : `${Math.round(zoom * 100)}%`}</span>
            </div>
          </section>

          <section className="ais-richiesta">
            <label className="ais-etichetta" htmlFor="ais-testo">Descrivi cosa vuoi</label>
            <textarea id="ais-testo" value={text} placeholder={info.placeholder} onChange={(event) => setText(event.target.value)} />
            {["mappa", "eventi", "altro"].includes(kind) && (
              <details className="ais-legenda">
                <summary>Legenda dei colori</summary>
                <ul>
                  {PALETTE.filter((entry) => entry.meaning).map((entry) => (
                    <li key={entry.color}><i style={{ background: entry.color }} />{entry.meaning}</li>
                  ))}
                </ul>
              </details>
            )}
            {kind === "mappa" && onGenerateMap && (
              <fieldset className="ais-genera">
                <legend>Genera subito dal disegno</legend>
                {mapTarget === "aperta" ? (
                  <p className="ais-nota">Le celle che hai disegnato sulla mappa aperta diventano tile; le altre restano come sono. Si annulla con Ctrl+Z nell'editor.</p>
                ) : (
                  <label>Nuova mappa
                    <input value={newMapId} placeholder={suggestedId} onChange={(event) => setNewMapId(event.target.value)} title="id della mappa: tiled/<id>.tmj" />
                    <span className="ais-nota">{Math.floor(width / cell[0])}×{Math.floor(height / cell[1])} celle</span>
                  </label>
                )}
                <p className="ais-nota">Ogni cella della griglia prende il colore più presente: prato, alberi, erba alta, acqua, sentiero, rocce, case, recinti e ponti, con rive e bordi raccordati. Giallo = personaggio, rosa = punto d'arrivo.</p>
                <button type="button" onClick={() => void generateMap()} disabled={busy}>
                  {mapTarget === "aperta" ? "Applica alla mappa" : "Genera mappa"}
                </button>
              </fieldset>
            )}
            <label><input type="checkbox" checked={attach} onChange={(event) => setAttach(event.target.checked)} /> Allega il disegno {drawn || background !== "vuoto" ? "" : "(vuoto)"}</label>
            <label><input type="checkbox" checked={newChat} onChange={(event) => setNewChat(event.target.checked)} /> Nuova chat</label>
            <p className="ais-nota">Nella chat scegli <b>Claude</b> o <b>ChatGPT</b>, controlla il testo e premi Invio. L'AI scrive i file del progetto; poi ricarica la pagina per vedere il risultato.</p>
            {message && <p className="ais-messaggio" role="status">{message}</p>}
            <div className="ais-azioni">
              <button type="button" onClick={() => void send(true)} disabled={busy} title="Copia la richiesta negli appunti (con il percorso del disegno)">Copia</button>
              <button type="button" className="primario" onClick={() => void send()} disabled={busy || ai !== "pronto"} title="Ctrl+Invio">
                {busy ? "Preparo…" : "Apri la chat →"}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** Pulsante «✦ AI» per le barre delle pagine: apre lo studio anche se Chiedi-AI è spento (resta «Copia»). */
export function AiButton({ onClick }: { onClick: () => void }) {
  const ai = useAiState();
  return (
    <button
      type="button"
      className={`bottone-ai${ai === "pronto" ? "" : " spento"}`}
      onClick={onClick}
      title={ai === "pronto"
        ? "Descrivi e disegna cosa vuoi: Claude o ChatGPT lo creano (anche tasto destro → Chiedi all'AI)"
        : "Descrivi e disegna cosa vuoi (Chiedi all'AI non è attivo: potrai copiare la richiesta)"}
    >✦ AI</button>
  );
}
