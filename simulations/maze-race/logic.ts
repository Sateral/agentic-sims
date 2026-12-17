import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";
import { ALGORITHMS, runSearch, type AlgorithmId } from "./algorithms";
import { generateMaze, manhattan, type Maze } from "./maze";

export const params = z.object({
  /** Cells per side of the maze (the tile grid is 2n+1). */
  cells: z.number().int().min(5).max(30).default(15),
  /** Share of dead ends opened into loops, 0..1. */
  braid: z.number().min(0).max(1).default(0.35),
  /** Seconds from GO until the last racer reaches the exit. */
  raceSeconds: z.number().min(5).max(55).default(28),
  /** Algorithm the maze is picked to favour, or "any" for the closest race. Results are always real searches. */
  favorite: z.enum(["any", "bfs", "dfs", "astar", "greedy"]).default("any"),
  /** Mazes to try when looking for a close race. */
  attempts: z.number().int().min(1).max(400).default(120),
});
export type Params = z.infer<typeof params>;

/** Seconds of countdown before the race starts. */
export const INTRO = 1.3;

export interface Racer {
  id: AlgorithmId;
  name: string;
  order: number[];
  path: number[];
  /** Tiles explored so far. */
  progress: number;
  /** 1-based finishing place, 0 while racing. */
  place: number;
  foundAt: number;
  /** Closest straight-line (Manhattan) distance to the exit reached so far. */
  best: number;
}

export interface State {
  maze: Maze;
  start: number;
  goal: number;
  startDist: number;
  racers: Racer[];
  /** Tiles each racer explores per second (the same for all: a fair race). */
  rate: number;
  clock: number;
  finished: number;
  countdown: number;
  /** Racer currently closest to the exit, or -1 before anyone pulls ahead. */
  leader: number;
  nextBeat: number;
  time: number;
}

export function vary(rng: Rng): Partial<Params> {
  // BFS checks every tile in rings around the start, so on a long maze it can't
  // come first; it races as the slow-but-sure underdog that finds the shortest route.
  const favorite = rng.pick(["any", "dfs", "dfs", "astar", "astar", "greedy", "greedy"] as const);
  return {
    cells: rng.int(13, 17),
    braid: rng.range(0.2, 0.5),
    raceSeconds: rng.range(24, 32),
    favorite,
  };
}

interface Candidate {
  maze: Maze;
  start: number;
  goal: number;
  searches: ReturnType<typeof runSearch>[];
  score: number;
}

function randomCell(rng: Rng, cells: number, size: number, xr: [number, number], yr: [number, number]): number {
  const x = 1 + 2 * rng.int(Math.floor(xr[0] * (cells - 1)), Math.floor(xr[1] * (cells - 1)));
  const y = 1 + 2 * rng.int(Math.floor(yr[0] * (cells - 1)), Math.floor(yr[1] * (cells - 1)));
  return y * size + x;
}

/**
 * Lower is better: a close fight for first, nobody done in the opening
 * seconds, and (when set) the favourite on top. Every number comes from
 * really running the four searches on that maze.
 */
function score(counts: number[], favorite: Params["favorite"]): number {
  const sorted = [...counts].sort((a, b) => a - b);
  const [c1, c2] = sorted;
  const last = sorted[sorted.length - 1];
  let s = (c2 - c1) / c1;
  if (c1 === c2) s += 1; // a tie for first is an anticlimax
  if (c1 / last < 0.4) s += (0.4 - c1 / last) * 4; // winner done too early, the rest drags
  if (favorite !== "any") {
    const fav = counts[ALGORITHMS.findIndex((a) => a.id === favorite)];
    if (fav !== c1 || c1 === c2) s += 10;
  }
  return s;
}

