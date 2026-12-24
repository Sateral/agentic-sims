import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { defineSimulation, resolveParams, type Standing } from "@reels/core";
import { dramaOf, endingOf, pickSeed, SAMPLES, searchSeed, type SearchResult } from "../src";

/** Standings of A and B over time, from the scores each holds for a number of seconds. */
function race(...parts: [a: number, b: number, seconds: number][]): Standing[][] {
  return parts.flatMap(([a, b, seconds]) => new Array<Standing[]>(seconds * SAMPLES).fill([{ name: "A", score: a }, { name: "B", score: b }]));
}
const drama = (standings: Standing[][]) => dramaOf(standings, standings.length / SAMPLES);
/** One goal and no rivals, reached in steps after these waits. */
const goal = (...waits: number[]) => {
  const now = waits.flatMap((seconds, i) => new Array<Standing[]>(seconds * SAMPLES).fill([{ name: "Rings", score: i / waits.length }]));
  return dramaOf([...now, [{ name: "Rings", score: 1 }]], now.length / SAMPLES);
};

test("a late comeback beats a winner who leads all the way", () => {
  const walkover = drama(race([0.5, 0.2, 20]));
  const comeback = drama(race([0.6, 0.2, 8], [0.4, 0.5, 4], [0.7, 0.3, 5], [0.3, 0.6, 3]));
  assert.ok(comeback.score > walkover.score + 0.5, `${comeback.score} against ${walkover.score}`);
  assert.equal(walkover.swing, 0);
  assert.ok(comeback.swing > 0.9);
});

test("many tiny lead changes count for less than one big swing", () => {
  const jitter = drama(race(...Array.from({ length: 10 }, (_, i): [number, number, number] => (i % 2 ? [0.5, 0.51, 2] : [0.51, 0.5, 2]))));
  const swing = drama(race([0.8, 0.2, 10], [0.3, 0.7, 10]));
  assert.ok(swing.swing > jitter.swing + 0.9);
});

test("without rivals, steady progress and a tense last step beat a long dull stretch", () => {
  const good = goal(1, 3, 2, 3, 2, 3, 4);
  const dull = goal(1, 14, 1, 1, 1, 1, 0.1);
  assert.ok(good.score > dull.score + 0.4, `${good.score} against ${dull.score}`);
});

test("a simulation without standings has no drama", () => assert.equal(dramaOf([], 10).score, 0));

/** Ends after 30 s. `power` decides how far behind the winner was; `team` is a kind of video. */
const toy = defineSimulation({
  id: "toy",
  name: "Toy",
  params: z.object({ power: z.number().default(0), team: z.string().default("red") }),
  vary: (rng) => ({ power: rng.next(), team: rng.pick(["red", "blue"]) }),
  init: (p) => ({ time: 0, p }),
  step: (s, { time, dt }) => void (s.time = time + dt),
  isFinished: (s) => s.time >= 30,
  view: () => ({ update() {} }),
  standings: ({ time, p }) => {
    // The blue team is always more dramatic.
    const lead = p.team === "blue" ? 0.2 + 0.2 * p.power : 0.2 * p.power;
    return [{ name: "A", score: time < 15 ? 0.5 : 0.1 }, { name: "B", score: 0.5 - lead }];
  },
});

test("the first run that is not dull is taken, however good later ones are", () => {
  const scores = Array.from({ length: 30 }, (_, i) => endingOf(toy, 5 + i)!.drama.score);
  const dull = [...scores].sort((a, b) => a - b)[10];
  const casting = { dull };
  for (let i = 0; i < 20; i++) {
    const expected = 5 + scores.findIndex((score, k) => k >= i && score >= dull);
    assert.equal(pickSeed({ ...toy, casting }, 5 + i).ending!.seed, expected);
    assert.equal(pickSeed(toy, 5 + i).ending!.seed, 5 + i);
  }
});

test("when every run is dull, the least dull of a few is taken", () => {
  const { ending } = pickSeed({ ...toy, casting: { dull: 1.1 } }, 5);
  const few = Array.from({ length: 6 }, (_, i) => endingOf(toy, 5 + i)!.drama.score);
  assert.equal(ending!.drama.score, Math.max(...few));
});

test("skipping a dull run does not change kept parameters", () => {
  const casting = { dull: 0.6, keep: ["team"] };
  const teams = Array.from({ length: 40 }, (_, i) => {
    const { seed } = pickSeed({ ...toy, casting }, i * 100).ending!;
    const teamOf = (n: number) => resolveParams(toy, n).team;
    assert.equal(teamOf(seed), teamOf(i * 100));
    return teamOf(seed);
  });
  assert.equal(new Set(teams).size, 2);
});

test("a change that does not alter the run keeps it, and any other change searches again", () => {
  const def = { ...toy, params: z.object({ power: z.number().default(0), team: z.string().default("red"), color: z.number().default(0) }), casting: { dull: 1.1 } };
  const search = (overrides: Record<string, unknown>, previous?: SearchResult) => {
    const steps = searchSeed(def, 5, overrides, previous);
    for (let played = 0; ; played++) {
      const step = steps.next();
      if (step.done) return { result: step.value, played };
    }
  };
  const first = search({}).result;
  assert.deepEqual(search({ color: 3 }, first), { result: first, played: 0 });
  assert.equal(search({ power: 0.01 }, first).played, 5);
});
