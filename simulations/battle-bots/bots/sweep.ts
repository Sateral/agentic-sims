import type { Shape } from "@reels/drawing";
import { along, type Point } from "../arena";

const STEPS = 12;

/** The light behind a turning blade, fading out against the way it turns. */
export function sweep(shine: Shape, center: Point, angle: number, length: number, radius: number, width: number, color: number): void {
  for (let i = 0; i < STEPS; i++) {
    const [a, b] = [angle - (length * i) / STEPS, angle - (length * (i + 1)) / STEPS];
    const start = along(center, Math.min(a, b), radius);
    shine.moveTo(start.x, start.y).arc(center.x, center.y, radius, Math.min(a, b), Math.max(a, b)).stroke({ color, width, alpha: 0.2 * (1 - i / STEPS) ** 1.6 });
  }
}

/** The light behind something that shoots forward: narrower and weaker the longer ago it passed. */
export function streak(shine: Shape, from: Point, angle: number, length: number, width: number, color: number): void {
  for (let i = 0; i < STEPS; i++) {
    const left = 1 - i / STEPS;
    const [a, b] = [along(from, angle, (-length * i) / STEPS), along(from, angle, (-length * (i + 1)) / STEPS)];
    shine.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color, width: width * left, alpha: 0.4 * left * left });
  }
}
