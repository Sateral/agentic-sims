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

export function pickSeed(hits: ScanHit[], min: number, max: number): ScanHit | undefined {
  return hits.find((h) => h.finishTime !== null && h.finishTime >= min && h.finishTime <= max);
}
