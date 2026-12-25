/** IMA ADPCM: 4 bits per sample instead of 16. Old and simple, so it sounds the same in Node and in every browser. */
const STEPS = Float64Array.from({ length: 89 }, (_, i) => Math.min(32767, Math.round(7 * 1.1 ** i)));
const CHANGE = [-1, -1, -1, -1, 2, 4, 6, 8];

interface Coder {
  value: number;
  step: number;
}

function next(state: Coder, code: number): number {
  const step = STEPS[state.step];
  const move = (step * (2 * (code & 7) + 1)) / 8;
  state.value = Math.max(-32768, Math.min(32767, Math.round(state.value + (code & 8 ? -move : move))));
  state.step = Math.max(0, Math.min(88, state.step + CHANGE[code & 7]));
  return state.value;
}

/** `step` says how loud the sound starts. */
export function decode(bytes: Uint8Array, count: number, step: number): Float32Array {
  const state = { value: 0, step };
  return Float32Array.from({ length: count }, (_, i) => next(state, (bytes[i >> 1] >> (i % 2 ? 4 : 0)) & 15) / 32768);
}

export function encode(samples: Float32Array): { bytes: Uint8Array; step: number } {
  const pack = (step: number, count: number) => {
    const state = { value: 0, step };
    const bytes = new Uint8Array(Math.ceil(count / 2));
    let error = 0;
    for (let i = 0; i < count; i++) {
      const want = samples[i] * 32767;
      const off = want - state.value;
      const code = (off < 0 ? 8 : 0) | Math.min(7, Math.floor((Math.abs(off) * 4) / STEPS[state.step]));
      bytes[i >> 1] |= code << (i % 2 ? 4 : 0);
      error += (next(state, code) - want) ** 2;
    }
    return { bytes, step, error };
  };
  // Every start is tried on the first moment of the sound.
  const best = Array.from({ length: 23 }, (_, i) => pack(i * 4, Math.min(400, samples.length))).reduce((a, b) => (b.error < a.error ? b : a));
  return pack(best.step, samples.length);
}
