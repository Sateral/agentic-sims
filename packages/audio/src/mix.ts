import { readFileSync } from "node:fs";
import type { SimEvent, SoundCue, SoundRule } from "@reels/core";
import { SAMPLE_RATE, synth } from "./synth";
import { decodeWav } from "./wav";

export interface MixOptions {
  events: SimEvent[];
  sounds: Record<string, SoundRule>;
  durationSeconds: number;
  /** Resolves `{ file }` cues to absolute paths. */
  resolveFile?: (file: string) => string;
  /** Master volume, default 0.9 */
  master?: number;
}

/** Turns an event log into a stereo track. Returns interleaved L/R floats. */
export function mixEvents(opts: MixOptions): Float32Array {
  const frames = Math.ceil(opts.durationSeconds * SAMPLE_RATE);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const send = new Float32Array(frames);
  let wet = false;
  const counts = new Map<string, number>();
  const files = new Map<string, Float32Array>();

  for (const ev of opts.events) {
    const rule = opts.sounds[ev.type];
    if (!rule) continue;
    const index = counts.get(ev.type) ?? 0;
    counts.set(ev.type, index + 1);
    const result = typeof rule === "function" ? rule(ev, index) : rule;
    if (!result) continue;
    for (const cue of Array.isArray(result) ? result : [result]) {
      const samples = cueSamples(cue, files, opts.resolveFile);
      const gain = cue.gain ?? 0.6;
      const pan = Math.max(-1, Math.min(1, cue.pan ?? 0));
      const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
      const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
      const room = gain * (cue.reverb ?? 0);
      wet ||= room > 0;
      const start = Math.round(ev.time * SAMPLE_RATE);
      const end = Math.min(frames, start + samples.length);
      for (let i = start; i < end; i++) {
        const v = samples[i - start];
        left[i] += v * gl;
        right[i] += v * gr;
        send[i] += v * room;
      }
    }
  }

  if (wet) {
    addReverb(send, left, 0);
    addReverb(send, right, 23); // slightly different room per ear, for width
  }

  // Soft limiter: loud moments compress instead of clipping.
  const master = opts.master ?? 0.9;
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

function cueSamples(cue: SoundCue, files: Map<string, Float32Array>, resolve?: (f: string) => string): Float32Array {
  if ("file" in cue) {
    const path = resolve ? resolve(cue.file) : cue.file;
    let data = files.get(path);
    if (!data) {
      data = decodeWav(readFileSync(path), SAMPLE_RATE);
      files.set(path, data);
    }
    return data;
  }
  return synth(cue.preset, cue.note);
}
