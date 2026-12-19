/** Effetti sonori e musiche chiptune sintetizzati con WebAudio (nessun file esterno). */

type Note = [number | null, number]; // [semitono MIDI o pausa, durata in sedicesimi]

let context: AudioContext | undefined;
let master: GainNode | undefined;
let musicGain: GainNode | undefined;
let volume = 0.5;
let muted = false;
let unlocked = false;
let pendingTrack: string | undefined;

// I browser permettono l'audio solo dopo un gesto dell'utente.
function unlock() {
  if (unlocked) return;
  unlocked = true;
  if (pendingTrack) {
    const track = pendingTrack;
    pendingTrack = undefined;
    playMusic(track);
  }
}
for (const type of ["keydown", "pointerdown", "touchstart"]) window.addEventListener(type, unlock, { capture: true });

function audio() {
  if (!unlocked) return undefined;
  if (!context) {
    const Constructor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Constructor) return undefined;
    context = new Constructor();
    master = context.createGain();
    master.gain.value = muted ? 0 : volume;
    master.connect(context.destination);
    musicGain = context.createGain();
    musicGain.gain.value = 0.35;
    musicGain.connect(master);
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

export function setMuted(value: boolean) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : volume;
}

export function isMuted() {
  return muted;
}

const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function tone(type: OscillatorType, from: number, to: number, start: number, duration: number, gain = 0.2, destination?: AudioNode) {
  const ctx = audio();
  if (!ctx || !master) return;
  const oscillator = ctx.createOscillator();
  const amp = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, ctx.currentTime + start);
  if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), ctx.currentTime + start + duration);
  amp.gain.setValueAtTime(gain, ctx.currentTime + start);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  oscillator.connect(amp).connect(destination ?? master);
  oscillator.start(ctx.currentTime + start);
  oscillator.stop(ctx.currentTime + start + duration + 0.02);
}

function noise(start: number, duration: number, gain = 0.2, filter = 2000) {
  const ctx = audio();
  if (!ctx || !master) return;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const biquad = ctx.createBiquadFilter();
  biquad.type = "lowpass";
  biquad.frequency.value = filter;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, ctx.currentTime + start);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  source.connect(biquad).connect(amp).connect(master);
  source.start(ctx.currentTime + start);
}

export type Sound = "select" | "cursor" | "bump" | "door" | "hit" | "super" | "weak" | "faint" | "item" | "heal"
  | "levelup" | "ball" | "shake" | "caught" | "run" | "encounter" | "exclaim" | "save" | "menu" | "jump" | "grass";

export function play(sound: Sound) {
  if (!audio()) return;
  switch (sound) {
    case "select": tone("square", 1320, 1320, 0, 0.06, 0.12); break;
    case "cursor": tone("square", 990, 990, 0, 0.035, 0.08); break;
    case "menu": tone("square", 880, 1320, 0, 0.08, 0.1); break;
    case "bump": tone("square", 110, 80, 0, 0.12, 0.18); break;
    case "jump": tone("square", 300, 700, 0, 0.12, 0.12); break;
    case "grass": noise(0, 0.06, 0.05, 3000); break;
    case "door": noise(0, 0.18, 0.15, 900); tone("triangle", 220, 110, 0, 0.2, 0.2); break;
    case "hit": noise(0, 0.15, 0.3, 1800); tone("square", 180, 60, 0, 0.15, 0.15); break;
    case "super": noise(0, 0.25, 0.35, 3500); tone("square", 300, 50, 0, 0.25, 0.18); break;
    case "weak": noise(0, 0.1, 0.18, 900); break;
    case "faint": tone("square", 660, 80, 0, 0.6, 0.15); break;
    case "item": [72, 76, 79, 84].forEach((n, i) => tone("square", freq(n), freq(n), i * 0.09, 0.12, 0.12)); break;
    case "heal": [76, 79, 84, 79, 84, 88].forEach((n, i) => tone("triangle", freq(n), freq(n), i * 0.11, 0.14, 0.25)); break;
    case "levelup": [72, 72, 72, 77, 81, 84].forEach((n, i) => tone("square", freq(n), freq(n), [0, 0.1, 0.2, 0.3, 0.45, 0.6][i]!, 0.12, 0.12)); break;
    case "ball": tone("square", 400, 1200, 0, 0.15, 0.1); noise(0.15, 0.1, 0.1); break;
    case "shake": tone("triangle", 300, 200, 0, 0.08, 0.2); break;
    case "caught": [79, 84, 88, 91].forEach((n, i) => tone("square", freq(n), freq(n), i * 0.12, 0.2, 0.12)); break;
    case "run": noise(0, 0.3, 0.15, 1200); break;
    case "encounter": tone("square", 1200, 300, 0, 0.3, 0.12); break;
    case "exclaim": tone("square", 1500, 1500, 0, 0.05, 0.12); tone("square", 1800, 1800, 0.06, 0.08, 0.12); break;
    case "save": [84, 79, 84, 88].forEach((n, i) => tone("triangle", freq(n), freq(n), i * 0.1, 0.12, 0.25)); break;
  }
}

