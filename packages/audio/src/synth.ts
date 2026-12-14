import { createRng } from "@reels/core";

export const SAMPLE_RATE = 48000;

export type Preset = "pluck" | "marimba" | "pop" | "shatter" | "chime" | "kick" | "whoosh";

const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

/** Renders one mono sound. Cached by key, so repeated notes cost nothing. */
const cache = new Map<string, Float32Array>();

export function synth(preset: Preset, note = 60): Float32Array {
  const key = `${preset}:${note}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out = build(preset, note);
  cache.set(key, out);
  return out;
}

function buffer(seconds: number): Float32Array {
  return new Float32Array(Math.ceil(seconds * SAMPLE_RATE));
}

function build(preset: Preset, note: number): Float32Array {
  const sr = SAMPLE_RATE;
  const f = midiToHz(note);
  switch (preset) {
    case "marimba": {
      // Bright mallet: fundamental plus the 4x and 10x partials of a tuned bar.
      const out = buffer(1.2);
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const attack = Math.min(1, t / 0.002);
        out[i] =
          attack *
          (Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 4.5) +
            0.35 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-t * 14) +
            0.1 * Math.sin(2 * Math.PI * f * 10 * t) * Math.exp(-t * 40));
      }
      return out;
    }
    case "pluck": {
      // Karplus-Strong string.
      const out = buffer(1.5);
      const period = Math.max(2, Math.round(sr / f));
      const rng = createRng(note, "pluck");
      const line = new Float32Array(period).map(() => rng.range(-1, 1));
      let idx = 0;
      for (let i = 0; i < out.length; i++) {
        const next = (idx + 1) % period;
        const v = 0.996 * 0.5 * (line[idx] + line[next]);
        out[i] = line[idx];
        line[idx] = v;
        idx = next;
      }
      return out;
    }
    case "pop": {
      const out = buffer(0.15);
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const freq = f * 2 * Math.exp(-t * 30) + f;
        out[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 40);
      }
      return out;
    }
    case "chime": {
      const out = buffer(2.2);
      const partials = [1, 2.76, 5.4, 8.93];
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        let v = 0;
        partials.forEach((m, k) => {
          v += (Math.sin(2 * Math.PI * f * m * t) * Math.exp(-t * (1.6 + k * 2.2))) / (k + 1.2);
        });
        out[i] = v * Math.min(1, t / 0.003);
      }
      return out;
    }
    case "shatter": {
      // Glassy noise burst with a few random high pings.
      const out = buffer(0.9);
      const rng = createRng(note, "shatter");
      const pings = Array.from({ length: 7 }, () => ({ f: rng.range(2500, 7000), at: rng.range(0, 0.25), d: rng.range(10, 25) }));
      let hp = 0;
      let prev = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const n = rng.range(-1, 1);
        hp = 0.85 * (hp + n - prev); // simple high-pass
        prev = n;
        let v = hp * Math.exp(-t * 9) * 0.7;
        for (const p of pings) {
          if (t >= p.at) v += 0.25 * Math.sin(2 * Math.PI * p.f * (t - p.at)) * Math.exp(-(t - p.at) * p.d);
        }
        out[i] = v;
      }
      return out;
    }
    case "kick": {
      const out = buffer(0.5);
      let phase = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        phase += (2 * Math.PI * (45 + 120 * Math.exp(-t * 35))) / sr;
        out[i] = Math.sin(phase) * Math.exp(-t * 7);
      }
      return out;
    }
    case "whoosh": {
      const out = buffer(0.8);
      const rng = createRng(note, "whoosh");
      let lp = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const env = Math.sin(Math.PI * Math.min(1, t / 0.8));
        const cutoff = 0.02 + 0.2 * env;
        lp += cutoff * (rng.range(-1, 1) - lp);
        out[i] = lp * env * 2.5;
      }
      return out;
    }
  }
}
