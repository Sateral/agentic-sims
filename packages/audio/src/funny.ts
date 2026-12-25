/** Instruments that are hard to take seriously. All are made from scratch, so nobody else holds rights to them. */
import { createRng } from "@reels/core";
import { midiToHz, SAMPLE_RATE } from "./pitch";
import type { Preset } from "./synth";
import { normalize, resonance } from "./voice";

export const FUNNY: ReadonlySet<Preset> = new Set(["kazoo", "tuba", "trombone", "recorder", "accordion", "honk", "boing", "slide", "wood", "splash", "beep"]);

const TAU = 2 * Math.PI;
const buffer = (seconds: number) => new Float32Array(Math.ceil(seconds * SAMPLE_RATE));
/** Fades in and out, in seconds. */
const swell = (t: number, seconds: number, attack: number, release: number) => Math.min(1, t / attack) * Math.min(1, Math.max(0, (seconds + release - t) / release));

/** A buzzing tone whose colour is given per harmonic, and may change over time. */
function reed(seconds: number, release: number, hz: (t: number) => number, color: (f: number, t: number) => number, level: (t: number) => number): Float32Array {
  const out = buffer(seconds + release);
  const BLOCK = 96;
  let phase = 0;
  let loud: number[] = [];
  for (let at = 0; at < out.length; at += BLOCK) {
    const t = at / SAMPLE_RATE;
    const f = hz(t);
    const count = Math.min(40, Math.floor(8000 / f));
    const goal = Array.from({ length: Math.max(count, loud.length) }, (_, k) => (k < count ? (color(f * (k + 1), t) * level(t)) / (k + 1) : 0));
    const end = Math.min(out.length, at + BLOCK);
    goal.forEach((to, k) => {
      const from = loud[k] ?? 0;
      for (let i = at; i < end; i++) {
        const x = (i - at) / BLOCK;
        out[i] += Math.sin(TAU * (k + 1) * (phase + (f * (i - at)) / SAMPLE_RATE)) * (from + (to - from) * x);
      }
    });
    loud = goal;
    phase = (phase + (f * BLOCK) / SAMPLE_RATE) % 1;
  }
  return out;
}

