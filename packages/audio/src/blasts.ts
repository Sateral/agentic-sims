/** Weapons, made from noise and a few tones. Their tops are kept soft: they should thump, not hiss. */
import { createRng } from "@reels/core";
import { midiToHz, SAMPLE_RATE } from "./pitch";
import type { Preset } from "./synth";
import { normalize } from "./voice";

export const BLASTS: ReadonlySet<Preset> = new Set(["boom", "bang", "pump", "laser", "charge", "siren", "crackle"]);

const TAU = 2 * Math.PI;

export function blast(preset: Preset, note: number, seconds: number): Float32Array {
  const f = midiToHz(note);
  const rng = createRng(note, preset);
  const noise = () => rng.range(-1, 1);
  /** Fills a buffer from the time of each sample. */
  const make = (length: number, at: (t: number) => number) => {
    const out = new Float32Array(Math.ceil(length * SAMPLE_RATE));
    for (let i = 0; i < out.length; i++) out[i] = at(i / SAMPLE_RATE);
    return normalize(out);
  };
  /** Lets through what is below `cutoff` (0 to 1). */
  const lowpass = () => {
    let held = 0;
    return (v: number, cutoff: number) => (held += cutoff * (v - held));
  };
  switch (preset) {
    case "boom": {
      // A deep explosion that rolls away. The drive adds overtones, so that phones can play it too.
      const [one, two] = [lowpass(), lowpass()];
      let phase = 0;
      return make(seconds, (t) => {
        phase += (f * (1 + 2.5 * Math.exp(-t * 14))) / SAMPLE_RATE;
        const cutoff = 0.015 + 0.3 * Math.exp(-t * 9);
        const roar = two(one(noise(), cutoff), cutoff) * (0.8 + 0.2 * Math.sin(TAU * 7 * t)) * 5;
        const fade = Math.min(1, t / 0.003) * Math.exp((-t * 3.2) / seconds) * Math.min(1, (seconds - t) / (0.3 * seconds));
        return Math.tanh((roar + Math.sin(TAU * phase) * Math.exp((-t * 4) / seconds)) * 1.8) * fade;
      });
    }
    case "bang": {
      // A crack, then the echo of the shot.
      const [crack, body] = [lowpass(), lowpass()];
      return make(0.6, (t) => {
        const n = noise();
        return Math.tanh(crack(n, 0.45) * Math.exp(-t * 55) * 2.2 + body(n, 0.09) * Math.exp(-t * 11) * 4) * Math.min(1, t / 0.001);
      });
    }
    case "pump": {
      // Chk-chk.
      const [one, two] = [lowpass(), lowpass()];
      return make(0.32, (t) => {
        const n = noise();
        const click = (at: number, tone: number) => (t < at ? 0 : (0.6 * (one(n, 0.4) - two(n, 0.08)) + 0.4 * Math.sin(TAU * tone * t)) * Math.exp(-(t - at) * 48) * Math.min(1, (t - at) / 0.002));
        return click(0, 900) + click(0.15, 1250);
      });
    }
    case "laser": {
      // A fat, humming beam: detuned saws under a slowly turning filter.
      const [one, two] = [lowpass(), lowpass()];
      return make(seconds + 0.25, (t) => {
        let v = 0;
        for (const detune of [0.5, 0.996, 1.005, 2.01]) v += 2 * ((f * detune * t) % 1) - 1;
        const cutoff = 0.1 + 0.05 * Math.sin(TAU * 5 * t) + 0.25 * Math.exp(-t * 12);
        return two(one(v + 0.5 * noise(), cutoff), cutoff) * Math.min(1, t / 0.01) * Math.min(1, Math.max(0, (seconds + 0.25 - t) / 0.25));
      });
    }
    case "charge": {
      // Winds up over two octaves, trembling ever faster.
      let phase = 0;
      let tremble = 0;
      return make(seconds, (t) => {
        const part = t / seconds;
        phase += (f * 4 ** part) / SAMPLE_RATE;
        tremble += (5 + 17 * part) / SAMPLE_RATE;
        return (Math.sin(TAU * phase) + 0.3 * Math.sin(2 * TAU * phase)) * (0.75 + 0.25 * Math.sin(TAU * tremble)) * part ** 1.3 * Math.min(1, (seconds - t) / 0.02);
      });
    }
    case "siren": {
      // An old air raid siren, twice up and down.
      let phase = 0;
      return make(seconds, (t) => {
        phase += (f * 2 ** (0.45 * (1 - Math.cos((TAU * 2 * t) / seconds)))) / SAMPLE_RATE;
        return (Math.sin(TAU * phase) + 0.35 * Math.sin(2 * TAU * phase) + 0.15 * Math.sin(3 * TAU * phase)) * Math.min(1, t / 0.05) * Math.min(1, (seconds - t) / 0.12);
      });
    }
    case "crackle": {
      // A fire: a low rush with small snaps in it.
      const [rush, soft] = [lowpass(), lowpass()];
      let snap = 0;
      return make(seconds, (t) => {
        if (rng.next() < 26 / SAMPLE_RATE) snap = rng.range(0.4, 1);
        snap *= 0.9965;
        return (rush(noise(), 0.03) * 1.6 + soft(noise() * snap, 0.35)) * Math.min(1, t / 0.15) * Math.min(1, (seconds - t) / (0.5 * seconds));
      });
    }
    default:
      throw new Error(`No weapon sounds like ${preset}`);
  }
}
