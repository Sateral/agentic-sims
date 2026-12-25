/**
 * Makes `src/instruments.bin`: plays single notes of a sound collection and keeps what the bands in `@reels/tunes` need.
 *
 *   apt install fluidsynth fluid-soundfont-gm
 *   npx tsx packages/audio/tools/record-instruments.ts [collection.sf2]
 *
 * Only use a collection whose licence allows selling what is made with it, and name it in `NOTICES.md`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Instrument } from "@reels/core";
import { encode } from "../src/adpcm";
import { INSTRUMENTS_FILE, type Recordings } from "../src/instruments";

const COLLECTION = process.argv[2] ?? "/usr/share/sounds/sf2/FluidR3_GM.sf2";
const RATE = 32_000;
/** Semitones between recorded notes; the ones in between are played a little faster or slower. */
const STEP = 4;
/** Seconds between notes while recording, so that one has died away before the next. */
const GAP = 3;
const DRUMS = 9;

interface Take {
  program: number;
  /** General MIDI: lowest and highest note, or the drum's number. */
  notes: [low: number, high: number] | number;
  seconds: number;
}
const TAKES: Record<Exclude<Instrument, "bell" | "sub">, Take> = {
  honkytonk: { program: 3, notes: [36, 100], seconds: 1.26 },
  pizz: { program: 45, notes: [33, 93], seconds: 0.7 },
  strings: { program: 48, notes: [53, 93], seconds: 1.26 },
  clarinet: { program: 71, notes: [55, 95], seconds: 0.92 },
  bassoon: { program: 70, notes: [35, 67], seconds: 0.65 },
  piccolo: { program: 72, notes: [77, 105], seconds: 0.4 },
  trumpet: { program: 56, notes: [56, 88], seconds: 0.75 },
  muted: { program: 59, notes: [58, 82], seconds: 0.86 },
  trombone: { program: 57, notes: [43, 67], seconds: 0.86 },
  tuba: { program: 58, notes: [29, 65], seconds: 0.42 },
  horn: { program: 60, notes: [50, 74], seconds: 0.25 },
  xylophone: { program: 13, notes: [69, 105], seconds: 0.55 },
  glock: { program: 9, notes: [87, 99], seconds: 1 },
  accordion: { program: 21, notes: [53, 93], seconds: 1.26 },
  timpani: { program: 47, notes: [33, 49], seconds: 1 },
  kick: { program: 0, notes: 36, seconds: 0.4 },
  snare: { program: 0, notes: 38, seconds: 0.35 },
  hat: { program: 0, notes: 42, seconds: 0.2 },
  crash: { program: 0, notes: 49, seconds: 1.6 },
  tambourine: { program: 0, notes: 54, seconds: 0.35 },
  block: { program: 0, notes: 76, seconds: 0.2 },
  triangle: { program: 0, notes: 81, seconds: 1 },
  kick808: { program: 25, notes: 36, seconds: 0.5 },
  snare808: { program: 25, notes: 38, seconds: 0.3 },
  clap808: { program: 25, notes: 39, seconds: 0.4 },
  hat808: { program: 25, notes: 42, seconds: 0.15 },
  openhat808: { program: 25, notes: 46, seconds: 0.4 },
  bassdrum: { program: 48, notes: 36, seconds: 0.7 },
  orchsnare: { program: 48, notes: 38, seconds: 0.35 },
  cymbal: { program: 48, notes: 49, seconds: 1.6 },
  castanets: { program: 48, notes: 85, seconds: 0.25 },
};

const work = mkdtempSync(join(tmpdir(), "instruments-"));
const recordings: Recordings = { rate: RATE, notes: {} };
const parts: Uint8Array[] = [];
let size = 0;
for (const [name, { program, notes, seconds }] of Object.entries(TAKES)) {
  const drum = typeof notes === "number";
  const list = drum ? [notes] : Array.from({ length: Math.floor((notes[1] - notes[0]) / STEP) + 1 }, (_, i) => notes[0] + i * STEP);
  const sound = record(program, drum, list, seconds);
  list.forEach((note, i) => {
    const samples = trim(sound.subarray(i * GAP * RATE, (i + 1) * GAP * RATE), seconds);
    const { gain, bytes, step } = level(samples);
    (recordings.notes[name] ??= {})[drum ? 60 : note] = [size, samples.length, step, gain];
    parts.push(bytes);
    size += bytes.length;
  });
}
rmSync(work, { recursive: true });
const header = Buffer.from(JSON.stringify(recordings));
const length = Buffer.alloc(4);
length.writeUInt32LE(header.length);
writeFileSync(INSTRUMENTS_FILE, Buffer.concat([length, header, ...parts]));
console.log(`${parts.length} notes, ${((size + header.length) / 1e6).toFixed(2)} MB`);

/** Plays the notes one after another, `GAP` seconds apart, and returns them as one mono recording. */
function record(program: number, drum: boolean, notes: number[], seconds: number): Float32Array {
  const channel = drum ? DRUMS : 0;
  const ticks = (s: number) => Math.round(s * 960); // 480 a beat at 120 BPM
  const number = (n: number): number[] => (n < 128 ? [n] : [...number(n >> 7).map((b) => b | 128), n & 127]);
  const track = [0, 0xc0 | channel, program];
  let wait = 0;
  for (const note of notes) {
    track.push(...number(wait), 0x90 | channel, note, 104, ...number(ticks(seconds)), 0x80 | channel, note, 0);
    wait = ticks(GAP) - ticks(seconds);
  }
  track.push(...number(wait), 0xff, 0x2f, 0);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(track.length);
  const [midi, wav] = [join(work, "notes.mid"), join(work, "notes.raw")];
  writeFileSync(midi, Buffer.concat([Buffer.from("MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk", "latin1"), size, Buffer.from(track)]));
  execFileSync("fluidsynth", ["-ni", "-q", "-R", "0", "-C", "0", "-r", String(RATE), "-g", "0.5", "-T", "raw", "-O", "s16", "-F", wav, COLLECTION, midi], { stdio: "ignore" });
  const raw = readFileSync(wav);
  return Float32Array.from({ length: raw.length >> 2 }, (_, i) => (raw.readInt16LE(i * 4) + raw.readInt16LE(i * 4 + 2)) / 65536);
}

/** From just before the sound starts until it has been heard or has died away. */
function trim(sound: Float32Array, seconds: number): Float32Array {
  const peak = sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const start = Math.max(0, sound.findIndex((v) => Math.abs(v) > 0.03 * peak) - 16);
  const last = sound.findLastIndex((v) => Math.abs(v) > 0.004 * peak);
  const out = sound.slice(start, Math.min(last, start + Math.ceil((seconds + 0.06) * RATE)));
  const fade = 0.02 * RATE;
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

/** Makes instruments about equally loud to the ear, which hears highs better than lows. */
function level(samples: Float32Array) {
  const window = Math.round(0.12 * RATE);
  let sum = 0;
  let most = 0;
  const heard = samples.map((v, i) => (v + 4 * (2 / 3) * (v - (samples[i - 1] ?? 0))) ** 2);
  for (let i = 0; i < heard.length; i++) {
    sum += heard[i] - (heard[i - window] ?? 0);
    most = Math.max(most, sum / window);
  }
  const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * 1.02;
  return { ...encode(samples.map((v) => v / peak)), gain: Number(((0.16 * peak) / Math.sqrt(most)).toFixed(4)) };
}