/** Grido di una creatura, derivato dal suo nome. */
export function cry(seed: string, pitch = 1) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const base = 300 + (hash % 500);
  tone("sawtooth", base * pitch, base * 1.6 * pitch, 0, 0.12, 0.08);
  tone("square", base * 1.6 * pitch, base * 0.7 * pitch, 0.12, 0.25, 0.07);
}

// ————————————————————————————————————————— Musica

type Track = { tempo: number; lead: Note[]; bass: Note[]; loop: boolean };

const C = 60;
// Melodie originali. Ogni nota è [semitono MIDI, durata in sedicesimi].
const TRACKS: Record<string, Track> = {
  borgo: {
    tempo: 104,
    loop: true,
    lead: [
      [C + 7, 2], [C + 12, 2], [C + 11, 2], [C + 9, 2], [C + 7, 4], [C + 4, 4],
      [C + 5, 2], [C + 7, 2], [C + 9, 4], [C + 7, 4], [null, 4],
      [C + 7, 2], [C + 12, 2], [C + 14, 2], [C + 16, 2], [C + 14, 4], [C + 12, 4],
      [C + 9, 2], [C + 11, 2], [C + 12, 8], [null, 4],
      [C + 16, 2], [C + 14, 2], [C + 12, 2], [C + 11, 2], [C + 9, 4], [C + 12, 4],
      [C + 7, 2], [C + 9, 2], [C + 11, 4], [C + 7, 4], [null, 4],
      [C + 5, 2], [C + 4, 2], [C + 2, 2], [C + 4, 2], [C + 5, 4], [C + 9, 4],
      [C + 7, 4], [C + 2, 4], [C, 8],
    ],
    bass: [
      [C - 12, 4], [C - 5, 4], [C - 12, 4], [C - 5, 4], [C - 7, 4], [C, 4], [C - 7, 4], [C, 4],
      [C - 12, 4], [C - 5, 4], [C - 12, 4], [C - 5, 4], [C - 10, 4], [C - 3, 4], [C - 5, 4], [C - 1, 4],
      [C - 3, 4], [C + 4, 4], [C - 3, 4], [C + 4, 4], [C - 5, 4], [C + 2, 4], [C - 5, 4], [C + 2, 4],
      [C - 7, 4], [C, 4], [C - 5, 4], [C - 1, 4], [C - 12, 8], [null, 8],
    ],
  },
  percorso: {
    tempo: 132,
    loop: true,
    lead: [
      [C + 4, 2], [C + 7, 2], [C + 12, 4], [C + 11, 2], [C + 12, 2], [C + 14, 4],
      [C + 12, 2], [C + 11, 2], [C + 9, 2], [C + 7, 2], [C + 9, 8],
      [C + 5, 2], [C + 9, 2], [C + 12, 4], [C + 14, 2], [C + 16, 2], [C + 17, 4],
      [C + 16, 2], [C + 14, 2], [C + 12, 2], [C + 14, 2], [C + 16, 8],
      [C + 19, 4], [C + 17, 2], [C + 16, 2], [C + 14, 4], [C + 12, 4],
      [C + 11, 2], [C + 12, 2], [C + 14, 4], [C + 7, 8],
    ],
    bass: [
      [C - 12, 2], [C - 5, 2], [C, 2], [C - 5, 2], [C - 12, 2], [C - 5, 2], [C, 2], [C - 5, 2],
      [C - 15, 2], [C - 8, 2], [C - 3, 2], [C - 8, 2], [C - 15, 2], [C - 8, 2], [C - 3, 2], [C - 8, 2],
      [C - 7, 2], [C, 2], [C + 5, 2], [C, 2], [C - 7, 2], [C, 2], [C + 5, 2], [C, 2],
      [C - 5, 2], [C + 2, 2], [C + 7, 2], [C + 2, 2], [C - 5, 2], [C + 2, 2], [C + 7, 2], [C + 2, 2],
    ],
  },
  casa: {
    tempo: 92,
    loop: true,
    lead: [
      [C + 12, 4], [C + 11, 2], [C + 9, 2], [C + 7, 6], [C + 4, 2],
      [C + 5, 4], [C + 7, 2], [C + 9, 2], [C + 7, 8],
      [C + 9, 4], [C + 11, 2], [C + 12, 2], [C + 14, 6], [C + 12, 2],
      [C + 11, 4], [C + 7, 4], [C + 12, 8],
    ],
    bass: [
      [C - 12, 8], [C - 7, 8], [C - 15, 8], [C - 5, 8],
      [C - 10, 8], [C - 8, 8], [C - 5, 8], [C - 12, 8],
    ],
  },
  lotta: {
    tempo: 168,
    loop: true,
    lead: [
      [C + 12, 1], [C + 11, 1], [C + 10, 1], [C + 9, 1], [C + 8, 1], [C + 7, 1], [C + 6, 1], [C + 5, 1],
      [C + 4, 2], [C + 7, 2], [C + 4, 2], [C + 10, 2], [C + 9, 4], [C + 7, 4],
      [C + 4, 2], [C + 7, 2], [C + 4, 2], [C + 12, 2], [C + 11, 4], [C + 7, 4],
      [C + 9, 2], [C + 12, 2], [C + 9, 2], [C + 14, 2], [C + 12, 4], [C + 10, 4],
      [C + 9, 2], [C + 7, 2], [C + 5, 2], [C + 4, 2], [C + 2, 4], [C + 7, 4],
      [C + 16, 2], [C + 15, 2], [C + 16, 2], [C + 19, 2], [C + 17, 4], [C + 16, 4],
      [C + 14, 2], [C + 12, 2], [C + 11, 2], [C + 12, 2], [C + 14, 8],
    ],
    bass: [
      [null, 8],
      [C - 12, 1], [C - 12, 1], [C, 2], [C - 12, 1], [C - 12, 1], [C, 2], [C - 12, 1], [C - 12, 1], [C, 2], [C - 2, 2], [C - 1, 2],
      [C - 12, 1], [C - 12, 1], [C, 2], [C - 12, 1], [C - 12, 1], [C, 2], [C - 12, 1], [C - 12, 1], [C, 2], [C - 2, 2], [C - 1, 2],
      [C - 7, 1], [C - 7, 1], [C + 5, 2], [C - 7, 1], [C - 7, 1], [C + 5, 2], [C - 7, 1], [C - 7, 1], [C + 5, 2], [C + 3, 2], [C + 4, 2],
      [C - 5, 1], [C - 5, 1], [C + 7, 2], [C - 5, 1], [C - 5, 1], [C + 7, 2], [C - 5, 1], [C - 5, 1], [C + 7, 2], [C + 5, 2], [C + 4, 2],
      [C - 3, 1], [C - 3, 1], [C + 9, 2], [C - 3, 1], [C - 3, 1], [C + 9, 2], [C - 3, 1], [C - 3, 1], [C + 9, 2], [C + 7, 2], [C + 5, 2],
      [C - 5, 2], [C + 2, 2], [C - 5, 2], [C + 2, 2], [C - 5, 2], [C + 2, 2], [C - 5, 2], [C + 2, 2],
    ],
  },
  vittoria: {
    tempo: 140,
    loop: false,
    lead: [[C + 12, 2], [C + 12, 2], [C + 12, 2], [C + 16, 6], [C + 14, 2], [C + 16, 2], [C + 19, 12]],
    bass: [[C - 12, 4], [C - 5, 4], [C - 12, 4], [C - 8, 4], [C - 5, 12]],
  },
};

