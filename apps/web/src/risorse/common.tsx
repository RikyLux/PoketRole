/** Componenti condivisi della pagina Risorse: anteprime pixel, lettore di fotogrammi, scelta file, dialoghi. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SpriteData } from "../shared/data.ts";
import { isPng, loadImage, store, useStore } from "./store.ts";

export type Rect = { x: number; y: number; w: number; h: number };

export function useImage(url: string | undefined) {
  const [image, setImage] = useState<HTMLImageElement>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setImage(undefined);
    setFailed(false);
    if (!url) return;
    loadImage(url).then((loaded) => alive && setImage(loaded), () => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [url]);
  return { image, failed };
}

/** Tempo corrente in ms, aggiornato a ogni fotogramma mentre `active` è vero. */
export function useClock(active = true) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const tick = (time: number) => {
      setNow(time);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return now;
}

/** Indice del fotogramma da mostrare al tempo `time`. */
export function frameAt(durations: number[], time: number, loop = true) {
  const total = durations.reduce((sum, value) => sum + Math.max(1, value), 0);
  if (!total) return 0;
  let t = loop ? time % total : Math.min(time, total - 1);
  for (let index = 0; index < durations.length; index++) {
    const duration = Math.max(1, durations[index]!);
    if (t < duration) return index;
    t -= duration;
  }
  return durations.length - 1;
}

/** Celle di un foglio a griglia lette da sinistra a destra e dall'alto in basso. */
export function gridCells(width: number, height: number, frameW: number, frameH: number): Rect[] {
  if (frameW < 1 || frameH < 1) return [];
  const columns = Math.max(1, Math.floor(width / frameW));
  const rows = Math.max(1, Math.floor(height / frameH));
  const cells: Rect[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) cells.push({ x: x * frameW, y: y * frameH, w: frameW, h: frameH });
  return cells;
}

export const FACINGS = [
  { id: "giu", label: "Giù", row: 0 },
  { id: "sinistra", label: "Sinistra", row: 1 },
  { id: "destra", label: "Destra", row: 2 },
  { id: "su", label: "Su", row: 3 },
] as const;

/** Rettangoli e durate da riprodurre per uno sprite di gioco.json (come li disegna il gioco). */
export function spriteFrames(sprite: SpriteData, image: { width: number; height: number }, row = 0): { rects: Rect[]; durations: number[] } {
  if (sprite.camminata) {
    const w = sprite.larghezza ?? image.width / 3;
    const h = sprite.altezza ?? image.height / 4;
    // passo 1, fermo, passo 2, fermo — come il gioco durante la camminata
    return { rects: [1, 0, 2, 0].map((column) => ({ x: column * w, y: row * h, w, h })), durations: [140, 140, 140, 140] };
  }
  if (sprite.fotogrammi && sprite.fotogrammi > 1) {
    const count = sprite.fotogrammi;
    const w = sprite.larghezza ?? (sprite.verticale ? image.width : image.width / count);
    const h = sprite.altezza ?? (sprite.verticale ? image.height / count : image.height);
    const rects = Array.from({ length: count }, (_, index) => sprite.verticale ? { x: 0, y: index * h, w, h } : { x: index * w, y: 0, w, h });
    return { rects, durations: rects.map(() => sprite.durata ?? 150) };
  }
  return { rects: [{ x: 0, y: 0, w: sprite.larghezza ?? image.width, h: sprite.altezza ?? image.height }], durations: [1000] };
}

/** Riproduce una sequenza di ritagli della stessa immagine. */
export function FramePlayer({ url, rects, durations, scale = 3, playing = true, loop = true, frame, className, maxSize }: {
  url: string;
  rects: Rect[];
  durations: number[];
  scale?: number;
  playing?: boolean;
  loop?: boolean;
  /** Fotogramma fisso (ignora il tempo). */
  frame?: number;
  className?: string;
  /** Riduce la scala perché il riquadro non superi questa misura. */
  maxSize?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { image, failed } = useImage(url);
  const start = useRef(performance.now());
  const now = useClock(playing && frame === undefined && rects.length > 1);
  const index = frame ?? (rects.length > 1 ? frameAt(durations, now - start.current, loop) : 0);
  const rect = rects[Math.min(index, rects.length - 1)];
  const width = Math.max(1, ...rects.map((item) => item.w));
  const height = Math.max(1, ...rects.map((item) => item.h));
  const zoom = maxSize ? Math.max(1, Math.min(scale, Math.floor(maxSize / Math.max(width, height)))) : scale;
  useEffect(() => {
    start.current = performance.now();
  }, [url, rects.length]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const context = element.getContext("2d")!;
    context.clearRect(0, 0, element.width, element.height);
    if (!image || !rect) return;
    context.imageSmoothingEnabled = false;
    context.drawImage(image, rect.x, rect.y, rect.w, rect.h, Math.floor((width - rect.w) / 2), height - rect.h, rect.w, rect.h);
  }, [image, rect?.x, rect?.y, rect?.w, rect?.h, width, height]);
  if (failed) return <div className="manca">immagine mancante</div>;
  return <canvas ref={canvas} width={width} height={height} className={`pixel scacchi ${className ?? ""}`} style={{ width: width * zoom, height: height * zoom }} />;
}

