import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws, TURN } from "./strokes";

/** Turning by this much each time spreads any number of beams evenly. */
const GOLDEN = TURN * 0.381966;
/** Beams that go all around, before the others fill up what is left between them. */
const FIRST = { thin: 24, thick: 12 };

/** Straight beams from home to the edge of the circle. */
export const rays: Fighter = {
  name: "Rays",
  style: "Shines through",
  colors: { embers: 0xffcf5a, graphite: 0xf5d67f, bright: 0xf2b33d, dark: 0xf2b33d },
  darkText: true,
  automatic: true,
  ...draws({
    pens: 8,
    reach: 0.07,
    thick: { pens: 3, reach: 1.4 },
    plan({ width, rng, thick, home, xOf, yOf, line, swell, outward }) {
      const around = thick ? FIRST.thick : FIRST.thin;
      let drawn = 0;
      const first = rng.range(0, TURN);
      return ({ to }) => {
        const path: number[] = [];
        const angle = drawn < around ? first + GOLDEN * drawn++ : outward(to);
        const from = drawn < around ? home : { x: xOf(to), y: yOf(to) };
        line(path, from.x, from.y, from.x + 2 * width * maths.cos(angle), from.y + 2 * width * maths.sin(angle));
        swell(path, (part) => 0.4 + 0.6 * part);
        return path;
      };
    },
  }),
};
