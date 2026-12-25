/** Recorded instruments: single notes of a free sound collection, see `../NOTICES.md`. The music they play is our own. */
import type { Instrument } from "@reels/core";
import { decode } from "./adpcm";
import { midiToHz, SAMPLE_RATE } from "./pitch";
import { normalize } from "./voice";

/** The recordings, made by `../tools/record-instruments.ts`. Browsers fetch this and Node reads it. */
export const INSTRUMENTS_FILE = new URL("./instruments.bin", import.meta.url);

/** The file starts with the length of this header, as 4 bytes, and the header as JSON. */
export interface Recordings {
  rate: number;
  /** For each instrument and MIDI note: first byte after the header, samples, first ADPCM step, and loudness. */
  notes: Record<string, Record<string, [start: number, samples: number, step: number, gain: number]>>;
}

let recordings: (Recordings & { bytes: Uint8Array }) | null = null;

/** Must be called with the contents of `INSTRUMENTS_FILE` before mixing sounds of recorded instruments. */
export function loadInstruments(file: Uint8Array): void {
  const length = new DataView(file.buffer, file.byteOffset).getUint32(0, true);
  const header: Recordings = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + length)));
  recordings = { ...header, bytes: file.subarray(4 + length) };
}

const decoded = new Map<string, Float32Array>();
const cache = new Map<string, Float32Array>();

/** Without `seconds` a note rings until the end of its recording. */
export function play(name: Instrument, note = 60, seconds = Infinity): Float32Array {
  const key = `${name}:${note}:${seconds}`;
  let out = cache.get(key);
  if (!out) cache.set(key, (out = name === "bell" ? bell(note) : name === "sub" ? sub(note, seconds) : recorded(name, note, seconds)));
  return out;
}

const RELEASE = 0.06;

function recorded(name: Instrument, note: number, seconds: number): Float32Array {
  if (!recordings) throw new Error("Call loadInstruments before mixing music with recorded instruments");
  const notes = recordings.notes[name];
  if (!notes) throw new Error(`There is no recording of a ${name}`);
  // The nearest recorded note, played a little faster or slower. Drums have only one.
  const pitches = Object.keys(notes).map(Number);
  const near = pitches.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));
  const [start, samples, step, gain] = notes[near];
  let source = decoded.get(`${name}:${near}`);
  if (!source) decoded.set(`${name}:${near}`, (source = decode(recordings.bytes.subarray(start, start + Math.ceil(samples / 2)), samples, step)));

  const speed = ((pitches.length > 1 ? 2 ** ((note - near) / 12) : 1) * recordings.rate) / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(Math.min((samples - 3) / speed, (seconds + RELEASE) * SAMPLE_RATE)));
  for (let i = 0; i < out.length; i++) {
    const at = i * speed;
    const n = Math.floor(at);
    const x = at - n;
    // A smooth curve through four samples.
    const [a, b, c, d] = [source[n - 1] ?? 0, source[n], source[n + 1], source[n + 2]];
    const v = b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
    out[i] = v * gain * Math.min(1, (out.length - i) / (RELEASE * SAMPLE_RATE));
  }
  return out;
}

/** The cowbell of an old drum machine, in tune: two square waves a fifth apart, driven hard. */
function bell(note: number): Float32Array {
  const out = new Float32Array(Math.round(0.55 * SAMPLE_RATE));
  const f = midiToHz(note);
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    for (const [tone, level] of [[f, 1], [f * 1.5, 0.7]]) {
      for (let h = 1; h * tone < 9000 && h <= 11; h += 2) v += (level * Math.sin(2 * Math.PI * h * tone * t)) / h;
    }
    out[i] = Math.tanh(1.5 * v * (0.65 * Math.exp(-t * 30) + 0.5 * Math.exp(-t * 7))) * Math.min(1, t / 0.0015) * Math.min(1, (0.55 - t) / 0.05);
  }
  return normalize(out, 0.48);
}

/** Bass so low that phones cannot play it, driven until its overtones can be heard on them anyway. */
function sub(note: number, seconds: number): Float32Array {
  const length = Math.min(1, seconds) + 0.05;
  const out = new Float32Array(Math.round(length * SAMPLE_RATE));
  const f = midiToHz(note);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    phase += (2 * Math.PI * f * (1 + 1.2 * Math.exp(-t * 45))) / SAMPLE_RATE;
    const v = Math.sin(phase);
    out[i] = Math.tanh(3.2 * (v + 0.12 * v * v)) * Math.min(1, t / 0.003) * Math.exp(-t * 1.6) * Math.min(1, (length - t) / 0.05);
  }
  return normalize(out, 0.56);
}
