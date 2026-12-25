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
