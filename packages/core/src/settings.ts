import { DEFAULT_FINISH_WINDOW, resolveParams, resolveVideo, SimRun } from "./runner";
import type { SimulationDefinition } from "./types";

/** Parameters someone chose, least recently changed first. Everything else follows the seed. */
export type Overrides = Record<string, unknown>;

/**
 * Applies one choice on top of earlier ones. The new value always wins: an earlier choice that
 * contradicts it is released and goes back to following the seed. Releases as few as it can,
 * preferring the oldest.
 */
export function chooseParam(
  def: SimulationDefinition,
  seed: number,
  overrides: Overrides,
  key: string,
  value: unknown,
): { overrides: Overrides; released: string[] } {
  const earlier = Object.entries(overrides).filter(([k]) => k !== key);
  const without = (released: string[]) => ({ ...Object.fromEntries(earlier.filter(([k]) => !released.includes(k))), [key]: value });
  const keys = earlier.map(([k]) => k);
  // Nothing, then any single one, then the oldest two, three, and so on.
  const options = [[], ...keys.map((k) => [k]), ...keys.map((_, i) => keys.slice(0, i + 1)).slice(1)];
  for (const released of options) {
    const next = without(released);
    try {
      resolveParams(def, seed, next);
      return { overrides: next, released };
    } catch {
      // still contradictory
    }
  }
  throw new Error(`${key} cannot be ${String(value)}`);
}

export interface Ending {
  seed: number;
  /** Seconds until the simulation finishes. */
  finishTime: number;
  /** Whether that is inside the simulation's finish window. */
  fits: boolean;
}

/** Plays one seed without drawing it. Null when it cannot start, or is not finished by the longest allowed video. */
export function endingOf(def: SimulationDefinition, seed: number, params?: Overrides): Ending | null {
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
  let run: SimRun;
  try {
    run = new SimRun(def, { seed, params });
  } catch {
    return null; // some seeds have no valid starting state, such as no solvable maze
  }
  const { finishTime } = run.runToEnd();
  if (finishTime === null || finishTime > resolveVideo(def).maxSeconds) return null;
  return { seed, finishTime, fits: finishTime >= min && finishTime <= max };
}

export interface SearchResult {
  /** The first ending that fits, else the closest one, else null when no run finishes in time. */
  ending: Ending | null;
  /** Value picked for the simulation's `pace` parameter to get there, if it was needed. */
  tuned: Overrides;
}

/**
 * Looks for a seed from `from` on whose video has a good length. Tries other values of the `pace`
 * parameter (unless it was chosen) before giving up. Yields after each attempt, so a caller in the
 * browser can spread the work out.
 */
export function* searchSeed(def: SimulationDefinition, from: number, overrides: Overrides): Generator<void, SearchResult> {
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
  const missBy = (t: number) => Math.max(min - t, t - max);
  let best: SearchResult = { ending: null, tuned: {} };

  const attempts: { tuned: Overrides; seeds: number }[] = [{ tuned: {}, seeds: 40 }];
  if (def.pace && !(def.pace.param in overrides)) {
    const { param, values } = def.pace;
    const usual = Number(resolveParams(def, from, overrides)[param]);
    const nearest = [...values].sort((a, b) => Math.abs(a - usual) - Math.abs(b - usual));
    attempts.push(...nearest.map((value) => ({ tuned: { [param]: value }, seeds: 8 })));
  }

  for (const { tuned, seeds } of attempts) {
    const params = { ...overrides, ...tuned };
    try {
      resolveParams(def, from, params);
    } catch {
      continue; // this pace contradicts what was chosen
    }
    for (let seed = from; seed < from + seeds; seed++) {
      const ending = endingOf(def, seed, params);
      if (ending?.fits) return { ending, tuned };
      if (ending && (!best.ending || missBy(ending.finishTime) < missBy(best.ending.finishTime))) best = { ending, tuned };
      yield;
    }
  }
  return best;
}
