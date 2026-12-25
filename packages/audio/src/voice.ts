/**
 * A small singing synthesizer. A buzz at the sung pitch goes through the resonances ("formants") of a mouth, and
 * moving those from one shape to the next is what makes a vowel, or a "b" or "w" in front of it.
 */
import { createRng } from "@reels/core";
import { SAMPLE_RATE } from "./pitch";

/** Resonances of the mouth in Hz, lowest first. */
type Shape = readonly [number, number, number];

const U: Shape = [330, 760, 2400];
const O: Shape = [460, 860, 2500];
const A: Shape = [720, 1180, 2550];
const E: Shape = [530, 1720, 2500];
const I: Shape = [300, 2100, 2900];
/** Lips closed, sound through the nose. */
const M: Shape = [250, 1050, 2200];
/** Where the mouth is as it opens from a "b", and from a "d". */
const LIPS: Shape = [230, 700, 2200];
const TONGUE: Shape = [250, 1750, 2650];

interface Syllable {
  /** Mouth shapes, each with the time it is reached: seconds from the start, or a negative share of the length. */
  path: [at: number, shape: Shape][];
  /** Starts with closed lips or tongue: a quiet moment, then it bursts open. */
  stop?: boolean;
  /** Hums before this time, in seconds, and after `closes`. */
  hum?: number;
  /** Seconds of "sh" in front. */
  hiss?: number;
  /** Ends on closed lips: "m" hums on, "p" cuts off. */
  closes?: "m" | "p";
}

/** Shares of the length are written as negative numbers. */
export const SYLLABLES: Record<string, Syllable> = {
  doo: { path: [[0.02, TONGUE], [0.08, U]], stop: true },
  dee: { path: [[0.02, TONGUE], [0.06, I]], stop: true },
  bah: { path: [[0.02, LIPS], [0.07, A]], stop: true },
  bop: { path: [[0.02, LIPS], [0.06, A]], stop: true, closes: "p" },
  bom: { path: [[0.02, LIPS], [0.07, O], [-0.45, O], [-0.7, M]], stop: true, closes: "m" },
  ding: { path: [[0.02, TONGUE], [0.06, I], [-0.4, I], [-0.6, M]], stop: true, closes: "m" },
  wop: { path: [[0, U], [0.03, U], [0.1, A]], closes: "p" },
  wah: { path: [[0, U], [0.04, U], [0.16, A]] },
  wow: { path: [[0, U], [-0.35, A], [-0.6, A], [-1, U]] },
  yeah: { path: [[0, I], [0.05, I], [0.17, E], [-1, A]] },
  shoo: { path: [[0, U], [0.1, U]], hiss: 0.09 },
  no: { path: [[0, M], [0.06, M], [0.13, O], [-1, U]], hum: 0.06 },
  ooh: { path: [[0, U]] },
  aah: { path: [[0, A]] },
  meow: { path: [[0, M], [0.05, I], [-0.2, I], [-0.5, A], [-1, U]], hum: 0.04 },
};

const TABLE = 4096;
const SINE = Float32Array.from({ length: TABLE }, (_, i) => Math.sin((2 * Math.PI * i) / TABLE));
/** Samples between updates of the mouth shape. */
const BLOCK = 64;

