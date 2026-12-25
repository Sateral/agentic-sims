/** What weapons share: fire, light and smoke from the drawing package, and what only makes sense around the circle. */
import { maths } from "@reels/core";
import { easeOut, INK, type Puff, type Shape } from "@reels/drawing";

export * from "@reels/drawing";

/** Dims the whole picture, so that whatever winds up is the brightest thing there is. */
export function drawDusk(g: Shape, radius: number, strength: number, dark: boolean): void {
  if (strength > 0) g.rect(-4 * radius, -4 * radius, 8 * radius, 8 * radius).fill({ color: 0x05060c, alpha: (dark ? 0.4 : 0.25) * strength });
}

/** Marks where a weapon will strike. `closing` runs from 0, when it appears, to 1, when it strikes. */
export function drawTarget(g: Shape, { x, y, r }: Puff, closing: number, color: number): void {
  if (closing <= 0 || closing >= 1) return;
  const size = r * (1 + 1.1 * (1 - easeOut(closing * 1.6)));
  const turned = closing * 2.2;
  // Dark below, so that it stands out on land of any colour.
  for (const [width, paint] of [[17, INK], [9, color]]) {
    for (let k = 0; k < 4; k++) {
      const at = turned + (k * Math.PI) / 2;
      g.moveTo(x + size * maths.cos(at + 0.22), y + size * maths.sin(at + 0.22)).arc(x, y, size, at + 0.22, at + Math.PI / 2 - 0.22);
      g.moveTo(x + size * 0.72 * maths.cos(at), y + size * 0.72 * maths.sin(at)).lineTo(x + size * 1.18 * maths.cos(at), y + size * 1.18 * maths.sin(at));
    }
    g.stroke({ width, color: paint, cap: "round" });
  }
}
