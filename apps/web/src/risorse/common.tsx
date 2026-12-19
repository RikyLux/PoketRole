/** Componenti condivisi della pagina Risorse: anteprime pixel, lettore di fotogrammi, scelta file, dialoghi. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FACING_ROW, WALK_CYCLE, frameAt, frameDuration, spriteFrame, type FrameRect } from "../shared/animation.ts";
import type { SpriteData } from "../shared/data.ts";
import { isPng, loadImage, store, useStore } from "./store.ts";

export { frameAt, gridCells } from "../shared/animation.ts";
export type Rect = FrameRect;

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

const clockListeners = new Set<(time: number) => void>();
let clockFrame = 0;

function tickClock(time: number) {
  for (const listener of clockListeners) listener(time);
  clockFrame = clockListeners.size ? requestAnimationFrame(tickClock) : 0;
}

function subscribeClock(listener: (time: number) => void) {
  clockListeners.add(listener);
  if (!clockFrame) clockFrame = requestAnimationFrame(tickClock);
  return () => {
    clockListeners.delete(listener);
    if (!clockListeners.size) {
      cancelAnimationFrame(clockFrame);
      clockFrame = 0;
    }
  };
}

/** Tempo corrente in ms, aggiornato a ogni fotogramma mentre `active` è vero. */
export function useClock(active = true) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    return subscribeClock(setNow);
  }, [active]);
  return now;
}

export const FACINGS = [
  { id: "giu", label: "Giù", row: FACING_ROW.giu },
  { id: "sinistra", label: "Sinistra", row: FACING_ROW.sinistra },
  { id: "destra", label: "Destra", row: FACING_ROW.destra },
  { id: "su", label: "Su", row: FACING_ROW.su },
] as const;

export function spriteFrames(sprite: SpriteData, image: { width: number; height: number }, row = 0) {
  const first = spriteFrame(sprite, image);
  const duration = sprite.camminata ? 1000 * 8 / 60 : frameDuration(sprite.durata ?? 200);
  const count = first ? Math.min(sprite.fotogrammi ?? 1, Math.floor(sprite.verticale ? image.height / first.h : image.width / first.w)) : 0;
  const rects = sprite.camminata
    ? WALK_CYCLE.flatMap((column) => spriteFrame(sprite, image, 0, row, column) ?? [])
    : Array.from({ length: count }, (_, index) => spriteFrame(sprite, image, (index + 0.5) * duration)!).filter(Boolean);
  return { rects, durations: rects.map(() => duration) };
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
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useState(0);
  const elapsed = useRef(0);
  const durationKey = durations.join(",");
  useEffect(() => {
    const element = canvas.current;
    if (!element || failed) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false));
    observer.observe(element);
    return () => observer.disconnect();
  }, [failed]);
  useEffect(() => {
    elapsed.current = 0;
    setCurrent(0);
  }, [url, rects.length]);
  useEffect(() => {
    if (!visible || !playing || frame !== undefined || rects.length < 2) return;
    const timing = durationKey.split(",").map(Number);
    const total = timing.reduce((sum, duration) => sum + frameDuration(duration), 0);
    let previous = performance.now();
    let activeFrame = frameAt(timing, elapsed.current, loop, total);
    setCurrent(activeFrame);
    return subscribeClock((now) => {
      elapsed.current += Math.max(0, now - previous);
      previous = now;
      const next = frameAt(timing, elapsed.current, loop, total);
      if (next !== activeFrame) {
        activeFrame = next;
        setCurrent(next);
      }
    });
  }, [durationKey, frame, loop, playing, rects.length, url, visible]);
  const index = frame ?? current;
  const rect = rects[Math.min(index, rects.length - 1)];
  const width = Math.max(1, ...rects.map((item) => item.w));
  const height = Math.max(1, ...rects.map((item) => item.h));
  const zoom = maxSize ? Math.max(1, Math.min(scale, Math.floor(maxSize / Math.max(width, height)))) : scale;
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
export function ImageSelect({ value, onChange, folder = "pacchetti/progetto/immagini" }: { value: string; onChange: (path: string) => void; folder?: string }) {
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
