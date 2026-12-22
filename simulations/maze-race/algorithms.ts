import type { Rng } from "@reels/core";
import { manhattan, neighbors, type Maze } from "./maze";

/** The full search, worked out up front: the sim then reveals it one tile per tick. */
export interface Search {
  /** Tiles in the order the algorithm explored them; the last one is the goal. */
  order: number[];
  /** For each entry of `order`, the tile it was reached from (the start points at itself). */
  from: number[];
  /** Start to goal, the route the algorithm found. */
  path: number[];
}

export type AlgorithmId = "bfs" | "dfs" | "astar" | "greedy";

export const ALGORITHM_NAMES: Record<AlgorithmId, string> = { bfs: "BFS", dfs: "DFS", astar: "A*", greedy: "Greedy" };

function finish(order: number[], parent: Map<number, number>, goal: number): Search {
  const path = [goal];
  while (parent.has(path[path.length - 1])) path.push(parent.get(path[path.length - 1])!);
  return { order, from: order.map((tile) => parent.get(tile) ?? tile), path: path.reverse() };
}

function bfs(maze: Maze, start: number, goal: number): Search {
  const order: number[] = [];
  const parent = new Map<number, number>();
  const seen = new Set([start]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const tile = queue[head];
    order.push(tile);
    if (tile === goal) break;
    for (const n of neighbors(maze, tile)) {
      if (seen.has(n)) continue;
      seen.add(n);
      parent.set(n, tile);
      queue.push(n);
    }
  }
  return finish(order, parent, goal);
}

/** DFS tries directions in a random order at each tile, so it can get lucky or hopelessly lost. */
function dfs(maze: Maze, start: number, goal: number, rng: Rng): Search {
  const order: number[] = [];
  const parent = new Map<number, number>();
  const done = new Set<number>();
  const stack = [start];
  while (stack.length) {
    const tile = stack.pop()!;
    if (done.has(tile)) continue;
    done.add(tile);
    order.push(tile);
    if (tile === goal) break;
    const next = neighbors(maze, tile).filter((n) => !done.has(n));
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    for (const n of next) {
      parent.set(n, tile);
      stack.push(n);
    }
  }
  return finish(order, parent, goal);
}

/** Best-first search. A* ranks by distance walked + estimate left; greedy only by the estimate. */
function bestFirst(maze: Maze, start: number, goal: number, greedy: boolean): Search {
  const h = (t: number) => manhattan(maze.width, t, goal);
  const order: number[] = [];
  const parent = new Map<number, number>();
  const cost = new Map([[start, 0]]);
  const done = new Set<number>();
  // Small grids, so a sorted scan is plenty fast and keeps tie-breaking obvious.
  const open: { tile: number; f: number; h: number; seq: number }[] = [{ tile: start, f: h(start), h: h(start), seq: 0 }];
  let seq = 1;
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[best];
      if (a.f < b.f || (a.f === b.f && (a.h < b.h || (a.h === b.h && a.seq > b.seq)))) best = i;
    }
    const { tile } = open[best];
    open.splice(best, 1);
    if (done.has(tile)) continue;
    done.add(tile);
    order.push(tile);
    if (tile === goal) break;
    for (const n of neighbors(maze, tile)) {
      if (done.has(n)) continue;
      const g = cost.get(tile)! + 1;
      if (cost.has(n) && cost.get(n)! <= g) continue;
      cost.set(n, g);
      parent.set(n, tile);
      open.push({ tile: n, f: greedy ? h(n) : g + h(n), h: h(n), seq: seq++ });
    }
  }
  return finish(order, parent, goal);
}

export function runSearch(id: AlgorithmId, maze: Maze, start: number, goal: number, rng: Rng): Search {
  switch (id) {
    case "bfs":
      return bfs(maze, start, goal);
    case "dfs":
      return dfs(maze, start, goal, rng);
    case "astar":
      return bestFirst(maze, start, goal, false);
    case "greedy":
      return bestFirst(maze, start, goal, true);
  }
}