let musicTimer: number | undefined;
let currentTrack: string | undefined;

export function playMusic(name: string | undefined) {
  if (!unlocked) {
    pendingTrack = name;
    return;
  }
  if (name === currentTrack) return;
  stopMusic();
  currentTrack = name;
  const track = name ? TRACKS[name] : undefined;
  const ctx = audio();
  if (!track || !ctx || !musicGain) return;
  const sixteenth = 60 / track.tempo / 4;
  const length = (notes: Note[]) => notes.reduce((sum, [, duration]) => sum + duration, 0);
  const loopLength = Math.max(length(track.lead), length(track.bass)) * sixteenth;
  let start = ctx.currentTime + 0.05;
  const schedule = () => {
    if (currentTrack !== name || !musicGain) return;
    const offset = start - ctx.currentTime;
    for (const [voice, notes, gain, type] of [
      ["lead", track.lead, 0.13, "square"], ["bass", track.bass, 0.2, "triangle"],
    ] as const) {
      void voice;
      let time = offset;
      for (const [midi, duration] of notes) {
        const seconds = duration * sixteenth;
        if (midi !== null) tone(type as OscillatorType, freq(midi), freq(midi), Math.max(0, time), seconds * 0.9, gain, musicGain);
        time += seconds;
      }
    }
    start += loopLength;
    if (track.loop) musicTimer = window.setTimeout(schedule, Math.max(50, (start - ctx.currentTime - 0.3) * 1000));
  };
  schedule();
}

export function stopMusic() {
  currentTrack = undefined;
  if (musicTimer) window.clearTimeout(musicTimer);
  musicTimer = undefined;
  if (musicGain && context) {
    const old = musicGain;
    old.gain.setValueAtTime(old.gain.value, context.currentTime);
    old.gain.linearRampToValueAtTime(0, context.currentTime + 0.1);
    setTimeout(() => old.disconnect(), 200);
    musicGain = context.createGain();
    musicGain.gain.value = 0.35;
    if (master) musicGain.connect(master);
  }
}
