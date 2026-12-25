import { maths } from "@reels/core";
import type { State } from "./logic";
import { clamp, heatColor, makeLights, mix } from "./weapons/effects";
import { scatter, type Scene } from "./weapons/weapon";

/** Turns per tile that ground burns for when it is as hot as it gets. */
const HOTTEST = 0.15;
/** Seconds for which ground glows after it was hit, however short it burns. */
const FRESH = 0.7;
/** About how many tiles have a flame on them, on a board of this many. */
const FLAMES = 0.05 * 25_000;
/** How high a flame rises, in pixels, and how wide it is. */
const HIGH = 74;
const WIDE = 62;

/** How hot a tile without an owner is: 0 is cold, 1 the hottest. */
export function heatOf(s: State, tile: number, time: number): number {
  const left = s.burnsUntil[tile] - s.turn;
  if (left <= 0) return 0;
  return clamp(Math.min(0.75, left / (HOTTEST * s.board.tiles.length)) + 0.7 * clamp(1 - (time - s.since[tile]) / FRESH));
}

/** What burning ground looks like. The glow moves over it in slow waves, as thousands of tiles that flicker hurt the eyes. */
export function groundColor(empty: number, heat: number, tile: number, width: number, time: number): number {
  const [x, y] = [tile % width, Math.floor(tile / width)];
  const wave = 0.07 * maths.sin(x * 0.31 + time * 2.1) * maths.sin(y * 0.27 - time * 1.7);
  return mix(empty, heatColor(heat + wave - 0.22 * scatter(tile)), clamp(heat * 5));
}

/** Molten ground, from when it was hit until it is dark, in even steps of time. */
const EMBERS = [0xfff4c2, 0xffe676, 0xffc23a, 0xff9422, 0xf7601a, 0xc93414, 0x8a2114, 0x4d1812];

/** What molten ground looks like when it has `cooled` from 0 to 1. Every tile takes a little more or less time. */
export function emberColor(empty: number, cooled: number, tile: number): number {
  const at = clamp(cooled * (1 + 0.35 * scatter(tile, 6) * cooled)) * EMBERS.length;
  const step = Math.min(EMBERS.length - 1, Math.floor(at));
  return mix(EMBERS[step], EMBERS[step + 1] ?? empty, at - step);
}

/** Flames on burning ground. The board starts at 0, 0 and `size` is that of a tile. */
export function makeFlames(pixi: Scene["pixi"], layer: Scene["ground"], dark: boolean, size: number) {
  const lights = makeLights(pixi, layer, dark);
  return (s: State, time: number) => {
    lights.clear();
    const { tiles, width } = s.board;
    const share = Math.min(1, FLAMES / tiles.length);
    for (const tile of tiles) {
      if (s.burnsUntil[tile] <= s.turn || s.owner[tile] >= 0) continue;
      const a = scatter(tile, 3);
      if (a > share) continue;
      const heat = heatOf(s, tile, time);
      const b = scatter(tile, 4);
      const part = (time * (0.9 + 0.7 * b) + 7 * scatter(tile, 5)) % 1;
      const strong = Math.sqrt(heat);
      lights.add({
        x: ((tile % width) + 0.5) * size + 9 * maths.sin(time * 5 + 20 * b) * part,
        y: (Math.floor(tile / width) + 0.5) * size - HIGH * strong * part,
        size: WIDE * strong * (1 - 0.7 * part), color: heatColor(0.85 - 0.5 * part), alpha: 0.85 * Math.min(1, part * 6) * (1 - part), stretch: 1.7, angle: Math.PI / 2,
      });
    }
  };
}
