import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreRecipe, SimRun } from "@reels/core";
import { getSimulation } from "../src/discover";

/**
 * Renders from production exactly as the database has them, with what they recorded at the time. A video is only kept as
 * its seed and settings, so if one of these changes, old videos can no longer be made again. After adding a setting that
 * changes how a video plays out, give it a `before` (see docs/writing-a-simulation.md). When a change is meant to alter old
 * videos, replace the numbers in the same commit.
 */
const RENDERS: { sim: string; seed: number; params: Record<string, unknown>; finishTime: number; events: Record<string, number> }[] = [
  {
    sim: "ring-escape",
    seed: 268974,
    params: { hue: 16.03271151892841, spin: 0.8193866137880832, balls: 2, rings: 16, gapDeg: 32.40422236267477, gravity: 1500, maxSpeed: 2600, ringWidth: 5, ballRadius: 7, innerRadius: 90, outerRadius: 500, minBounceSpeed: 950 },
    finishTime: 28.7,
    events: { bounce: 142, escape: 16, finish: 1 },
  },
  {
    sim: "ring-escape",
    seed: 57705,
    params: { hue: 7.431021686643362, spin: 0.8597702360246331, balls: 1, rings: 16, gapDeg: 31.63754003820941, gravity: 1500, maxSpeed: 2600, ringWidth: 5, ballRadius: 7, innerRadius: 90, outerRadius: 500, minBounceSpeed: 950 },
    finishTime: 45.84583333333333,
    events: { bounce: 107, escape: 16, finish: 1 },
  },
  {
    sim: "ring-escape",
    seed: 98940,
    params: { hue: 120.98172610625625, spin: 1.0907090921420604, balls: 2, rings: 16, gapDeg: 34.558064942248166, gravity: 1500, maxSpeed: 2600, ringWidth: 5, ballRadius: 7, innerRadius: 90, outerRadius: 500, minBounceSpeed: 950 },
    finishTime: 33.43333333333333,
    events: { bounce: 176, escape: 16, finish: 1 },
  },
  {
    sim: "ring-escape",
    seed: 947385,
    params: { hue: 275.87640412151814, spin: 1.0944581555202604, balls: 5, rings: 18, gapDeg: 34.70805730903521, gravity: 1500, maxSpeed: 2600, ringWidth: 5, ballRadius: 7, innerRadius: 90, outerRadius: 500, minBounceSpeed: 950 },
    finishTime: 25.058333333333334,
    events: { bounce: 266, escape: 18, finish: 1 },
  },
  {
    sim: "marble-round",
    seed: 992480,
    params: { tune: "original", color: 0.7018761648796499, marbles: 4, transpose: -2 },
    finishTime: 25.604166666666668,
    events: { run: 6, note: 140, chord: 24, finish: 1, release: 4 },
  },
  {
    sim: "maze-race",
    seed: 945758,
    params: { song: 604, braid: 0.07773706794250757, cells: 18, color: 0.2825890160165727, first: "astar", shape: "cross", second: "greedy", winner: "any", attempts: 150, branching: 0.15, raceSeconds: 18 },
    finishTime: 19.495833333333334,
    events: { go: 1, beat: 144, lead: 5, count: 3, found: 2, finish: 1, resolve: 1 },
  },
  {
    sim: "territory-battle",
    seed: 966782,
    params: { size: 40, song: 906, first: "bfs", paint: "fade", third: "rim", fourth: "random", second: "hunter", winner: "second", fighters: 4, paintSeconds: 0.4, battleSeconds: 37.780787508934736 },
    finishTime: 43.5,
    events: { go: 1, out: 3, beat: 336, lead: 2, count: 3, finish: 1, resolve: 1 },
  },
  {
    sim: "marble-knockout",
    seed: 78015,
    params: { tune: "frere", color: 0.49507056060247123, posts: 60, marbles: 4, postSize: 100, transpose: -3 },
    finishTime: 31,
    events: { out: 3, run: 7, win: 1, note: 291, chord: 26, clack: 7, finish: 1 },
  },
  {
    sim: "territory-battle",
    seed: 821366,
    params: { size: 37, song: 423, first: "dfs", paint: "instant", third: "rim", fourth: "hunter", second: "spiral", winner: "any", fighters: 4, paintSeconds: 0.4, battleSeconds: 34.118642397690564 },
    finishTime: 39.833333333333336,
    events: { go: 1, out: 3, beat: 307, lead: 2, count: 3, finish: 1, resolve: 1 },
  },
  {
    sim: "territory-battle",
    seed: 779145,
    params: { cats: 2, duel: "surges", look: "dark", size: 31, song: 563, first: "random", paint: "instant", taken: "safe", third: "spiral", fourth: "bfs", second: "bfs", winner: "any", fighters: 3, paintSeconds: 0.4, battleSeconds: 37.2873055706732 },
    finishTime: 44.40833333333333,
    events: { go: 1, out: 2, beat: 344, lead: 5, swat: 4, count: 3, finish: 1, clatter: 24, resolve: 1 },
  },
  {
    sim: "territory-battle",
    seed: 781412,
    params: { cats: 0, duel: "surges", look: "embers", size: 181, song: 447, first: "bubbles", lines: "thin", music: "doowop", paint: "instant", taken: "safe", third: "rocket", ending: "cat", fourth: "snake", second: "lightning", winner: "any", attack1: "cat", attack2: "none", attack3: "none", attack4: "shotgun", fighters: 4, paintSeconds: 0.4, battleSeconds: 33.654361518099904 },
    finishTime: 40.43333333333333,
    events: { go: 1, out: 3, beat: 312, lead: 8, pump: 2, shot: 2, spin: 2, swat: 3, count: 3, finish: 1, clatter: 27, resolve: 1 },
  },
  {
    sim: "marble-knockout",
    seed: 253872,
    params: { look: "plum", tune: "tell", color: 0.7108731907792389, music: "doowop", posts: 55, rules: "chase", marbles: 4, postSize: 100, transpose: 2 },
    finishTime: 32.954166666666666,
    events: { out: 3, run: 7, win: 1, note: 314, chord: 21, clack: 12, finish: 1 },
  },
];

for (const { sim, seed, params, finishTime, events } of RENDERS) {
  test(`${sim}: seed ${seed} still gives the video it was rendered as`, async () => {
    const { def } = await getSimulation(sim);
    const run = new SimRun(def, restoreRecipe(def, { seed, params, hook: "" })).runToEnd();
    const counts: Record<string, number> = {};
    for (const { type } of run.events) counts[type] = (counts[type] ?? 0) + 1;
    assert.equal(run.finishTime, finishTime);
    assert.deepEqual(counts, events);
  });
}
