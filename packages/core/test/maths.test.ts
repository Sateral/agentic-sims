import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, maths } from "../src/index";

const ANYWHERE: Record<Exclude<keyof typeof maths, "hypot" | "atan2">, [number, number]> = {
  sin: [-7000, 7000], cos: [-7000, 7000], asin: [-1, 1], acos: [-1, 1], exp: [-30, 30], tanh: [-5, 5],
};

test("the shared maths is right to about the last digit", () => {
  const rng = createRng(1);
  const near = (got: number, wanted: number, what: string) => assert.ok(Math.abs(got - wanted) <= 1e-15 * Math.max(1, Math.abs(wanted)), `${what}: ${got}, not ${wanted}`);
  for (let i = 0; i < 20_000; i++) {
    for (const [name, [from, to]] of Object.entries(ANYWHERE)) {
      const x = rng.range(from, to);
      const f = name as keyof typeof ANYWHERE;
      near(maths[f](x), Math[f](x), `${name}(${x})`);
    }
    const [x, y] = [rng.range(-300, 300), rng.range(-300, 300)];
    near(maths.hypot(x, y), Math.hypot(x, y), `hypot(${x}, ${y})`);
    near(maths.atan2(y, x), Math.atan2(y, x), `atan2(${y}, ${x})`);
  }
});

test("the shared maths handles axes, zero and the ends of its range", () => {
  for (const y of [0, -0, 1, -1]) for (const x of [0, -0, 1, -1]) assert.ok(Object.is(maths.atan2(y, x), Math.atan2(y, x)), `atan2(${y}, ${x})`);
  assert.deepEqual([maths.sin(0), maths.cos(0), maths.hypot(0, 0), maths.exp(0), maths.tanh(0)], [0, 1, 0, 1, 0]);
  assert.deepEqual([maths.asin(1), maths.acos(-1), maths.exp(-1e4), maths.exp(1e4)], [Math.PI / 2, Math.PI, 0, Infinity]);
});

test("the shared maths gives these exact numbers on every machine", () => {
  const { sin, cos, atan2, asin, acos, hypot, exp, tanh } = maths;
  assert.deepEqual([sin(1), cos(2.5), atan2(3, -7), asin(0.3), acos(0.3), hypot(3.1, 4.2), exp(-1.7), tanh(0.6)], [0.8414709848078965, -0.8011436155469337, 2.7367008673047097, 0.3046926540153975, 1.266103672779499, 5.220153254455275, 0.18268352405273466, 0.5370495669980353]);
});
