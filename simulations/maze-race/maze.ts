import { maths, type Rng } from "@reels/core";

/**
 * A maze stored as a tile grid of (2 cols + 1) x (2 rows + 1): odd coordinates
 * are cells, the tiles between them are walls or openings, the border is wall.
 */
export interface Maze {
  /** Tiles per row. */
  width: number;
  /** 1 = open, 0 = wall; index = y * width + x. */
  open: Uint8Array;
}

export const SHAPES = ["full", "disc", "heart", "diamond", "hexagon", "cross", "ring", "blob"] as const;
export type Shape = (typeof SHAPES)[number];

/** Whether a cell belongs to the maze; u and v run from -1 to 1 across the grid, v pointing down. */
type Outline = (u: number, v: number) => boolean;

function outline(shape: Shape, rng: Rng): Outline {
  switch (shape) {
    case "full":
      return () => true;
    case "disc":
      return (u, v) => u * u + v * v <= 1.04;
    case "heart":
      // Two circles for the lobes, a wedge for the point.
      return (u, v) =>
        (Math.abs(u) - 0.5) ** 2 + (v + 0.45) ** 2 <= 0.28 || (v >= -0.3 && Math.abs(u) <= 0.79 * (1.05 - v));
    case "diamond":
      return (u, v) => Math.abs(u) + Math.abs(v) <= 1.12;
    case "hexagon":
      return (u, v) => Math.abs(u) <= 1.3 - 0.75 * Math.abs(v);
    case "cross":
      return (u, v) => Math.abs(u) <= 0.5 || Math.abs(v) <= 0.45;
    case "ring":
      return (u, v) => u * u + v * v <= 1.04 && u * u + v * v >= 0.13;
    case "blob": {
      // A new outline every time: a circle bent by a few random waves.
      const waves = [2, 3, 4, 5].map((k) => ({ k, size: rng.range(0.03, 0.34 / k), phase: rng.range(0, Math.PI * 2) }));
      return (u, v) => {
        const angle = maths.atan2(v, u);
        return maths.hypot(u, v) <= waves.reduce((r, w) => r + w.size * maths.cos(w.k * angle + w.phase), 0.93);
      };
    }
  }
}

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

export interface MazeOptions {
  cols: number;
  rows: number;
  shape: Shape;
  /** 0 carves long winding corridors, 1 many short branches. */
  branching: number;
  /** Share of dead ends opened into loops. */
  braid: number;
}

/** Carves outwards from one cell until the outline is full, then opens some dead ends. */
export function generateMaze({ cols, rows, shape, branching, braid }: MazeOptions, rng: Rng): Maze {
  const width = cols * 2 + 1;
  const open = new Uint8Array(width * (rows * 2 + 1));
  const at = (x: number, y: number) => y * width + x;
  const within = outline(shape, rng);
  const inside = (x: number, y: number) => {
    const col = (x - 1) / 2;
    const row = (y - 1) / 2;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    return within((2 * (col + 0.5)) / cols - 1, (2 * (row + 0.5)) / rows - 1);
  };

  // Start in the middle column, at the first cell inside the outline.
  let y0 = 2 * Math.floor(rows / 2) + 1;
  const x0 = 2 * Math.floor(cols / 2) + 1;
  while (y0 > 1 && !inside(x0, y0)) y0 -= 2;
  const active: [number, number][] = [[x0, y0]];
  open[at(x0, y0)] = 1;
  while (active.length) {
    const i = rng.next() < branching ? rng.int(0, active.length - 1) : active.length - 1;
    const [x, y] = active[i];
    const options = DIRS.filter(([dx, dy]) => inside(x + dx * 2, y + dy * 2) && !open[at(x + dx * 2, y + dy * 2)]);
    if (!options.length) {
      active.splice(i, 1);
      continue;
    }
    const [dx, dy] = rng.pick(options);
    open[at(x + dx, y + dy)] = 1;
    open[at(x + dx * 2, y + dy * 2)] = 1;
    active.push([x + dx * 2, y + dy * 2]);
  }

  // Loops make the race interesting: without them there is only one route to find.
  for (let y = 1; y < rows * 2; y += 2) {
    for (let x = 1; x < cols * 2; x += 2) {
      if (!open[at(x, y)]) continue;
      const walls = DIRS.filter(([dx, dy]) => !open[at(x + dx, y + dy)]);
      if (walls.length !== 3 || rng.next() >= braid) continue;
      const inner = walls.filter(([dx, dy]) => inside(x + dx * 2, y + dy * 2));
      if (!inner.length) continue;
      const [dx, dy] = rng.pick(inner);
      open[at(x + dx, y + dy)] = 1;
    }
  }
  return { width, open };
}

export function neighbors(maze: Maze, tile: number): number[] {
  const { width, open } = maze;
  const x = tile % width;
  const y = (tile - x) / width;
  const out: number[] = [];
  for (const [dx, dy] of DIRS) {
    const n = (y + dy) * width + (x + dx);
    if (open[n]) out.push(n);
  }
  return out;
}

export function manhattan(width: number, a: number, b: number): number {
  return Math.abs((a % width) - (b % width)) + Math.abs(Math.floor(a / width) - Math.floor(b / width));
}