/** Immagine ingrandita senza interpolazione. */
export function Pixel({ url, scale, max = 96, className }: { url: string; scale?: number; max?: number; className?: string }) {
  const { image, failed } = useImage(url);
  if (failed) return <div className="manca">mancante</div>;
  if (!image) return <div className="carica" style={{ width: max, height: max }} />;
  const zoom = scale ?? Math.max(0.25, Math.min(8, Math.floor(max / Math.max(image.width, image.height)) || max / Math.max(image.width, image.height)));
  return <img src={url} alt="" className={`pixel scacchi ${className ?? ""}`} width={image.width * zoom} height={image.height * zoom} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="campo" title={hint}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function NumberInput({ value, onChange, min = 0, max, step = 1, width = 72 }: { value: number | undefined; onChange: (value: number) => void; min?: number; max?: number; step?: number; width?: number }) {
  return (
    <input
      type="number"
      value={value ?? ""}
      min={min}
      max={max}
      step={step}
      style={{ width }}
      onChange={(event) => {
        const next = Number(event.target.value);
        if (Number.isFinite(next)) onChange(next);
      }}
    />
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="velo" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`dialogo ${wide ? "largo" : ""}`} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icona" onClick={onClose} aria-label="Chiudi">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Pulsante che apre la scelta di uno o più file PNG dal computer. */
export function UploadButton({ label, onFiles, multiple, className }: { label: string; onFiles: (files: File[]) => void; multiple?: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} onClick={() => input.current?.click()} disabled={store.busy}>{label}</button>
      <input
        ref={input}
        type="file"
        accept="image/png"
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

/** Campo per scegliere un PNG del progetto, con anteprima e caricamento di un nuovo file. */
export function ImageSelect({ value, onChange, folder = "sprites" }: { value: string; onChange: (path: string) => void; folder?: string }) {
  const editor = useStore();
  const images = editor.files.filter(isPng);
  const id = useRef(`immagini-${Math.random().toString(36).slice(2)}`).current;
  return (
    <div className="scelta-immagine">
      <input list={id} value={value} placeholder="percorso/del/file.png" onChange={(event) => onChange(event.target.value)} />
      <datalist id={id}>{images.map((path) => <option key={path} value={path} />)}</datalist>
      <UploadButton
        label="Carica…"
        className="piccolo"
        onFiles={async ([file]) => {
          const target = `${folder.replace(/\/$/, "")}/${file!.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`;
          const exists = editor.files.includes(target);
          if (exists && !confirm(`${target} esiste già. Sostituirlo?`)) return;
          const path = await editor.upload(target, file!, exists);
          if (path) onChange(path);
        }}
      />
    </div>
  );
}

/** Rotella con Ctrl per lo zoom di un contenitore. */
export function useWheelZoom(setZoom: (update: (zoom: number) => number) => void, min = 1, max = 8) {
  return (event: React.WheelEvent) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom((zoom) => Math.max(min, Math.min(max, zoom + (event.deltaY < 0 ? 1 : -1))));
  };
}

export function ZoomControl({ zoom, setZoom, min = 1, max = 8 }: { zoom: number; setZoom: (zoom: number) => void; min?: number; max?: number }) {
  return (
    <span className="zoom">
      <button className="icona" onClick={() => setZoom(Math.max(min, zoom - 1))} aria-label="Riduci">−</button>
      <span>{zoom}×</span>
      <button className="icona" onClick={() => setZoom(Math.min(max, zoom + 1))} aria-label="Ingrandisci">+</button>
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="vuoto">{children}</div>;
}
