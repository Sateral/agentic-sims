/** Deterministic random numbers. Simulations must use these, never Math.random. */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Random element of a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** -1 or 1. */
  sign(): number;
  /** A new independent stream derived from this one. */
  fork(label: string): Rng;
}

/** 32-bit FNV-1a hash of a string, used to derive stream seeds. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Create a seeded generator (sfc32). `stream` separates independent uses of one seed. */
export function createRng(seed: number, stream = "main"): Rng {
  let a = hashString(`${seed}:${stream}:a`);
  let b = hashString(`${seed}:${stream}:b`);
  let c = hashString(`${seed}:${stream}:c`);
  let d = (seed ^ hashString(stream)) >>> 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const rng: Rng = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
    fork: (label) => createRng((Math.floor(next() * 4294967296) ^ seed) >>> 0, `${stream}/${label}`),
  };
  return rng;
}

/** Luck that depends on nothing but `k` and `salt`: 0 to 1. For details that no plan needs to know about. */
export function scatter(k: number, salt = 0): number {
  // Whole numbers only: a sine differs in its last digits between Node and browsers.
  let h = Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(Math.round(salt * 1000) + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}
