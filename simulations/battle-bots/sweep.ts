import type { Shape } from "@reels/drawing";
import { along, type Point } from "./arena";

const STEPS = 18;

/** The light behind a turning blade: a crescent that runs to a point against the way it turns. */
export function sweep(shine: Shape, center: Point, angle: number, length: number, radius: number, width: number, color: number): void {
  for (const [long, wide, alpha] of [[1, 1, 0.16], [0.6, 0.72, 0.2]]) {
    const edge = (side: number) =>
      Array.from({ length: STEPS + 1 }, (_, i) => {
        const t = i / STEPS;
        return along(center, angle - length * long * t, radius + (side * width * wide * (1 - t) ** 0.8) / 2);
      });
    shine.poly([...edge(1), ...edge(-1).reverse()].flatMap(({ x, y }) => [x, y])).fill({ color, alpha });
  }
}

/** The light behind something that shoots forward, running to a point. */
export function streak(shine: Shape, from: Point, angle: number, length: number, width: number, color: number): void {
  for (const [share, alpha] of [[1, 0.16], [0.55, 0.24]]) {
    const [left, right] = [1, -1].map((side) => along(from, angle + Math.PI / 2, (side * width * share) / 2));
    const tip = along(from, angle, -length * (0.6 + 0.4 * share));
    shine.poly([left.x, left.y, tip.x, tip.y, right.x, right.y]).fill({ color, alpha });
  }
}
