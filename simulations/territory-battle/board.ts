import { maths } from "@reels/core";

export const FREE = -1;

/** Where the circle is on the screen, in pixels. It ends above y = 1590; Shorts and TikTok cover the area below with their own buttons. */
export const CIRCLE = { y: 1076, radius: 504 };

/** The square tiles that can be painted: a circle, or the whole screen once that has broken open. Both number their tiles alike. */
export interface Board {
  /** Tiles across the circle, which everything else is measured by. */
  width: number;
  /** Tiles in the circle. The clock of a battle counts in turns per tile of it. */
  area: number;
  /** Tiles in a row and in a column of the grid. index = y * columns + x, and the middle of the circle is the middle of the grid. */
  columns: number;
  rows: number;
  tiles: number[];
  /** Tiles right, below, left and above each tile, in that order; -1 where the board ends. */
  next: number[][];
}

/** Whether a tile is on the board, by how far to the right of the middle and below it that is. */
type Shape = (x: number, y: number) => boolean;

function lay(width: number, columns: number, rows: number, has: Shape): Omit<Board, "area"> {
  const inside = (x: number, y: number) => has(x - (columns - 1) / 2, y - (rows - 1) / 2);
  const tiles: number[] = [];
  const next: number[][] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (inside(x, y)) tiles.push(y * columns + x);
      next.push([[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => (inside(x + dx, y + dy) ? (y + dy) * columns + x + dx : -1)));
    }
  }
  return { width, columns, rows, tiles, next };
}

function circle(width: number, columns: number, rows: number): Board {
  const board = lay(width, columns, rows, (x, y) => x ** 2 + y ** 2 <= (width / 2) ** 2);
  return { ...board, area: board.tiles.length };
}

/** A circle of so many tiles across. */
export const makeBoard = (width: number): Board => circle(width, width, width);

/** A circle that will break open, and the board it opens up to: every tile on a screen of this size, in pixels. */
export function makeBreakable(width: number, screen: { width: number; height: number }): { board: Board; open: Board } {
  const { y, radius } = CIRCLE;
  const tile = (2 * radius) / width;
  const [side, above, below] = [screen.width / 2, y, screen.height - y].map((pixels) => pixels / tile + 0.5);
  /** The grid grows by as much on both sides, so that its middle stays that of the circle. */
  const around = (reach: number) => width + 2 * Math.max(0, Math.ceil(reach - 0.5 - width / 2));
  const [columns, rows] = [around(side), around(Math.max(above, below))];
  const board = circle(width, columns, rows);
  return { board, open: { ...lay(width, columns, rows, (dx, dy) => Math.abs(dx) < side && dy > -above && dy < below), area: board.area } };
}

export const distance = ({ columns }: Board, a: number, b: number) =>
  maths.hypot((a % columns) - (b % columns), Math.floor(a / columns) - Math.floor(b / columns));

/** How far a tile is to the right of the middle of the circle, and below it, in tiles. */
export const placeOf = ({ columns, rows }: Board, tile: number) => ({ x: (tile % columns) - (columns - 1) / 2, y: Math.floor(tile / columns) - (rows - 1) / 2 });

/** From -0.5 at the left edge of the circle to 0.5 at the right one, for sounds. */
export const sideOf = ({ width, columns }: Board, tile: number) => ((tile % columns) - (columns - width) / 2) / width - 0.5;
