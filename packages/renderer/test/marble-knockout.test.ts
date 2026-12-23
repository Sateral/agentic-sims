import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun } from "@reels/core";
import def from "../../../simulations/marble-knockout/index";
import { TEETH } from "../../../simulations/marble-knockout/course";
import type { State } from "../../../simulations/marble-knockout/logic";

for (const tune of ["frere", "row", "canon", "original"]) {
  test(`marble-knockout: ${tune} leaves one marble, and the teeth only touch the ones they catch`, () => {
    for (let seed = 1; seed <= 4; seed++) {
      const run = new SimRun(def, { seed, params: { tune } });
      const state = run.state as State;
      while (!run.done) {
        run.advanceFrame();
        if (state.wonAt >= 0) continue;
        state.marbles.forEach((m, i) => {
          const soon = state.plan.outAt[i] < Infinity && m.hits === state.posts[i].length;
          if (!m.out && !soon) assert.ok(m.y - state.scroll > TEETH + state.size, `seed ${seed}: marble ${i} touches the teeth at ${run.time} s`);
        });
      }
      assert.equal(run.events.filter((e) => e.type === "out").length, state.marbles.length - 1);
      assert.equal(state.marbles.findIndex((m) => !m.out), state.winner);
      assert.ok(run.finishTime !== null);
    }
  });
}
