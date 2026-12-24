import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { chooseParam, createRng, resolveParams, searchSeed, SimRun, type Overrides } from "@reels/core";
import { discoverSimulations } from "../src/discover";

interface Property {
  type?: string;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
}

/** Settings that make a simulation much quicker to try out, without changing what can go wrong. */
const QUICK: Record<string, Overrides> = { "territory-battle": { size: 37 } };

// The dashboard lets people move every setting anywhere in its range, so all of it has to work.
for (const { def } of (await discoverSimulations()).values()) {
  const schema = z.toJSONSchema(def.params, { io: "input" }) as { properties: Record<string, Property> };
  const entries = Object.entries(schema.properties);
  const extremes = (p: Property) => p.enum ?? (p.type === "boolean" ? [true, false] : [p.minimum, p.maximum]);

  test(`${def.id}: every number has a lowest and highest value`, () => {
    for (const [key, p] of entries) {
      if (p.type !== "number" && p.type !== "integer") continue;
      assert.ok(p.minimum !== undefined && p.maximum !== undefined && Math.abs(p.minimum) < 1e9 && p.maximum < 1e9, `${key} needs .min() and .max()`);
    }
  });

  test(`${def.id}: any single setting works at its extremes`, () => {
    for (const [key, p] of entries) {
      for (const value of extremes(p)) {
        for (const seed of [1, 2, 3]) {
          const params = { ...QUICK[def.id], [key]: value };
          assert.equal(resolveParams(def, seed, params)[key], value, `${key}=${value}`);
          new SimRun(def, { seed, params });
        }
      }
    }
  });

  if (schema.properties.look) {
    test(`${def.id}: the look changes nothing but colours, and is not bright unless asked for`, () => {
      assert.notEqual(resolveParams(def, 5, {}).look, "bright");
      const [usual, ...others] = schema.properties.look.enum!.map((look) => new SimRun(def, { seed: 5, params: { ...QUICK[def.id], look } }).runToEnd());
      for (const other of others) {
        assert.deepEqual(other.events, usual.events);
        assert.equal(other.finishTime, usual.finishTime);
      }
    });
  }

  test(`${def.id}: random sequences of changes never end in broken settings`, () => {
    const rng = createRng(1, "settings");
    for (let round = 0; round < 40; round++) {
      let overrides: Overrides = {};
      const seed = rng.int(0, 1e6);
      for (let i = 0; i < 6; i++) {
        const [key, p] = rng.pick(entries);
        const choices = extremes(p);
        const value = p.type === "integer" ? rng.int(p.minimum!, p.maximum!) : p.type === "number" ? rng.range(p.minimum!, p.maximum!) : rng.pick(choices);
        ({ overrides } = chooseParam(def, seed, overrides, key, value));
        assert.equal(resolveParams(def, seed, overrides)[key], value);
      }
      new SimRun(def, { seed, params: { ...overrides, ...QUICK[def.id] } });
    }
  });
}

function search(def: Parameters<typeof searchSeed>[0], overrides: Overrides) {
  const steps = searchSeed(def, 1, overrides);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

test("ring-escape: many balls and rings still give a video of a good length", async () => {
  const { def } = (await discoverSimulations()).get("ring-escape")!;
  for (const overrides of [{}, { balls: 5 }, { balls: 8 }, { rings: 40 }, { balls: 5, rings: 40 }, { balls: 8, rings: 40 }]) {
    const { ending, tuned } = search(def, overrides);
    assert.ok(ending?.fits, `${JSON.stringify(overrides)} ends at ${ending?.finishTime}`);
    assert.equal(new SimRun(def, { seed: ending.seed, params: { ...overrides, ...tuned } }).runToEnd().finishTime, ending.finishTime);
  }
});

test("ring-escape: a ball only gets past a ring through its gap", async () => {
  const { def } = (await discoverSimulations()).get("ring-escape")!;
  for (const params of [{ maxSpeed: 3300, minBounceSpeed: 2000 }, { rings: 40, ballRadius: 3 }]) {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new SimRun(def, { seed, params: { gapDeg: 14, ...params } });
      while (!run.done) {
        const before = run.state.balls.map((b: { layer: number }) => b.layer);
        run.advanceFrame();
        run.state.balls.forEach((b: { x: number; y: number; passing: boolean; layer: number }, i: number) => {
          const ring = run.state.rings[b.layer];
          if (!ring || b.layer !== before[i] || b.passing) return;
          assert.ok(Math.hypot(b.x - run.state.cx, b.y - run.state.cy) <= ring.radius, `seed ${seed}: ball crossed ring ${b.layer}`);
        });
      }
    }
  }
});
