import type { Rng } from "@reels/core";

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

export type Shape = "full" | "disc" | "heart";

/** Whether a cell belongs to the shape; u and v run from -1 to 1 across the grid, v pointing down. */
const SHAPES: Record<Shape, (u: number, v: number) => boolean> = {
  full: () => true,
  disc: (u, v) => u * u + v * v <= 1.04,
  // Two circles for the lobes, a wedge for the point.
  heart: (u, v) =>
    (Math.abs(u) - 0.5) ** 2 + (v + 0.45) ** 2 <= 0.28 || (v >= -0.3 && Math.abs(u) <= 0.79 * (1.05 - v)),
};

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** Perfect maze by randomized depth-first carving, then `braid` of the dead ends opened up to add loops. */
export function generateMaze(cols: number, rows: number, shape: Shape, braid: number, rng: Rng): Maze {
  const width = cols * 2 + 1;
  const open = new Uint8Array(width * (rows * 2 + 1));
  const at = (x: number, y: number) => y * width + x;
  const inside = (x: number, y: number) => {
    const col = (x - 1) / 2;
    const row = (y - 1) / 2;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    return SHAPES[shape]((2 * (col + 0.5)) / cols - 1, (2 * (row + 0.5)) / rows - 1);
  };

  const first: [number, number] = [2 * Math.floor(cols / 2) + 1, 2 * Math.floor(rows / 2) + 1];
  const stack = [first];
  open[at(...first)] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(([dx, dy]) => inside(x + dx * 2, y + dy * 2) && !open[at(x + dx * 2, y + dy * 2)]);
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = rng.pick(options);
    open[at(x + dx, y + dy)] = 1;
    open[at(x + dx * 2, y + dy * 2)] = 1;
    stack.push([x + dx * 2, y + dy * 2]);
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
