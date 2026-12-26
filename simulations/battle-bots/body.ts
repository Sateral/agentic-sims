import { maths } from "@reels/core";
import type { Layer, Lights, Shape } from "@reels/drawing";
import { along, RADIUS } from "./arena";
import type { Scene } from "./bots/bot";
import { bar, shades } from "./bots/steel";
import type { Bot } from "./fight";

const RING = 72;
const FACE = 46;
/** Half of the face, for a bot that looks straight at you: a slanted slit. */
const EYE = [[5, 6], [31, -13], [29, 5], [11, 13]];
const GLINT = [[12, 5], [26, -5], [25, 3], [14, 9]];

/** The round steel body: a ring that shows the health, and eyes on whoever is closest. */
export function makeBody({ pixi, picture }: Pick<Scene, "pixi" | "picture">, layer: Layer, bot: Bot) {
  const { color } = bot.kind;
  const hull = picture(200, 200, (pen) => {
    const disc = (radius: number, fill: string | CanvasGradient) => {
      pen.beginPath();
      pen.arc(0, 0, radius, 0, 2 * Math.PI);
      pen.fillStyle = fill;
      pen.fill();
    };
    disc(RADIUS, "#050506");
    disc(77, shades(pen, -77, 77, ["#8d929c", "#3a3d45", "#17181c", "#2b2d33"]));
    disc(70, shades(pen, -70, 70, ["#4a4e57", "#24262b", "#101114"]));
    // Six plates, with a bolt in the middle of each.
    for (let i = 0; i < 6; i++) {
      pen.save();
      pen.rotate((i * Math.PI) / 3 + 0.26);
      bar(pen, FACE, -2, 32, 4, "#08090a", 0);
      pen.rotate(Math.PI / 6);
      bar(pen, 56, -5, 10, 10, "#0b0c0e", 5);
      bar(pen, 57, -4, 7, 7, "#a9aeb8", 4);
      pen.restore();
    }
    disc(49, "#060607");
    disc(FACE, shades(pen, -FACE, FACE, ["#1c1e23", "#0a0b0d"]));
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