export function init(p: Params, { rng }: InitContext): State {
  let best: Candidate | null = null;
  for (let i = 0; i < p.attempts; i++) {
    const maze = generateMaze(p.cells, p.braid, rng);
    const size = maze.size;
    // Start and exit in opposite corners' regions, flipped at random.
    const flip = rng.next() < 0.5;
    const a = randomCell(rng, p.cells, size, [0, 0.35], flip ? [0.65, 1] : [0, 0.35]);
    const b = randomCell(rng, p.cells, size, [0.65, 1], flip ? [0, 0.35] : [0.65, 1]);
    const [start, goal] = rng.next() < 0.5 ? [a, b] : [b, a];
    const dfsRng = rng.fork(`dfs${i}`);
    const searches = ALGORITHMS.map((alg) => runSearch(alg.id, maze, start, goal, dfsRng));
    const s = score(searches.map((x) => x.order.length), p.favorite);
    if (!best || s < best.score) best = { maze, start, goal, searches, score: s };
    if (s < 0.08) break;
  }
  const { maze, start, goal, searches } = best!;
  const startDist = manhattan(maze.size, start, goal);
  const racers = ALGORITHMS.map((alg, i) => ({
    id: alg.id,
    name: alg.name,
    order: searches[i].order,
    path: searches[i].path,
    progress: 0,
    place: 0,
    foundAt: -1,
    best: startDist,
  }));
  const longest = Math.max(...racers.map((r) => r.order.length));
  return {
    maze,
    start,
    goal,
    startDist,
    racers,
    rate: longest / p.raceSeconds,
    clock: 0,
    finished: 0,
    countdown: 0,
    leader: -1,
    nextBeat: INTRO,
    time: 0,
  };
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  s.time = time + dt;
  if (s.time < INTRO) {
    // 3, 2, 1 ... then GO at INTRO.
    const beat = Math.floor((s.time / INTRO) * 3);
    if (beat > s.countdown - 1 && s.countdown < 3) {
      emit("count", { n: 3 - s.countdown });
      s.countdown++;
    }
    return;
  }
  if (s.countdown === 3) {
    emit("go");
    s.countdown++;
  }

  s.clock += dt * s.rate;
  while (s.clock >= 1) {
    s.clock -= 1;
    let placedThisTick = 0;
    s.racers.forEach((r, i) => {
      if (r.place) return;
      const tile = r.order[r.progress++];
      const d = manhattan(s.maze.size, tile, s.goal);
      if (d < r.best) r.best = d;
      if (r.progress === r.order.length) {
        r.place = s.finished + 1; // racers finishing on the same tick share a place
        r.foundAt = s.time;
        placedThisTick++;
        emit("found", { racer: i, place: r.place, explored: r.order.length, path: r.path.length });
      }
    });
    s.finished += placedThisTick;
    updateLeader(s, emit);
  }

  // One soft beat that speeds up and climbs in pitch as the race leader nears
  // the exit, instead of a sound per tile (four racers made that a wall of beeps).
  if (s.finished < s.racers.length && s.time >= s.nextBeat) {
    const close = leaderCloseness(s);
    emit("beat", { closeness: close });
    s.nextBeat += 0.5 - 0.25 * close;
  }
}

function leaderCloseness(s: State): number {
  let best = s.startDist;
  for (const r of s.racers) if (!r.place) best = Math.min(best, r.best);
  return 1 - best / s.startDist;
}

/** Emits "lead" when a racer still searching gets strictly closer to the exit than the current leader. */
function updateLeader(s: State, emit: StepContext["emit"]): void {
  const current = s.leader >= 0 && !s.racers[s.leader].place ? s.racers[s.leader].best : s.startDist;
  let next = s.leader >= 0 && !s.racers[s.leader].place ? s.leader : -1;
  let best = current;
  s.racers.forEach((r, i) => {
    if (!r.place && r.best < best) {
      best = r.best;
      next = i;
    }
  });
  if (next !== s.leader && next >= 0) emit("lead", { racer: next });
  s.leader = next;
}

export function isFinished(s: State): boolean {
  return s.finished >= s.racers.length;
}
