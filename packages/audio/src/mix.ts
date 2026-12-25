import type { SimEvent, SoundCue, SoundRule } from "@reels/core";
import { loudness } from "./loudness";
import { SAMPLE_RATE } from "./pitch";
import { play } from "./instruments";
import { synth } from "./synth";

export interface MixOptions {
  events: SimEvent[];
  sounds: Record<string, SoundRule>;
  /** The settings of the video, for rules that depend on them. */
  params?: Record<string, unknown>;
  durationSeconds: number;
  /** Reads the sample of a `{ file }` cue, as mono floats at SAMPLE_RATE. */
  loadFile?: (file: string) => Float32Array;
}

/** Left, right and what goes to the reverb. */
type Bus = [Float32Array, Float32Array, Float32Array];

/** What YouTube turns loud videos down to is -14 LUFS. The limiter takes off a little more. */
const LOUDNESS = -13.5;
const MOST_GAIN = 4;
/** Level of the backing music during a hush, and how fast it leaves and returns. */
const HUSHED = 0.04;
const HUSH_FADE = 0.03;

/** Turns an event log into a stereo track. Returns interleaved L/R floats. */
export function mixEvents(opts: MixOptions): Float32Array {
  const frames = Math.ceil(opts.durationSeconds * SAMPLE_RATE);
  const bus = (): Bus => [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
  const main = bus();
  let music: Bus | null = null;
  const hushes: { from: number; to: number }[] = [];
  let wet = false;
  const counts = new Map<string, number>();
  const files = new Map<string, Float32Array>();

  for (const ev of opts.events) {
    const rule = opts.sounds[ev.type];
    if (!rule) continue;
    const index = counts.get(ev.type) ?? 0;
    counts.set(ev.type, index + 1);
    const result = typeof rule === "function" ? rule(ev, index, opts.params ?? {}) : rule;
    if (!result) continue;
    for (const cue of Array.isArray(result) ? result : [result]) {
      if ("hush" in cue) {
        hushes.push({ from: ev.time, to: ev.time + cue.hush });
        continue;
      }
      const samples = cueSamples(cue, files, opts.loadFile);
      const gain = cue.gain ?? 0.6;
      const pan = Math.max(-1, Math.min(1, cue.pan ?? 0));
      const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
      const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
      const room = gain * (cue.reverb ?? 0);
      wet ||= room > 0;
      const [left, right, send] = cue.music ? (music ??= bus()) : main;
      const start = Math.round((ev.time + (cue.delay ?? 0)) * SAMPLE_RATE);
      const end = Math.min(frames, start + samples.length);
      for (let i = start; i < end; i++) {
        const v = samples[i - start];
        left[i] += v * gl;
        right[i] += v * gr;
        send[i] += v * room;
      }
    }
  }

  const [left, right, send] = main;
  if (music) {
    let level = 1;
    for (let i = 0, t = 0; i < frames; i++, t += 1 / SAMPLE_RATE) {
      const goal = hushes.some((h) => t >= h.from && t < h.to) ? HUSHED : 1;
      level += (goal - level) / (HUSH_FADE * SAMPLE_RATE);
      left[i] += music[0][i] * level;
      right[i] += music[1][i] * level;
      send[i] += music[2][i] * level;
    }
  }
  if (wet) {
    addReverb(send, left, 0);
    addReverb(send, right, 23); // slightly different room per ear, for width
  }

  // Every video ends up about equally loud, whatever plays in it. A soft limiter compresses loud moments instead of clipping.
  const master = Math.min(MOST_GAIN, 10 ** ((LOUDNESS - loudness(left, right)) / 20));
  const out = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    out[i * 2] = Math.tanh(left[i] * master);
    out[i * 2 + 1] = Math.tanh(right[i] * master);
  }
  return out;
}

/** Small Schroeder reverb: parallel damped echoes smeared by two all-pass filters. */
function addReverb(input: Float32Array, out: Float32Array, spread: number): void {
  const combs = [1617, 1781, 1949, 2113].map((n) => ({ line: new Float32Array(n + spread), at: 0, damp: 0 }));
  const smears = [605, 241].map((n) => ({ line: new Float32Array(n + spread), at: 0 }));
  for (let i = 0; i < input.length; i++) {
    let v = 0;
    for (const c of combs) {
      const echo = c.line[c.at];
      c.damp += 0.6 * (echo - c.damp);
      c.line[c.at] = input[i] + c.damp * 0.82;
      c.at = (c.at + 1) % c.line.length;
      v += echo * 0.25;
    }
    for (const s of smears) {
      const held = s.line[s.at];
      const mixed = v + held * 0.5;
      s.line[s.at] = mixed;
      s.at = (s.at + 1) % s.line.length;
      v = held - mixed * 0.5;
    }
    out[i] += v;
  }
}

function cueSamples(cue: Exclude<SoundCue, { hush: number }>, files: Map<string, Float32Array>, load: MixOptions["loadFile"]): Float32Array {
  if ("file" in cue) {
    let data = files.get(cue.file);
    if (!data) {
      if (!load) throw new Error("Sound files cannot be played here, only the built-in sounds");
      data = load(cue.file);
      files.set(cue.file, data);
    }
    return data;
  }
  if ("instrument" in cue) return play(cue.instrument, cue.note, cue.seconds);
  return synth(cue.preset, cue.note, cue.seconds, cue.say);
}
