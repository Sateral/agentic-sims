/** Fire, light and smoke. Nothing here remembers anything: every picture is drawn from scratch. */
import { maths, scatter } from "@reels/core";
import { mix } from "./color";
import type { Layer, Pixi, Shape } from "./pixi";

/** Outline of cartoon shapes. */
export const INK = 0x2a1512;

export interface Light {
  x: number;
  y: number;
  /** Width in pixels. */
  size: number;
  color: number;
  alpha?: number;
  /** Times as long as it is wide, turned by `angle`. */
  stretch?: number;
  angle?: number;
}

/** Soft lights, thousands if need be. Add all of them again for every picture. */
export function makeLights(pixi: Pixi, layer: Layer, dark: boolean) {
  const SIZE = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const pen = canvas.getContext("2d")!;
  const fade = pen.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  for (const [at, alpha] of [[0, 1], [0.15, 0.75], [0.35, 0.33], [0.6, 0.1], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${alpha})`);
  pen.fillStyle = fade;
  pen.fillRect(0, 0, SIZE, SIZE);
  const texture = pixi.Texture.from(canvas);
  const all = new pixi.Container();
  layer.addChild(all);
  const sprites: InstanceType<typeof pixi.Sprite>[] = [];
  let used = 0;
  return {
    clear() {
      for (let k = 0; k < used; k++) sprites[k].visible = false;
      used = 0;
    },
    add({ x, y, size, color, alpha = 1, stretch = 1, angle = 0 }: Light) {
      if (size <= 0 || alpha <= 0) return;
      let sprite = sprites[used++];
      if (!sprite) {
        sprite = new pixi.Sprite(texture);
        sprite.anchor.set(0.5);
        // Adding light to a bright background does nothing but wash it out.
        sprite.blendMode = dark ? "add" : "normal";
        sprites.push(sprite);
        all.addChild(sprite);
      }
      sprite.visible = true;
      sprite.position.set(x, y);
      sprite.scale.set((size * stretch) / SIZE, size / SIZE);
      sprite.rotation = angle;
      sprite.tint = color;
      sprite.alpha = Math.min(1, alpha);
    },
  };
}
export type Lights = ReturnType<typeof makeLights>;

export interface Puff {
  x: number;
  y: number;
  r: number;
}

/** Colours of a cloud, from its rim to its heart. */
const FIRE = [INK, 0xd9301c, 0xff6a1f, 0xffb02e, 0xffe58a];
const SMOKE = [INK, 0x3b2c33, 0x54404a, 0x76565a, 0xd9572c];
/** How much smaller and higher each of these layers is, in shares of a puff. */
const SHRINK = [1, 1, 0.78, 0.54, 0.3];

/** A cartoon cloud of round puffs with an ink outline. `cooled` turns it from fire (0) into smoke (1). */
export function drawCloud(g: Shape, puffs: Puff[], cooled: number, outline = 7): void {
  SHRINK.forEach((shrink, layer) => {
    for (const { x, y, r } of puffs) {
      const size = r * shrink + (layer ? 0 : Math.min(outline, r * 0.3));
      if (size > 0.5) g.circle(x, y - r * (1 - shrink) * 0.45, size);
    }
    g.fill({ color: mix(FIRE[layer], SMOKE[layer], cooled) });
  });
}

/** Glowing bits that fly out from a point, slow down and go out. `angle` and `spread` say where to. */
export function drawSparks(lights: Lights, from: Puff, age: number, { count, life, speed, colors, angle = 0, spread = Math.PI, salt = 0, fall = 500 }: {
  count: number; life: number; speed: number; colors: number[]; angle?: number; spread?: number; salt?: number; fall?: number;
}): void {
  if (age < 0 || age > life) return;
  for (let k = 0; k < count; k++) {
    const [a, b, c] = [scatter(k, salt + 1), scatter(k, salt + 2), scatter(k, salt + 3)];
    const lasts = life * (0.35 + 0.65 * c);
    if (age > lasts) continue;
    const left = 1 - age / lasts;
    const way = angle + (a * 2 - 1) * spread;
    // Air slows them down.
    const far = (speed * (0.25 + 0.75 * b) * (1 - maths.exp(-4 * age))) / 4;
    const now = speed * (0.25 + 0.75 * b) * maths.exp(-4 * age);
    const [vx, vy] = [maths.cos(way) * now, maths.sin(way) * now + fall * age];
    lights.add({
      x: from.x + maths.cos(way) * (from.r + far), y: from.y + maths.sin(way) * (from.r + far) + (fall * age * age) / 2,
      size: (10 + 16 * c) * (0.4 + 0.6 * left), color: colors[k % colors.length], alpha: Math.min(1, 2 * left),
      stretch: 1 + maths.hypot(vx, vy) / 260, angle: maths.atan2(vy, vx),
    });
  }
}
