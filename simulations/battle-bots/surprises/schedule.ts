import type { Rng } from "@reels/core";
import type { Surprise } from "./surprise";

/** A surprise, and the second of the fight at which it comes if the fight lasts that long. */
export interface Planned {
  at: number;
  kind: Surprise;
}

/** Between these two, one can come at any time, but not right after another. */
const EARLIEST = 5;
const LATEST = 32;
const APART = 8;

/** Leaves the times to luck. The surprises keep their order. */
export function planVisits(kinds: Surprise[], rng: Rng): Planned[] {
  const free = LATEST - EARLIEST - (kinds.length - 1) * APART;
  const times = kinds.map(() => rng.range(0, free)).sort((a, b) => a - b);
  return kinds.map((kind, i) => ({ kind, at: EARLIEST + times[i] + i * APART }));
}
