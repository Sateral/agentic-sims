import type { Shape } from "@reels/drawing";
import { along, type Point } from "../arena";

const STEPS = 12;

/** The light behind a turning blade, fading out against the way it turns. */
export function sweep(shine: Shape, center: Point, angle: number, length: number, radius: number, width: number, color: number): void {
  for (let i = 0; i < STEPS; i++) {
    const [a, b] = [angle - (length * i) / STEPS, angle - (length * (i + 1)) / STEPS];
    const start = along(center, Math.min(a, b), radius);
    shine.moveTo(start.x, start.y).arc(center.x, center.y, radius, Math.min(a, b), Math.max(a, b)).stroke({ color, width, alpha: 0.2 * (1 - i / STEPS) ** 1.6, join: "bevel" });
  }
}

/** The light behind something that shoots forward, running to a point. */
export function streak(shine: Shape, from: Point, angle: number, length: number, width: number, color: number): void {
  for (const [share, alpha] of [[1, 0.12], [0.62, 0.18], [0.28, 0.34]]) {
    const [left, right] = [1, -1].map((side) => along(from, angle + Math.PI / 2, (side * width * share) / 2));
    const tip = along(from, angle, -length * (0.6 + 0.4 * share));
    shine.poly([left.x, left.y, tip.x, tip.y, right.x, right.y]).fill({ color, alpha });
  }
}
