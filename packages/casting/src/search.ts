import {
  DEFAULT_FINISH_WINDOW,
  PHYSICS_HZ,
  resolveParams,
  resolveVideo,
  SimRun,
  type Overrides,
  type SimulationDefinition,
  type Standing,
} from "@reels/core";
import { SAMPLES } from "./contest";
import { dramaOf, type Drama } from "./drama";

export interface Ending {
  seed: number;
  /** Seconds until the simulation finishes. */
  finishTime: number;
  /** Whether that is inside the simulation's finish window. */
  fits: boolean;
  drama: Drama;
}

/**
 * Plays one seed without drawing it. Null when it cannot start, or is not finished after `within` seconds,
 * which is normally the longest allowed video.
 */
export function endingOf(def: SimulationDefinition, seed: number, params?: Overrides, within = resolveVideo(def).maxSeconds): Ending | null {
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
  let run: SimRun;
  try {
    // One frame per sample. Results do not depend on the frame rate.
    run = new SimRun(def, { seed, params, video: { fps: SAMPLES } });
  } catch {
    return null; // some seeds have no valid starting state, such as no solvable maze
  }
  const standings: Standing[][] = [];
  const watch = () => def.standings && standings.push(def.standings(run.state));
  watch();
  while (run.finishTime === null && run.time < within) {
    run.advanceFrame();
    watch();
  }
  const { finishTime } = run;
  if (finishTime === null || finishTime > within) return null;
  return { seed, finishTime, fits: finishTime >= min && finishTime <= max, drama: dramaOf(standings, finishTime) };
}

export interface SearchResult {
  /** The first ending that fits and is not dull (else the least dull that fits), else the one closest to fitting, else null when no run finishes in time. */
  ending: Ending | null;
  /** Value picked for the simulation's `pace` parameter to get there, if it was needed. */
  tuned: Overrides;
}

/** How far to look for runs of the kind that `casting.keep` asks for. */
const MOST_SEEDS = 10_000;
/** After this many dull runs the settings are to blame, not the luck, and the least dull one is taken. */
const MOST_DULL = 6;

/**
 * Looks for a seed from `from` on that makes a good video: the first of a good length that is not dull
 * (see `casting`). It takes no better one than that, as videos should differ by luck. Tries other values of the `pace` parameter (unless it was chosen) before giving
 * up on the length. Yields after each run, so a caller in the browser can spread the work out.
 *
 * `previous` is what was found before a setting changed. It is kept, without searching, when it still plays out
 * the same, as it does when only a colour changed.
 */
export function* searchSeed(def: SimulationDefinition, from: number, overrides: Overrides, previous?: SearchResult): Generator<void, SearchResult> {
  if (previous?.ending && Object.keys(previous.tuned).every((key) => !(key in overrides))) {
    const { ending, tuned } = previous;
    const now = endingOf(def, ending.seed, { ...overrides, ...tuned });
    if (now && now.finishTime === ending.finishTime && now.drama.score === ending.drama.score) return previous;
  }
  const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
  const missBy = (t: number) => Math.max(min - t, t - max);
  let closest: SearchResult = { ending: null, tuned: {} };

  const { dull = 0, keep = [] } = def.casting ?? {};
  const kindOf = (params: Overrides) => JSON.stringify(keep.map((key) => params[key]));

  const attempts: { tuned: Overrides; seeds: number }[] = [{ tuned: {}, seeds: 40 }];
  if (def.pace && !(def.pace.param in overrides)) {
    const { param, values } = def.pace;
    const usual = Number(resolveParams(def, from, overrides)[param]);
    const nearest = [...values].sort((a, b) => Math.abs(a - usual) - Math.abs(b - usual));
    attempts.push(...nearest.map((value) => ({ tuned: { [param]: value }, seeds: 8 })));
  }

  for (const { tuned, seeds } of attempts) {
    const params = { ...overrides, ...tuned };
    let kind: string;
    try {
      kind = kindOf(resolveParams(def, from, params));
    } catch {
      continue; // this pace contradicts what was chosen
    }
    let best: Ending | null = null;
    let played = 0;
    let skipped = 0;
    for (let seed = from; played < seeds && seed < from + MOST_SEEDS; seed++) {
      if (seed !== from && keep.length > 0 && kindOf(resolveParams(def, seed, params)) !== kind) continue;
      played++;
      // Once one fits, runs that take too long no longer matter.
      const ending = endingOf(def, seed, params, best ? max : undefined);
      if (ending?.fits) {
        if (!best || ending.drama.score > best.drama.score) best = ending;
        if (ending.drama.score >= dull || ++skipped === MOST_DULL) break;
      } else if (ending && (!closest.ending || missBy(ending.finishTime) < missBy(closest.ending.finishTime))) {
        closest = { ending, tuned };
      }
      yield;
    }
    if (best) return { ending: best, tuned };
  }
  return closest;
}

/** `searchSeed` in one go. */
export function pickSeed(def: SimulationDefinition, from: number, overrides: Overrides = {}): SearchResult {
  const search = searchSeed(def, from, overrides);
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}
