import type { Rng } from "@reels/core";
import { manhattan, neighbors, type Maze } from "./maze";

/** The full search, worked out up front: the sim then reveals it one square per tick. */
export interface Search {
  /** Squares in the order the algorithm visited them. Walkers may visit one several times. */
  order: number[];
  /** For each entry of `order`, the square it was reached from (a starting point has itself). */
  from: number[];
  /** For each entry of `order`, the straight-line squares left to the exit. */
  away: number[];
  /** Start to exit, the route the algorithm found. */
  path: number[];
}

export const ALGORITHMS = ["bfs", "dfs", "astar", "greedy", "twoway", "tremaux", "wall", "random"] as const;
export type AlgorithmId = (typeof ALGORITHMS)[number];

export const ALGORITHM_NAMES: Record<AlgorithmId, string> = {
  bfs: "BFS",
  dfs: "DFS",
  astar: "A*",
  greedy: "Greedy",
  twoway: "Two-way",
  tremaux: "Trémaux",
  wall: "Right hand",
  random: "Random",
};

function finish(maze: Maze, order: number[], parent: Map<number, number>, goal: number): Search {
  const path = [goal];
  while (parent.has(path[path.length - 1])) path.push(parent.get(path[path.length - 1])!);
  return {
    order,
    from: order.map((tile) => parent.get(tile) ?? tile),
    away: order.map((tile) => manhattan(maze.width, tile, goal)),
    path: path.reverse(),
  };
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
  return finish(maze, order, parent, goal);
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
  return finish(maze, order, parent, goal);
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
  return finish(maze, order, parent, goal);
}

/** Always expands a random square from the edge of what it knows. */
function randomSearch(maze: Maze, start: number, goal: number, rng: Rng): Search {
  const order: number[] = [];
  const parent = new Map<number, number>();
  const seen = new Set([start]);
  const edge = [start];
  while (edge.length) {
    const [tile] = edge.splice(rng.int(0, edge.length - 1), 1);
    order.push(tile);
    if (tile === goal) break;
    for (const n of neighbors(maze, tile)) {
      if (seen.has(n)) continue;
      seen.add(n);
      parent.set(n, tile);
      edge.push(n);
    }
  }
  return finish(maze, order, parent, goal);
}

/** Two BFS waves, one from each end, taking turns until they meet. */
function twoWay(maze: Maze, start: number, goal: number): Search {
  const sides = [start, goal].map((tile) => ({ queue: [tile], parent: new Map([[tile, tile]]) }));
  const order: number[] = [];
  const from: number[] = [];
  const away: number[] = [];
  const trace = (side: number, tile: number) => {
    const out = [tile];
    const { parent } = sides[side];
    while (parent.get(out[out.length - 1]) !== out[out.length - 1]) out.push(parent.get(out[out.length - 1])!);
    return out;
  };
  for (let turn = 0; ; turn = 1 - turn) {
    const [mine, other] = [sides[turn], sides[1 - turn]];
    const tile = mine.queue.shift();
    if (tile === undefined) continue;
    order.push(tile);
    from.push(mine.parent.get(tile)!);
    // What is left is the gap between the two waves.
    away.push(Math.min(...[...other.parent.keys()].map((t) => manhattan(maze.width, tile, t))));
    if (other.parent.has(tile)) return { order, from, away, path: [...trace(0, tile).reverse(), ...trace(1, tile).slice(1)] };
    for (const n of neighbors(maze, tile)) {
      if (mine.parent.has(n)) continue;
      mine.parent.set(n, tile);
      mine.queue.push(n);
    }
  }
}

/** Turns a walk, where every step moves to a neighbour, into a search. Null if it never got out. */
function walked(maze: Maze, walk: number[], goal: number): Search | null {
  if (walk[walk.length - 1] !== goal) return null;
  // The route is the walk with every detour that returned to the same square cut out.
  const path: number[] = [];
  for (const tile of walk) {
    const before = path.indexOf(tile);
    if (before >= 0) path.length = before;
    path.push(tile);
  }
  return {
    order: walk,
    from: walk.map((_, i) => walk[Math.max(0, i - 1)]),
    away: walk.map((tile) => manhattan(maze.width, tile, goal)),
    path,
  };
}

/** Explores like DFS but has to walk back out of every dead end. */
function tremaux(maze: Maze, start: number, goal: number, rng: Rng): Search | null {
  const seen = new Set([start]);
  const trail = [start];
  const walk = [start];
  while (trail.length && walk[walk.length - 1] !== goal) {
    const next = neighbors(maze, trail[trail.length - 1]).filter((n) => !seen.has(n));
    if (next.length) {
      const tile = rng.pick(next);
      seen.add(tile);
      trail.push(tile);
    } else {
      trail.pop();
      if (!trail.length) break;
    }
    walk.push(trail[trail.length - 1]);
  }
  return walked(maze, walk, goal);
}

/** Keeps its right hand on the wall. In a maze with loops this can circle forever. */
function wallFollower(maze: Maze, start: number, goal: number): Search | null {
  const steps = [1, maze.width, -1, -maze.width]; // clockwise: right, down, left, up
  let facing = Math.max(0, steps.findIndex((d) => maze.open[start + d]));
  const walk = [start];
  const limit = 3 * maze.open.length;
  while (walk[walk.length - 1] !== goal && walk.length < limit) {
    const tile = walk[walk.length - 1];
    // Right first, then straight on, left, and back.
    const turn = [1, 0, 3, 2].find((t) => maze.open[tile + steps[(facing + t) % 4]])!;
    facing = (facing + turn) % 4;
    walk.push(tile + steps[facing]);
  }
  return walked(maze, walk, goal);
}

/** Null when the algorithm cannot solve this maze. */
export function runSearch(id: AlgorithmId, maze: Maze, start: number, goal: number, rng: Rng): Search | null {
  switch (id) {
    case "bfs":
      return bfs(maze, start, goal);
    case "dfs":
      return dfs(maze, start, goal, rng);
    case "astar":
      return bestFirst(maze, start, goal, false);
    case "greedy":
      return bestFirst(maze, start, goal, true);
    case "twoway":
      return twoWay(maze, start, goal);
    case "tremaux":
      return tremaux(maze, start, goal, rng);
    case "wall":
      return wallFollower(maze, start, goal);
    case "random":
      return randomSearch(maze, start, goal, rng);
  }
}
