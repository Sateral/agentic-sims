import { SimRun, type SimulationDefinition } from "@reels/core";

export interface ScanHit {
  seed: number;
  finishTime: number | null;
  events: number;
}

/**
 * Runs the simulation logic (no drawing) for many seeds. A 60 s simulation
 * takes milliseconds this way, so we can pick seeds whose ending lands where
 * we want before spending minutes on a render.
 */
export function scanSeeds(def: SimulationDefinition, from: number, count: number, params?: Record<string, unknown>): ScanHit[] {
  const hits: ScanHit[] = [];
  for (let seed = from; seed < from + count; seed++) {
    const run = new SimRun(def, { seed, params }).runToEnd();
    hits.push({ seed, finishTime: run.finishTime, events: run.events.length });
  }
  return hits;
}

/** First seed from `from` on that finishes within the window; stops as soon as it finds one. */
export function findSeed(
  def: SimulationDefinition,
  from: number,
  count: number,
  [min, max]: readonly [number, number],
  params?: Record<string, unknown>,
): ScanHit | undefined {
  for (let seed = from; seed < from + count; seed++) {
    const [hit] = scanSeeds(def, seed, 1, params);
    if (hit.finishTime !== null && hit.finishTime >= min && hit.finishTime <= max) return hit;
  }
}
