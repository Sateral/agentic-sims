import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun } from "@reels/core";
import { discoverSimulations } from "../src/discover";

// Every simulation in /simulations is checked automatically.
const sims = await discoverSimulations();

for (const { def } of sims.values()) {
  test(`${def.id}: params schema has defaults for every field`, () => {
    assert.doesNotThrow(() => def.params.parse({}));
  });

  test(`${def.id}: same seed gives the same run`, () => {
    // All of them once before any is played again, as a simulation may keep what it worked out for the last one.
    const seeds = [1, 2, 3];
    const first = seeds.map((seed) => new SimRun(def, { seed }).runToEnd());
    for (const [i, seed] of seeds.entries()) {
      const a = first[i];
      const b = new SimRun(def, { seed }).runToEnd();
      assert.deepEqual(a.events, b.events, `seed ${seed} diverged`);
      assert.equal(a.finishTime, b.finishTime);
      assert.equal(a.hook, b.hook);
    }
  });

  test(`${def.id}: outcome does not depend on fps`, () => {
    const a = new SimRun(def, { seed: 7, video: { fps: 60 } }).runToEnd();
    const b = new SimRun(def, { seed: 7, video: { fps: 30 } }).runToEnd();
    assert.equal(a.finishTime, b.finishTime);
    assert.equal(a.events.length, b.events.length);
  });

  test(`${def.id}: no event keeps repeating after the finish`, () => {
    // Steps go on during the outro, so an unguarded emit plays its sound over and over.
    for (const seed of [1, 2, 3]) {
      const run = new SimRun(def, { seed }).runToEnd();
      const counts = new Map<string, number>();
      for (const e of run.events) {
        if (run.finishTime !== null && e.time >= run.finishTime) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
      }
      for (const [type, n] of counts) assert.ok(n <= 3, `seed ${seed}: "${type}" fired ${n} times after the finish`);
    }
  });
}
