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
      const start = Math.round(ev.time * SAMPLE_RATE);
      const end = Math.min(frames, start + samples.length);
      for (let i = start; i < end; i++) {
        const v = samples[i - start];
        left[i] += v * gl;
        right[i] += v * gr;
      }
    }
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
