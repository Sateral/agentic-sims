import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws } from "./strokes";

/** Discs at the edge of its land, each drawn from its rim inwards. */
export const bubbles: Fighter = {
  name: "Bubbles",
  style: "Blows bubbles",
  colors: { embers: 0x62b6fa, graphite: 0x6cb2f2, bright: 0x2f7dc4, dark: 0x2f7dc4 },
  automatic: true,
  ...draws({
    pens: 4,
    plan: ({ width, rng, xOf, yOf, disc, outward }) => ({ to }) => {
      const path: number[] = [];
      const radius = Math.max(2, width * rng.range(0.035, 0.1));
      const angle = outward(to) + rng.range(-1, 1);
      disc(path, xOf(to) + radius * maths.cos(angle), yOf(to) + radius * maths.sin(angle), radius, true, angle + Math.PI);
      return path;
    },
  }),
};
