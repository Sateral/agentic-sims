import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws } from "./strokes";

/** Launched from home in an arc at whoever has the most land, it goes off where it lands. */
export const rocket: Fighter = {
  name: "Rocket",
  style: "Bombs leaders",
  colors: { embers: 0xff6f4e, graphite: 0xee6f58, bright: 0xe4572e, dark: 0xe4572e },
  automatic: true,
  ...draws({
    pens: 3,
    flies: true,
    plan: ({ width, rng, thick, home, xOf, yOf, dot, disc }) => ({ rival }) => {
      const path: number[] = [];
      if (rival < 0) return path;
      const [x, y] = [xOf(rival), yOf(rival)];
      const bend = rng.sign() * rng.range(0.15, 0.4);
      const [bx, by] = [(home.x + x) / 2 - (y - home.y) * bend, (home.y + y) / 2 + (x - home.x) * bend];
      const steps = Math.ceil(2 * maths.hypot(x - home.x, y - home.y)) + 1;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        dot(path, (1 - t) ** 2 * home.x + 2 * t * (1 - t) * bx + t * t * x, (1 - t) ** 2 * home.y + 2 * t * (1 - t) * by + t * t * y);
      }
      // The blast has to keep up with what thick lines take.
      disc(path, x, y, Math.max(2, width * (thick ? rng.range(0.085, 0.14) : rng.range(0.07, 0.12))), false);
      return path;
    },
  }),
};
