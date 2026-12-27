import { maths } from "@reels/core";
import type { Layer, Lights, Shape } from "@reels/drawing";
import { along, RADIUS } from "./arena";
import type { Bot } from "./fight";
import type { Scene } from "./scene";
import { disc, INK, IRON, solid, STEEL } from "./paint";

const RING = 72;
const FACE = 46;
/** Half of the face, for a bot that looks straight at you: a slanted slit. */
const EYE = [[5, 6], [31, -13], [29, 5], [11, 13]];
const GLINT = [[12, 5], [26, -5], [25, 3], [14, 9]];

/** The round steel body: a ring that shows the health, and eyes on whoever is closest. */
export function makeBody({ pixi, picture }: Pick<Scene, "pixi" | "picture">, layer: Layer, bot: Bot) {
  const { color } = bot.kind;
  const hull = picture(200, 200, (pen) => {
    // A thick shell, lit from above: the shade is the same circle, moved up.
    const under = new Path2D();
    under.rect(-100, -100, 200, 200);
    under.addPath(disc(0, -27, 82));
    pen.fillStyle = INK;
    pen.fill(disc(0, 0, RADIUS + 4));
    solid(pen, disc(0, 0, 77), IRON, { ink: 0 });
    pen.save();
    pen.clip(disc(0, 0, 77));
    pen.fillStyle = IRON.shade;
    pen.fill(under, "evenodd");
    pen.restore();
    for (let i = 0; i < 4; i++) {
      const at = along({ x: 0, y: 0 }, (i * Math.PI) / 2 + Math.PI / 4, 58);
      solid(pen, disc(at.x, at.y, 5), STEEL, { ink: 3 });
    }
    pen.fillStyle = INK;
    pen.fill(disc(0, 0, FACE));
  });
  const paint: Shape = new pixi.Graphics();
  const flash: Shape = new pixi.Graphics().circle(0, 0, 78).fill({ color });
  flash.blendMode = "add";
  layer.addChild(hull, paint, flash);

  return (lights: Lights, full: number) => {
    const { x, y, look, hurt, health } = bot;
    lights.add({ x, y, size: 380, color, alpha: 0.22 + 0.4 * hurt });
    hull.position.set(x, y);
    flash.position.set(x, y);
    flash.alpha = 0.3 * hurt;
    paint.clear().circle(x, y, RING).stroke({ color: 0x050506, width: 10, alpha: 0.8 });
    const top = -Math.PI / 2;
    const start = along(bot, top, RING);
    paint.moveTo(start.x, start.y).arc(x, y, RING, top, top + 2 * Math.PI * Math.max(0.002, health / full)).stroke({ color, width: 9, cap: "round", join: "round" });
    const eyes = { x: x + maths.cos(look) * 11, y: y + maths.sin(look) * 11 };
    for (const side of [1, -1]) {
      const placed = (shape: number[][]) => shape.flatMap(([ex, ey]) => [eyes.x + side * ex, eyes.y + ey]);
      paint.poly(placed(EYE)).fill({ color }).poly(placed(GLINT)).fill({ color: 0xffffff, alpha: 0.7 });
      lights.add({ x: eyes.x + side * 19, y: eyes.y, size: 90, color, alpha: 0.5 });
    }
  };
}
