import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, SimRun } from "@reels/core";
import def from "../../../simulations/marble-knockout/index";
import { scatterPosts } from "../../../simulations/marble-knockout/course";
import { GRAVITY, move } from "../../../simulations/marble-knockout/physics";
import type { State } from "../../../simulations/marble-knockout/logic";

test("marble-knockout: nothing but gravity ever gives a marble energy, and it never gets stuck", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = createRng(seed);
    const posts = scatterPosts(1080, 200, 16000, [70, 100, 150][seed % 3], rng);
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

test("marble-knockout: marbles keep bouncing instead of dropping down an open lane", () => {
  for (const density of [70, 100, 150]) {
    for (let seed = 1; seed <= 8; seed++) {
      const run = new SimRun(def, { seed, params: { density } });
      const state = run.state as State;
      while (!run.done && state.wonAt < 0) {
        run.advanceFrame();
        for (const m of state.marbles) assert.ok(m.vy < 2200, `density ${density}, seed ${seed}: falling at ${m.vy}`);
      }
    }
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
