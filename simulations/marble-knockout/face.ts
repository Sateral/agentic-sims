import type { ViewContext } from "@reels/core";

type Graphics = InstanceType<ViewContext<unknown>["pixi"]["Graphics"]>;

const WHITE = 0xffffff;
const INK = 0x15131a;

/** What a marble's face shows. */
export interface Mood {
  /** Where it looks, at most 1 long. */
  x: number;
  y: number;
  /** From 0, smiling, to 1, wide eyes and an open mouth. */
  fear: number;
}

/** Draws a face on a marble of radius r. */
export function drawFace(g: Graphics, x: number, y: number, r: number, mood: Mood): void {
  const { fear } = mood;
  const eye = r * (0.34 + 0.1 * fear);
  const pupil = eye * (0.55 - 0.15 * fear);
  for (const side of [-1, 1]) {
    const ex = x + side * r * 0.38 + mood.x * r * 0.1;
    const ey = y - r * 0.1 + mood.y * r * 0.1;
    g.circle(ex, ey, eye).fill({ color: WHITE });
    g.circle(ex + mood.x * eye * 0.42, ey + mood.y * eye * 0.42, pupil).fill({ color: INK });
  }
  if (fear > 0.3) {
    g.ellipse(x, y + r * 0.55, r * 0.16, r * 0.2 * fear).fill({ color: INK });
    return;
  }
  const [wide, top] = [r * 0.25, y + r * 0.4];
  g.moveTo(x - wide, top)
    .quadraticCurveTo(x, top + r * 0.36, x + wide, top)
    .stroke({ width: r * 0.1, color: INK, cap: "round" });
}
