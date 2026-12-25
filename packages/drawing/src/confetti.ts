import type { Rng } from "@reels/core";
import type { Pixi } from "./pixi";

interface Burst {
  x: number;
  y: number;
  count: number;
  /** Slowest and fastest, in pixels per second. */
  speed: [number, number];
  /** Pixels per second that all of it goes up on top of that. */
  lift: number;
  /** Smallest and largest, in pixels. */
  size: [number, number];
  /** One that is named twice comes twice as often. */
  colors: number[];
}

/** Confetti for a winner. Add `layer` where it belongs, and call `draw` for every picture until all of it is gone. */
export function makeConfetti(pixi: Pixi, rng: Rng, bottom: number) {
  const layer = new pixi.Graphics();
  let bits: { x: number; y: number; vx: number; vy: number; size: number; color: number }[] = [];
  return {
    layer,
    burst({ x, y, count, speed, lift, size, colors }: Burst) {
      for (let k = 0; k < count; k++) {
        const angle = rng.range(0, Math.PI * 2);
        const pace = rng.range(...speed);
        bits.push({ x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace - lift, size: rng.range(...size), color: rng.pick(colors) });
      }
    },
    /** Draws it `dt` seconds later. */
    draw(dt: number) {
      layer.clear();
      for (const bit of bits) {
        bit.vy += 1500 * dt;
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        layer.rect(bit.x, bit.y, bit.size, bit.size).fill({ color: bit.color });
      }
      bits = bits.filter((bit) => bit.y < bottom);
    },
  };
}
