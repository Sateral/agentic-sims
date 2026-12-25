import { maths } from "@reels/core";
import type { Fighter } from "./fighter";
import { draws, type Canvas } from "./strokes";

/** Crooked bolts away from home, with shorter ones forking off. */
export const lightning: Fighter = {
  name: "Lightning",
  style: "Strikes far",
  colors: { embers: 0xcddcff, graphite: 0xb9c7e4, bright: 0x59636f, dark: 0xb5cbe0 },
  automatic: true,
  ...draws({
    pens: 6,
    reach: 0.07,
    thick: { pens: 2, reach: 1.4 },
    plan: (canvas) => ({ to }) => {
      const { width, rng, xOf, yOf, outward } = canvas;
      const path: number[] = [];
      bolt(canvas, path, xOf(to), yOf(to), outward(to) + rng.range(-0.6, 0.6), width * rng.range(0.15, 0.45), 2);
      canvas.swell(path, (part) => 1 - 0.6 * part);
      return path;
    },
  }),
};

function bolt(canvas: Canvas, path: number[], x: number, y: number, angle: number, length: number, forks: number): void {
  const { width, rng, line } = canvas;
  const corners: [number, number][] = [];
  for (let gone = 0; gone < length; ) {
    const part = rng.range(0.02, 0.05) * width;
    const turned = angle + rng.range(-0.9, 0.9);
    const [nx, ny] = [x + part * maths.cos(turned), y + part * maths.sin(turned)];
    line(path, x, y, nx, ny);
    corners.push([(x = nx), (y = ny)]);
    gone += part;
  }
  for (let k = 0; k < forks; k++) {
    const [fx, fy] = rng.pick(corners);
    bolt(canvas, path, fx, fy, angle + rng.sign() * rng.range(0.5, 1.1), length * rng.range(0.25, 0.5), 0);
  }
}
