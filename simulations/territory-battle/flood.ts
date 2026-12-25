/** The winner's own ending: it breaks out of the circle, and its colour runs over the whole screen. */
import { maths, type ViewContext } from "@reels/core";
import { easeOut, mix } from "./weapons/effects";
import { scatter } from "./weapons/weapon";

type Pixi = ViewContext<unknown>["pixi"];

/** Seconds from the breakout until the last corner is covered. */
const SPREADS = 0.95;
/** Seconds new ground stays lit. */
const LIT = 0.4;
/** How uneven the front is, as a share of the way it has to go, and how many tongues it has. */
const RAGGED = 0.3;
const TONGUES = 9;

interface Area {
  width: number;
  height: number;
  /** The circle, in pixels. */
  x: number;
  y: number;
  radius: number;
  /** Pixels per square. */
  tile: number;
}

/**
 * Draws the flood `age` seconds after the breakout, over everything in `layer`. The squares are those of the board,
 * carried on to the edges of the screen; a pixel of the picture is a square.
 */
export function makeFlood(pixi: Pixi, layer: InstanceType<Pixi["Container"]>, { width, height, x, y, radius, tile }: Area) {
  // The board has a square around its middle, so counting from there makes both grids meet.
  const left = Math.ceil(x / tile);
  const above = Math.ceil(y / tile);
  const columns = left + Math.ceil((width - x) / tile) + 1;
  const rows = above + Math.ceil((height - y) / tile) + 1;
  const pixels = new Uint32Array(columns * rows);
  const picture = new pixi.BufferImageSource({ resource: new Uint8Array(pixels.buffer), width: columns, height: rows, format: "rgba8unorm", scaleMode: "nearest" });
  const sprite = new pixi.Sprite(new pixi.Texture({ source: picture }));
  sprite.position.set(x - (left + 0.5) * tile, y - (above + 0.5) * tile);
  sprite.setSize(columns * tile, rows * tile);
  sprite.visible = false;
  layer.addChild(sprite);

  /** When the flood reaches each square, or Infinity inside the circle, where the board itself is. */
  const reached = new Float32Array(columns * rows);
  const farthest = maths.hypot(Math.max(x, width - x), Math.max(y, height - y)) - radius;
  for (let k = 0; k < reached.length; k++) {
    const dx = ((k % columns) - left) * tile;
    const dy = (Math.floor(k / columns) - above) * tile;
    const far = (maths.hypot(dx, dy) - radius) / farthest;
    const angle = maths.atan2(dy, dx);
    const tongue = 0.5 + 0.32 * maths.sin(TONGUES * angle + 5 * far) + 0.18 * maths.sin(2.7 * TONGUES * angle - 9 * far);
    const late = RAGGED * Math.min(1, 4 * Math.max(0, far)) * (0.8 * tongue + 0.2 * scatter(k));
    // It bursts out and slows down on the way.
    reached[k] = far < 0 ? Infinity : SPREADS * ((far + late) / (1 + RAGGED)) ** 1.3;
  }

  return (age: number, color: number, settled: number) => {
    sprite.visible = age >= 0;
    if (!sprite.visible) return;
    for (let k = 0; k < pixels.length; k++) {
      const since = age - reached[k];
      if (since < 0 || reached[k] === Infinity) {
        pixels[k] = 0;
        continue;
      }
      const c = mix(color, settled, easeOut(since / LIT) * (0.96 + 0.04 * scatter(k, 1)));
      // Red comes first in memory.
      pixels[k] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16);
    }
    picture.update();
  };
}
