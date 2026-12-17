import type { Rng } from "@reels/core";

/**
 * A maze stored as a tile grid of size (2n+1) x (2n+1): odd coordinates are
 * cells, the tiles between them are walls or openings, the border is wall.
 */
export interface Maze {
  /** Tiles per side. */
  size: number;
  /** 1 = open, 0 = wall; index = y * size + x. */
  open: Uint8Array;
}

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

/** Perfect maze by randomized depth-first carving, then `braid` of the dead ends opened up to add loops. */
export function generateMaze(cells: number, braid: number, rng: Rng): Maze {
  const size = cells * 2 + 1;
  const open = new Uint8Array(size * size);
  const at = (x: number, y: number) => y * size + x;
  const stack: [number, number][] = [[1, 1]];
  open[at(1, 1)] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter(([dx, dy]) => {
      const nx = x + dx * 2;
      const ny = y + dy * 2;
      return nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && !open[at(nx, ny)];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = rng.pick(options);
    open[at(x + dx, y + dy)] = 1;
    open[at(x + dx * 2, y + dy * 2)] = 1;
    stack.push([x + dx * 2, y + dy * 2]);
  }

  // Loops make the race interesting: without them every algorithm walks the same single path.
  for (let y = 1; y < size - 1; y += 2) {
    for (let x = 1; x < size - 1; x += 2) {
      const walls = DIRS.filter(([dx, dy]) => !open[at(x + dx, y + dy)]);
      if (walls.length !== 3 || rng.next() >= braid) continue;
      const inner = walls.filter(([dx, dy]) => {
        const nx = x + dx * 2;
        const ny = y + dy * 2;
        return nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1;
      });
      if (!inner.length) continue;
      const [dx, dy] = rng.pick(inner);
      open[at(x + dx, y + dy)] = 1;
    }
  }
  return { size, open };
}

export function neighbors(maze: Maze, tile: number): number[] {
  const { size, open } = maze;
  const x = tile % size;
  const y = (tile - x) / size;
  const out: number[] = [];
  for (const [dx, dy] of DIRS) {
    const n = (y + dy) * size + (x + dx);
    if (open[n]) out.push(n);
  }
  return out;
}

export function manhattan(size: number, a: number, b: number): number {
  return Math.abs((a % size) - (b % size)) + Math.abs(Math.floor(a / size) - Math.floor(b / size));
}
