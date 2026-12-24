import { AUDIO_RATE } from "./media";

const SIZE = 1024;
const HOP = 240; // 10 ms

export interface SoundStats {
  /** Loudness of every tenth of a second, in dB below full scale. */
  level: number[];
  /** Start times of audible hits and notes. */
  onsets: number[];
  /** Longest silence, in seconds, and when it starts. */
  silence: { from: number; seconds: number };
  /** Share of the sound energy between 2 and 6 kHz, where ears are most sensitive and beeps get tiring. */
  sharp: number;
}

const QUIET_DB = -50;

export function measureSound(samples: Float32Array): SoundStats {
  const tenth = AUDIO_RATE / 10;
  const level: number[] = [];
  for (let at = 0; at + tenth <= samples.length; at += tenth) {
    let sum = 0;
    for (let i = at; i < at + tenth; i++) sum += samples[i] ** 2;
    level.push(Math.max(-90, 10 * Math.log10(sum / tenth + 1e-9)));
  }

  const silence = { from: 0, seconds: 0 };
  for (let i = 0; i < level.length; ) {
    let end = i;
    while (end < level.length && level[end] < QUIET_DB) end++;
    if ((end - i) / 10 > silence.seconds) Object.assign(silence, { from: i / 10, seconds: (end - i) / 10 });
    i = Math.max(end, i + 1);
  }

  // Rise in energy per frequency band, 100 times a second.
  const flux: number[] = [];
  let before = new Float32Array(SIZE / 2);
  let total = 0;
  let sharp = 0;
  const hz = AUDIO_RATE / SIZE;
  for (let at = 0; at + SIZE <= samples.length; at += HOP) {
    const now = spectrum(samples, at, SIZE);
    let rise = 0;
    for (let k = 2; k < now.length; k++) {
      const energy = now[k] ** 2;
      total += energy;
      if (k * hz >= 2000 && k * hz <= 6000) sharp += energy;
      rise += Math.max(0, Math.log1p(100 * now[k]) - Math.log1p(100 * before[k]));
    }
    flux.push(rise);
    before = now;
  }
  return { level, onsets: findOnsets(flux), silence, sharp: total ? sharp / total : 0 };
}

/** Peaks that stand out from the half second around them. */
function findOnsets(flux: number[]): number[] {
  const typical = [...flux].sort((a, b) => a - b)[Math.floor(flux.length * 0.5)] ?? 0;
  const onsets: number[] = [];
  for (let i = 1; i < flux.length - 1; i++) {
    if (flux[i] < flux[i - 1] || flux[i] <= flux[i + 1]) continue;
    const around = flux.slice(Math.max(0, i - 25), i + 25);
    const mean = around.reduce((a, b) => a + b, 0) / around.length;
    if (flux[i] < mean * 1.5 + typical * 0.5 + 2) continue;
    const time = (i * HOP + SIZE / 2) / AUDIO_RATE;
    if (time - (onsets.at(-1) ?? -1) >= 0.04) onsets.push(time);
  }
  return onsets;
}

/** Pitches drawn by `pitchMap`, in Hz: from a low bass note to the shine of a bell, in equal steps. */
export const PITCH = { low: 60, high: 8000, rows: 170 };
export const pitchRow = (hz: number) => (PITCH.rows - 1) * (1 - Math.log(hz / PITCH.low) / Math.log(PITCH.high / PITCH.low));

/**
 * How strong every pitch is over time, 0..255, row by row with high notes on top. A tune draws steps,
 * a beep that repeats draws a dotted flat line, and noise fills whole columns.
 */
export function pitchMap(samples: Float32Array, columns: number): Uint8Array {
  const LONG = 4096;
  const { low, high, rows } = PITCH;
  const map = new Uint8Array(columns * rows);
  const padded = new Float32Array(samples.length + LONG);
  padded.set(samples, LONG / 2);
  for (let c = 0; c < columns; c++) {
    const strengths = spectrum(padded, Math.floor((c / columns) * samples.length), LONG);
    for (let r = 0; r < rows; r++) {
      const bin = (row: number) => (low * (high / low) ** (1 - row / (rows - 1)) * LONG) / AUDIO_RATE;
      const from = Math.floor(bin(r + 0.5));
      let most = 0;
      for (let k = from; k <= Math.max(from, bin(r - 0.5)); k++) most = Math.max(most, strengths[k] ?? 0);
      map[r * columns + c] = Math.round(255 * Math.min(1, Math.max(0, 1 + (20 * Math.log10(most + 1e-9) + 15) / 50)));
    }
  }
  return map;
}

const windows = new Map<number, Float32Array>();

/** Strength of each frequency in the `size` samples from `at` on (radix-2 FFT, so `size` is a power of 2). */
function spectrum(samples: Float32Array, at: number, size: number): Float32Array<ArrayBuffer> {
  let window = windows.get(size);
  if (!window) windows.set(size, (window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))));
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let i = 0, j = 0; i < size; i++) {
    re[j] = samples[at + i] * window[i];
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
  }
  for (let len = 2; len <= size; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const cos = Math.cos(angle * k);
      const sin = Math.sin(angle * k);
      for (let i = k; i < size; i += len) {
        const j = i + len / 2;
        const r = re[j] * cos - im[j] * sin;
        const m = re[j] * sin + im[j] * cos;
        re[j] = re[i] - r;
        im[j] = im[i] - m;
        re[i] += r;
        im[i] += m;
      }
    }
  }
  return Float32Array.from({ length: size / 2 }, (_, k) => Math.hypot(re[k], im[k]) / (size / 4));
}