export function sing(say: string, hz: number, seconds: number): Float32Array {
  const word = SYLLABLES[say];
  if (!word) throw new Error(`Nobody can sing "${say}", only ${Object.keys(SYLLABLES).join(", ")}`);
  const cat = say === "meow";
  const release = word.closes === "p" ? 0.012 : 0.07;
  const out = new Float32Array(Math.ceil((seconds + release) * SAMPLE_RATE));
  const rng = createRng(Math.round(hz), say);
  // Higher singers have smaller heads, and a cat's is smaller still.
  const head = cat ? 1.45 : Math.min(1.25, Math.max(0.88, (hz / 200) ** 0.18));
  const path = word.path.map(([at, shape]) => ({ at: at < 0 ? -at * seconds : at, shape }));
  const start = word.hiss ?? 0;

  let phase = 0;
  const loud: number[] = [];
  const goal: number[] = [];
  let hiss = 0;
  let last = 0;
  for (let at = 0; at < out.length; at += BLOCK) {
    const t = at / SAMPLE_RATE;
    const [f1, f2, f3] = shapeAt(path, t);

    // Slide up into the note, then vibrato once it is held. A cat slides from further away and lets the end fall.
    const bend = cat
      ? -4 * Math.max(0, 1 - t / (0.25 * seconds)) ** 1.5 - 5 * Math.max(0, t / seconds - 0.65) ** 1.2 + 0.25 * Math.sin(2 * Math.PI * 6 * t)
      : -1.2 * Math.exp(-t / 0.035) + 0.3 * Math.min(1, Math.max(0, (t - 0.22) / 0.25)) * Math.sin(2 * Math.PI * 5.6 * t);
    const pitch = hz * 2 ** (bend / 12);

    let level = Math.min(1, Math.max(0, t - start) / 0.018) * Math.min(1, Math.max(0, (seconds + release - t) / release));
    if (word.stop && t < 0.025) level *= 0.15;
    const humming = t < (word.hum ?? 0) || (word.closes === "m" && t > seconds * 0.7);
    if (humming) level *= 0.55;
    level *= 0.75 + 0.25 * Math.exp(-t / 0.15);

    const count = Math.min(60, Math.floor(7500 / pitch));
    for (let h = 1; h <= Math.max(count, loud.length); h++) {
      const f = h * pitch;
      const tone = h <= count ? resonance(f, f1 * head, 90) * resonance(f, f2 * head, 110) * resonance(f, f3 * head, 170) : 0;
      goal[h - 1] = (level * tone * (humming && f > 900 ? 0.15 : 1)) / h ** 0.9;
      loud[h - 1] ??= 0;
    }
    const step = pitch / SAMPLE_RATE;
    const end = Math.min(out.length, at + BLOCK);
    for (let h = 1; h <= loud.length; h++) {
      const slope = (goal[h - 1] - loud[h - 1]) / BLOCK;
      let gain = loud[h - 1];
      if (gain < 1e-5 && slope <= 0) continue;
      for (let i = at, p = phase * h * TABLE, d = step * h * TABLE; i < end; i++, p += d, gain += slope) out[i] += SINE[p & (TABLE - 1)] * gain;
      loud[h - 1] = goal[h - 1];
    }
    phase = (phase + step * BLOCK) % 1;

    // "sh", and the small puff as a "d" or "b" opens.
    const puff = t < start ? 0.5 * Math.sin((Math.PI * t) / start) : word.stop && t >= 0.018 && t < 0.03 ? 0.35 : 0;
    if (puff) {
      for (let i = at; i < end; i++) {
        const n = rng.range(-1, 1);
        hiss += 0.45 * (n - last - hiss);
        last = n;
        out[i] += hiss * puff;
      }
    }
  }
  return normalize(out);
}

function shapeAt(path: { at: number; shape: Shape }[], t: number): Shape {
  const next = path.findIndex((p) => p.at > t);
  if (next < 0) return path[path.length - 1].shape;
  if (next === 0) return path[0].shape;
  const [a, b] = [path[next - 1], path[next]];
  const x = (t - a.at) / (b.at - a.at);
  const ease = x * x * (3 - 2 * x);
  return a.shape.map((f, i) => f + (b.shape[i] - f) * ease) as unknown as Shape;
}

/** How much a resonance at `center` lets through at `f`. */
export function resonance(f: number, center: number, width: number): number {
  const r = f / center;
  return 1 / Math.hypot(1 - r * r, (r * width) / center);
}

/** Gives every sound the same loudest sample, so that instruments start out about equally loud. */
export function normalize(out: Float32Array, loudest = 0.8): Float32Array {
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);
  for (let i = 0; i < out.length; i++) out[i] *= loudest / peak;
  return out;
}
