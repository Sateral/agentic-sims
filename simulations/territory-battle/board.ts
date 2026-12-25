import { maths } from "@reels/core";

export const FREE = -1;

/** A round board of square tiles; index = y * width + x. */
export interface Board {
  width: number;
  /** Every tile inside the circle. */
  tiles: number[];
  /** Tiles right, below, left and above each tile, in that order; -1 where the circle ends. */
  next: number[][];
}

export function makeBoard(width: number): Board {
  const c = (width - 1) / 2;
  const inside = (x: number, y: number) => (x - c) ** 2 + (y - c) ** 2 <= (width / 2) ** 2;
  const tiles: number[] = [];
  const next: number[][] = [];
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      if (inside(x, y)) tiles.push(y * width + x);
      next.push([[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => (inside(x + dx, y + dy) ? (y + dy) * width + x + dx : -1)));
    }
  }
  return { width, tiles, next };
}

export const distance = (width: number, a: number, b: number) =>
  maths.hypot((a % width) - (b % width), Math.floor(a / width) - Math.floor(b / width));
