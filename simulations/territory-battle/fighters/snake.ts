import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws } from "./strokes";

/** Width of the line, and how many steps it winds ahead before it thickens. */
const CELL = 3;
const PART = 150;

/** One line that winds through the whole board without ever crossing itself: a Hilbert curve. */
export const snake: Fighter = {
  name: "Snake",
  style: "Winds around",
  colors: { embers: 0xb2de4e, graphite: 0xa9cf5e, bright: 0x7fa62b, dark: 0x7fa62b },
  automatic: true,
  ...draws({
    pens: 1,
    plan({ board: { columns, rows }, rng, home, has, dot, line }) {
      let cells = 2;
      while (cells * CELL < Math.max(columns, rows)) cells *= 2;
      const [left, above] = [columns, rows].map((tiles) => Math.floor((tiles - cells * CELL) / 2));
      const curve = Array.from({ length: cells * cells }, (_, k) => hilbert(cells, k))
        .map(([x, y]) => [left + CELL * x + 1, above + CELL * y + 1])
        .filter(([x, y]) => has(x, y));
      const away = ([x, y]: number[]) => maths.hypot(x - home.x, y - home.y);
      let at = curve.reduce((best, spot, k) => (away(spot) < away(curve[best]) ? k : best), 0);
      const way = rng.sign();
      return () => {
        // It winds ahead in a thin line, then thickens on the way back.
        const part: number[][] = [];
        for (let k = 0; k < PART; k++) part.push(curve[(((at + way * k) % curve.length) + curve.length) % curve.length]);
        at += way * (PART - 1);
        const path: number[] = [];
        part.slice(1).forEach(([x, y], k) => line(path, part[k][0], part[k][1], x, y));
        for (const [x, y] of part.reverse()) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) dot(path, x + dx, y + dy);
        return path;
      };
    },
  }),
};

/** Where step `k` of a Hilbert curve through a square of `size` by `size` cells is. */
function hilbert(size: number, k: number): [number, number] {
  let [x, y] = [0, 0];
  for (let s = 1; s < size; s *= 2) {
    const rx = 1 & (k >> 1);
    const ry = 1 & (k ^ rx);
    if (!ry) {
      if (rx) [x, y] = [s - 1 - x, s - 1 - y];
      [x, y] = [y, x];
    }
    x += s * rx;
    y += s * ry;
    k >>= 2;
  }
  return [x, y];
}
