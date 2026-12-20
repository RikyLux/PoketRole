/**
 * Collegamento con «Chiedi all'AI», lo strumento locale (cartella Chiedi-AI accanto a PoketRole)
 * che apre una chat con Claude (Claude Code) o ChatGPT (Codex CLI) sul proprio PC.
 *
 * La pagina chiede al server di PoketRole (`GET api/ai`) la cartella del repository e la porta,
 * poi carica `http://127.0.0.1:<porta>/embed.js`: da lì il tasto destro mostra «Chiedi all'AI»
 * e `window.chiediAI.open()` apre la chat già compilata. Se lo strumento non è avviato la pagina
 * funziona come prima. `CHIEDI_AI=0` lo disattiva; nei test automatici non viene caricato.
 */
import { withWorld } from "./mondo.ts";

export type AiInfo = { attivo: boolean; porta: number; cartella: string; progetto: string; schizzi: string };
export type AiState = "attesa" | "pronto" | "assente";
export type AiRequest = { text: string; context?: string; files?: string[]; newChat?: boolean };

type ChiediAiApi = { server: string; open(request: AiRequest): void; close(): void };
declare global {
  interface Window { chiediAI?: ChiediAiApi }
}

const API = new URL("api/", document.baseURI);
const listeners = new Set<() => void>();
let state: AiState = "attesa";
let info: AiInfo | undefined;
let loading: Promise<AiState> | undefined;

function setState(next: AiState) {
  state = next;
  for (const listener of listeners) listener();
}

const loopback = () => ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);

/** Carica `embed.js` di Chiedi-AI, una volta sola per pagina. */
export function loadChiediAI(app: string): Promise<AiState> {
  loading ??= (async () => {
    if (window.chiediAI) return "pronto";
    if (navigator.webdriver || !loopback()) return "assente";
    try {
      const response = await fetch(withWorld(new URL("ai", API)), { cache: "no-store" });
      if (!response.ok) return "assente";
      info = (await response.json()) as AiInfo;
    } catch {
      return "assente";
    }
    if (!info.attivo || !info.cartella) return "assente";
    const { cartella, porta } = info;
    return new Promise<AiState>((resolve) => {
      const script = document.createElement("script");
      script.src = `http://127.0.0.1:${porta}/embed.js`;
      script.async = true;
      script.dataset.cwd = cartella;
      script.dataset.app = app;
      // embed.js segnala «chiedi-ai:pronto» appena espone window.chiediAI; le versioni precedenti no.
      const ready = () => resolve(window.chiediAI ? "pronto" : "assente");
      window.addEventListener("chiedi-ai:pronto", ready, { once: true });
      script.onload = () => setTimeout(ready, 0);
      script.onerror = () => resolve("assente");
      document.body.append(script);
    });
  })().then((result) => {
    setState(result);
    return result;
  });
  return loading;
}

/** Riprova a collegarsi (per esempio dopo aver avviato il server di Chiedi-AI). */
export function retryChiediAI(app: string) {
  if (window.chiediAI) return loadChiediAI(app);
  document.querySelectorAll('script[src$="/embed.js"]').forEach((script) => script.remove());
  loading = undefined;
  setState("attesa");
  return loadChiediAI(app);
}

/** Per `useSyncExternalStore`: niente React qui, perché lo usa anche la pagina del gioco. */
export function subscribeAI(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const aiState = () => state;

export const aiInfo = () => info;

/** Apre la chat con la richiesta già scritta. Restituisce false se Chiedi-AI non è disponibile. */
export function askAI(request: AiRequest) {
  if (!window.chiediAI) return false;
  window.chiediAI.open(request);
  return true;
}

/** Salva un disegno in `local-data/schizzi-ai` e restituisce il percorso assoluto. */
export async function saveSketch(canvas: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Non riesco a esportare il disegno.");
  const url = new URL("schizzo", API);
  url.searchParams.set("nome", name);
  const response = await fetch(url, { method: "POST", body: blob });
  const data = (await response.json().catch(() => ({}))) as { percorso?: string; errore?: string };
  if (!response.ok || !data.percorso) throw new Error(data.errore ?? `Errore ${response.status} nel salvataggio del disegno.`);
  return data.percorso;
}