export function funny(preset: Preset, note: number, seconds: number): Float32Array {
  const f = midiToHz(note);
  const rng = createRng(note, preset);
  const cents = (c: number) => 2 ** (c / 1200);
  switch (preset) {
    case "kazoo": {
      // Someone humming into a buzzing membrane: nasal, and late to reach the note.
      const out = reed(
        seconds, 0.04,
        (t) => f * cents(-170 * Math.exp(-t / 0.03) + 28 * Math.sin(TAU * 6.2 * t) * Math.min(1, t / 0.2)),
        (h) => 0.25 + 0.9 * resonance(h, 950, 420) + 0.8 * resonance(h, 2300, 700),
        (t) => swell(t, seconds, 0.015, 0.04),
      );
      for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.4);
      return normalize(out);
    }
    case "tuba": {
      // Fat and round, with a "blat" at the start that phones can play too.
      return normalize(reed(
        seconds, 0.08,
        (t) => f * cents(-120 * Math.exp(-t / 0.02)),
        (h, t) => 1 / (1 + (h / (260 + 900 * Math.exp(-t / 0.06))) ** 2) + 0.12,
        (t) => swell(t, seconds, 0.012, 0.08) * (0.6 + 0.4 * Math.exp(-t / 0.1)),
      ));
    }
    case "trombone": {
      // A plunger over the bell opens and closes: "wah".
      return normalize(reed(
        seconds, 0.08,
        (t) => f * cents(-60 * Math.exp(-t / 0.05) + (seconds > 0.5 ? 45 : 0) * Math.sin(TAU * 5 * t) - (seconds > 0.5 ? 130 * (t / seconds) ** 2 : 0)),
        (h, t) => 0.12 + 1.4 * resonance(h, 380 + 900 * Math.sin(Math.PI * Math.min(1, t / Math.min(seconds, 0.5))), 320),
        (t) => swell(t, seconds, 0.03, 0.08),
      ));
    }
    case "recorder": {
      // First week of music class: never quite in tune, and the breath gives out.
      const off = rng.range(-38, 30);
      const out = buffer(seconds + 0.05);
      let phase = 0;
      let air = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SAMPLE_RATE;
        const chiff = Math.exp(-t / 0.025);
        phase += (f * cents(off + 60 * chiff + 14 * Math.sin(TAU * 4.3 * t) - 30 * (t / seconds) ** 3)) / SAMPLE_RATE;
        air += 0.3 * (rng.range(-1, 1) - air);
        const tone = Math.sin(TAU * phase) + 0.16 * Math.sin(2 * TAU * phase) + (0.12 + 0.5 * chiff) * Math.sin(3 * TAU * phase);
        out[i] = (tone + air * (0.12 + 0.8 * chiff)) * swell(t, seconds, 0.012, 0.05);
      }
      return normalize(out);
    }
    case "accordion": {
      // Two reeds a little apart, so it wobbles.
      const reeds = [-9, 9].map((c) => reed(seconds, 0.03, () => f * cents(c), (h) => 0.35 + 0.8 * resonance(h, 1300, 900), (t) => swell(t, seconds, 0.012, 0.03)));
      return normalize(reeds[0].map((v, i) => v + reeds[1][i]));
    }
    case "honk": {
      // A rubber bulb horn: squeezed, then let go.
      return normalize(reed(
        0.2, 0.05,
        (t) => f * cents(-250 * Math.exp(-t / 0.015) - 500 * Math.max(0, t - 0.15) / 0.1),
        (h) => 0.2 + resonance(h, 700, 200) + 0.7 * resonance(h, 1900, 500),
        (t) => swell(t, 0.2, 0.006, 0.05),
      ));
    }
    case "boing": {
      // A spring: the pitch wobbles, ever faster and smaller.
      const out = buffer(0.75);
      let phase = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SAMPLE_RATE;
        phase += (f * 2 ** (0.55 * Math.exp(-t * 4) * Math.sin(TAU * (9 * t + 9 * t * t)) + 0.5 * t)) / SAMPLE_RATE;
        out[i] = (Math.sin(TAU * phase) + 0.4 * Math.sin(3 * TAU * phase) + 0.2 * Math.sin(5 * TAU * phase)) * Math.min(1, t / 0.004) * Math.exp(-t * 5);
      }
      return normalize(out);
    }
    case "slide": {
      // A slide whistle that ends on `note`, an octave and a bit from where it starts. Negative seconds go down.
      const length = Math.abs(seconds);
      const out = buffer(length + 0.05);
      let phase = 0;
      let air = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SAMPLE_RATE;
        const left = 1 - Math.min(1, t / length) ** 1.4;
        phase += (f * 2 ** ((seconds < 0 ? 1.4 : -1.4) * left) * cents(20 * Math.sin(TAU * 7 * t))) / SAMPLE_RATE;
        air += 0.4 * (rng.range(-1, 1) - air);
        out[i] = (Math.sin(TAU * phase) + 0.1 * Math.sin(2 * TAU * phase) + 0.12 * air) * swell(t, length, 0.02, 0.05);
      }
      return normalize(out);
    }
    case "beep": {
      // What a computer from 1980 calls music: a square wave, switched on and off.
      return normalize(reed(seconds, 0.02, () => f, (h) => (Math.round(h / f) % 2) / (1 + (h / 2600) ** 2), (t) => swell(t, seconds, 0.003, 0.02) * (0.6 + 0.4 * Math.exp(-t / 0.06))));
    }
    case "wood": {
      const out = buffer(0.09);
      for (let i = 0; i < out.length; i++) {
        const t = i / SAMPLE_RATE;
        out[i] = (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 2.42 * t)) * Math.min(1, t / 0.001) * Math.exp(-t * 60);
      }
      return normalize(out);
    }
    case "splash": {
      // A small, cheap cymbal, kept dull enough not to hiss.
      const out = buffer(0.9);
      let low = 0;
      let soft = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SAMPLE_RATE;
        const n = rng.range(-1, 1);
        low += 0.25 * (n - low);
        soft += 0.5 * (n - low - soft);
        out[i] = soft * Math.min(1, t / 0.002) * Math.exp(-t * 6);
      }
      return normalize(out);
    }
    default:
      throw new Error(`No instrument called ${preset}`);
  }
}
