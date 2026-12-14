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
    for (const seed of [1, 2, 3]) {
      const a = new SimRun(def, { seed }).runToEnd();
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
}
