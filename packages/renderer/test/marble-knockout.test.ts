import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, resolveParams, SimRun } from "@reels/core";
import def from "../../../simulations/marble-knockout/index";
import { scatterPosts } from "../../../simulations/marble-knockout/course";
import { GRAVITY, move } from "../../../simulations/marble-knockout/physics";
import type { State } from "../../../simulations/marble-knockout/logic";

/** Number and size of posts: the usual field, and the corners of what is possible. */
const FIELDS = [[70, 100], [50, 60], [50, 175], [95, 60]];

test("marble-knockout: nothing but gravity ever gives a marble energy, and it never gets stuck", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = createRng(seed);
    const [count, size] = FIELDS[seed % FIELDS.length];
    const posts = scatterPosts(1080, 200, 16000, count, size / 100, rng);
    const m = { x: rng.range(100, 980), y: 0, vx: 0, vy: 0 };
    const energy = () => (m.vx ** 2 + m.vy ** 2) / 2 - GRAVITY * m.y;
    let before = energy();
    let checkpoint = m.y;
    for (let i = 1; i <= 240 * 15; i++) {
      const slack = GRAVITY * 8; // moving a marble out of a post lifts it by a few pixels at most
      move(m, posts, 1080, 1 / 240, () => {});
      const now = energy();
      assert.ok(now <= before + slack, `seed ${seed}: a bounce added energy`);
      before = now;
      if (i % 960 === 0) {
        assert.ok(m.y > checkpoint + 100, `seed ${seed}: stuck at ${m.y}`);
        checkpoint = m.y;
      }
    }
  }
});

test("marble-knockout: big posts and many posts make way for each other", () => {
  assert.ok((resolveParams(def, 1, { postSize: 175 }).posts as number) < 70);
  assert.ok((resolveParams(def, 1, { posts: 95 }).postSize as number) < 100);
  assert.throws(() => resolveParams(def, 1, { posts: 95, postSize: 175 }));
});

test("marble-knockout: the number of posts is what was asked for, and the tune never stalls", () => {
  for (const [posts, postSize] of FIELDS) {
    let total = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const run = new SimRun(def, { seed, params: { posts, postSize } }).runToEnd();
      const state = run.state as State;
      total += (state.posts.length / 39350) * 1520;
      const notes = run.events.filter((e) => e.type === "note" && e.data?.lead).map((e) => e.time);
      notes.slice(1).forEach((t, i) => assert.ok(t - notes[i] < 3, `${posts} posts of ${postSize}%, seed ${seed}: silent at ${notes[i]} s`));
    }
    assert.ok(Math.abs(total / 8 / posts - 1) < 0.15, `asked for ${posts} posts of ${postSize}%, got ${total / 8}`);
  }
});

test("marble-knockout: one marble is left, and it plays the end of the tune", () => {
  for (const tune of ["frere", "row", "canon", "original"]) {
    for (let seed = 1; seed <= 4; seed++) {
      const run = new SimRun(def, { seed, params: { tune } }).runToEnd();
      if (run.finishTime === null) continue;
      const state = run.state as State;
      assert.equal(run.events.filter((e) => e.type === "out").length, state.marbles.length - 1);
      assert.equal(state.marbles.findIndex((m) => !m.out), state.winner);
      const last = run.events.filter((e) => e.type === "note" && e.data?.lead).at(-1)!;
      assert.equal(last.data?.marble, state.winner);
      assert.equal(last.data?.pitch, state.tune.notes.at(-1)!.pitch);
    }
  }
});
