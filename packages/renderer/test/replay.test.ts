import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun } from "@reels/core";
import { getSimulation } from "../src/discover";

/**
 * Renders from production, with what they recorded at the time. A video is only kept as its seed and
 * settings, so if one of these changes, old videos can no longer be made again. When a change to a
 * simulation is meant to do that, replace its entry with the new numbers in the same commit.
 */
const RENDERS: { sim: string; seed: number; params?: Record<string, unknown>; finishTime: number; events: Record<string, number> }[] = [
  { sim: "ring-escape", seed: 268974, finishTime: 28.7, events: { bounce: 142, escape: 16, finish: 1 } },
  { sim: "ring-escape", seed: 57705, finishTime: 45.84583333333333, events: { bounce: 107, escape: 16, finish: 1 } },
  { sim: "ring-escape", seed: 98940, finishTime: 33.43333333333333, events: { bounce: 176, escape: 16, finish: 1 } },
  { sim: "ring-escape", seed: 947385, params: { balls: 5 }, finishTime: 25.058333333333334, events: { bounce: 266, escape: 18, finish: 1 } },
  { sim: "marble-round", seed: 992480, params: { music: "calm" }, finishTime: 25.604166666666668, events: { run: 6, note: 140, chord: 24, finish: 1, release: 4 } },
  {
    sim: "maze-race",
    seed: 945758,
    params: { song: 604, cells: 18, first: "astar", second: "greedy", winner: "any", branching: 0.15, raceSeconds: 18 },
    finishTime: 19.495833333333334,
    events: { go: 1, beat: 144, lead: 5, count: 3, found: 2, finish: 1, resolve: 1 },
  },
  { sim: "territory-battle", seed: 966782, params: { size: 40, first: "bfs", second: "hunter", third: "rim", fourth: "random", winner: "second", ending: "plain", cats: 0, duel: "even", taken: "open", rampages: "off" }, finishTime: 43.5, events: { go: 1, out: 3, beat: 336, lead: 2, count: 3, finish: 1, resolve: 1 } },
  {
    sim: "territory-battle",
    seed: 821366,
    params: { size: 37, song: 423, first: "dfs", second: "spiral", third: "rim", fourth: "hunter", paint: "instant", winner: "any", fighters: 4, battleSeconds: 34.118642397690564, ending: "plain", cats: 0, duel: "even", taken: "open", rampages: "off" },
    finishTime: 39.833333333333336,
    events: { go: 1, out: 3, beat: 307, lead: 2, count: 3, finish: 1, resolve: 1 },
  },
  {
    sim: "territory-battle",
    seed: 779145,
    params: { cats: 2, ending: "plain", duel: "surges", look: "dark", size: 31, song: 563, first: "random", second: "bfs", third: "spiral", fourth: "bfs", paint: "instant", taken: "safe", rampages: "off", winner: "any", fighters: 3, battleSeconds: 37.2873055706732 },
    finishTime: 44.40833333333333,
    events: { go: 1, out: 2, beat: 344, lead: 5, swat: 4, count: 3, finish: 1, clatter: 24, resolve: 1 },
  },
  { sim: "marble-knockout", seed: 78015, params: { posts: 60, tune: "frere", rules: "chase" }, finishTime: 31, events: { out: 3, run: 7, win: 1, note: 291, chord: 26, clack: 7, finish: 1 } },
];

for (const { sim, seed, params, finishTime, events } of RENDERS) {
  test(`${sim}: seed ${seed} still gives the video it was rendered as`, async () => {
    const run = new SimRun((await getSimulation(sim)).def, { seed, params }).runToEnd();
    const counts: Record<string, number> = {};
    for (const { type } of run.events) counts[type] = (counts[type] ?? 0) + 1;
    assert.equal(run.finishTime, finishTime);
    assert.deepEqual(counts, events);
  });
}
