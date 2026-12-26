/** Light for the dark looks: what was painted just now shines, and settled land keeps a deep colour instead of going grey. */
import { mix, type Layer, type Pixi } from "@reels/drawing";
import { FREE, placeOf, type Board } from "./board";
import type { State } from "./logic";

/** Tiles along each side of a patch of light. */
const PATCH = 4;
/** How bright new land shines, and that of a fighter on a rampage. Much more would turn it white, which glares. */
const SHINE = 0.4;
const WILD = 0.75;
/** How much further its channels lie apart in light and in settled land than in the colour itself. */
const RICHER = 1.45;

/** A more saturated version of a colour: red, green and blue. */
function richer(color: number): number[] {
  const channels = [16, 8, 0].map((shift) => (color >> shift) & 255);
  const grey = channels.reduce((a, b) => a + b) / 3;
  return channels.map((c) => Math.round(Math.max(0, Math.min(255, grey + (c - grey) * RICHER))));
}

/** The colour of land that nobody fights over: `share` of the colour on the paper, but more saturated. */
export function settled(paper: number, color: number, share: number): number {
  const [r, g, b] = richer(color);
  return mix(paper, (r << 16) | (g << 8) | b, share);
}

/**
 * Lays soft light over new land, which fades within `seconds`. It is a tiny picture, a pixel for each patch of tiles,
 * that is blurred by hand and stretched over the board, so it costs next to nothing. `size` is that of a tile, and the middle of
 * the circle is at 0, 0.
 */
export function makeGlow(pixi: Pixi, layer: Layer, board: Board, size: number, seconds: number, colors: number[]) {
  const lights = colors.map(richer);
  // A patch of nothing all around, for the light that spills over the edge.
  const { columns, rows } = board;
  const [width, height] = [columns, rows].map((tiles) => Math.ceil(tiles / PATCH) + 2);
  const bytes = new Uint8Array(4 * width * height);
  const picture = new pixi.BufferImageSource({ resource: bytes, width, height, format: "rgba8unorm", scaleMode: "linear" });
  const sprite = new pixi.Sprite(new pixi.Texture({ source: picture }));
  const patch = size * PATCH;
  const { x, y } = placeOf(board, 0);
  sprite.position.set((x - 0.5) * size - patch, (y - 0.5) * size - patch);
  sprite.setSize(patch * width, patch * height);
  sprite.blendMode = "add";
  layer.addChild(sprite);
  let light = new Float32Array(3 * width * height);
  let spare = new Float32Array(light.length);

  return (s: State, time: number, wild: number) => {
    light.fill(0);
    for (const t of s.board.tiles) {
      const owner = s.owner[t];
      const age = time - s.since[t];
      if (owner === FREE || age >= seconds) continue;
      const strength = ((1 - age / seconds) * (owner === wild ? WILD : SHINE)) / PATCH ** 2;
      const at = 3 * ((Math.floor(t / columns / PATCH) + 1) * width + Math.floor((t % columns) / PATCH) + 1);
      for (let c = 0; c < 3; c++) light[at + c] += lights[owner][c] * strength;
    }
    // Along the rows, then along the columns.
    for (const step of [3, 3 * width]) {
      for (let k = 0; k < light.length; k++) spare[k] = 0.5 * light[k] + 0.25 * ((light[k - step] ?? 0) + (light[k + step] ?? 0));
      [light, spare] = [spare, light];
    }
    for (let k = 0; k < width * height; k++) {
      for (let c = 0; c < 3; c++) bytes[4 * k + c] = Math.min(255, light[3 * k + c]);
      bytes[4 * k + 3] = 255;
    }
    picture.update();
  };
}
