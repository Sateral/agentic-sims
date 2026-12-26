import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws, TURN } from "./strokes";

/** One spiral that keeps getting wider. Each round of it is a thin arm first, which is then swept full. */
export const swirl: Fighter = {
  name: "Swirl",
  style: "Spins outward",
  colors: { embers: 0xff9ccf, graphite: 0xf3a6cb, bright: 0xe58fb0, dark: 0xe58fb0 },
  automatic: true,
  ...draws({
    pens: 1,
    plan({ board, width, rng, thick, home, xOf, yOf, dot }) {
      const band = Math.max(4, width * 0.1);
      // The arm goes around so many times before the sweep.
      const gap = band / (thick ? 2 : 4);
      const middle = { x: (board.columns - 1) / 2, y: (board.rows - 1) / 2 };
      /** How far it may get from the middle. On an open board it just goes on outside the screen, and comes back. */
      const edge = board.tiles.length > board.area ? Infinity : (width - 1) / 2 - 0.5;
      const way = rng.sign();
      let inner = 0;
      let angle = rng.range(0, TURN);
      return () => {
        const path: number[] = [];
        for (let r = inner; r < inner + band; ) {
          // Along the edge of the circle where it would leave.
          const [x, y] = [home.x + r * maths.cos(angle) - middle.x, home.y + r * maths.sin(angle) - middle.y];
          const shrink = Math.min(1, edge / maths.hypot(x, y));
          dot(path, middle.x + x * shrink, middle.y + y * shrink);
          const turn = 0.7 / Math.max(1, r);
          angle += way * turn;
          r += (gap * turn) / TURN;
        }
        const rest = board.tiles
          .map((t) => {
            const [dx, dy] = [xOf(t) - home.x, yOf(t) - home.y];
            return { t, r: maths.hypot(dx, dy), a: (way * (maths.atan2(dy, dx) - angle) + 1e3 * TURN) % TURN };
          })
          .filter(({ r }) => r >= inner - 1 && r < inner + band);
        for (const { t } of rest.sort((a, b) => a.a - b.a)) path.push(t);
        inner = rest.length ? inner + band : 0;
        return path;
      };
    },
  }),
};
