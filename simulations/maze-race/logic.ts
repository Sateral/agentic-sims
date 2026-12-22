import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";
import { ALGORITHM_NAMES, runSearch, type AlgorithmId } from "./algorithms";
import { generateMaze, manhattan, type Maze } from "./maze";

const algorithm = z.enum(["bfs", "dfs", "astar", "greedy"]);

export const params = z.object({
  /** The two algorithms in this race. */
  first: algorithm.default("bfs"),
  second: algorithm.default("dfs"),
  /** Cells across the maze; the height follows from the space on screen. */
  cells: z.number().int().min(8).max(24).default(14),
  shape: z.enum(["full", "disc", "heart"]).default("full"),
  /** Share of dead ends opened into loops, 0..1. */
  braid: z.number().min(0).max(1).default(0.35),
  /** Seconds from GO until the last racer reaches the exit. */
  raceSeconds: z.number().min(5).max(55).default(18),
  /** Look for a maze this racer wins. Only the maze is chosen; the searches always run for real. */
  winner: z.enum(["any", "first", "second"]).default("any"),
  /** Mazes to try when looking for a good race. */
  attempts: z.number().int().min(1).max(400).default(150),
  /** Colour scheme, 0..3. */
  theme: z.number().int().min(0).max(3).default(0),
});
export type Params = z.infer<typeof params>;

/** The soundtrack runs at 120 BPM; the countdown is three beats of it. */
export const BEAT = 0.5;
export const INTRO = 3 * BEAT;

export interface Racer {
  id: AlgorithmId;
  name: string;
  order: number[];
  from: number[];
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
  /** A lead change waiting for the next sixteenth note, or -1. */
  pendingLead: number;
  /** Sixteenth notes played so far. */
  pulse: number;
  /** How full the soundtrack is, 0..3. Changes only at the start of a bar. */
  intensity: number;
  time: number;
}

// BFS against A* is left out: A* is a smarter BFS and practically never loses.
const MATCHUPS = [
  ["bfs", "dfs"],
  ["bfs", "dfs"],
  ["dfs", "astar"],
  ["greedy", "astar"],
  ["dfs", "greedy"],
  ["bfs", "greedy"],
] as const;

export function vary(rng: Rng): Partial<Params> {
  const [first, second] = rng.pick(MATCHUPS);
  return {
    first,
    second,
    cells: rng.int(13, 16),
    shape: rng.pick(["full", "full", "disc", "heart"] as const),
    braid: rng.range(0.25, 0.55),
    raceSeconds: rng.range(16, 20),
    winner: rng.pick(["first", "second"] as const),
    theme: rng.int(0, 3),
  };
}

interface Candidate {
  maze: Maze;
  start: number;
  goal: number;
  searches: ReturnType<typeof runSearch>[];
  score: number;
}

/** Lower is better. Every number comes from really running both searches on that maze. */
function score([a, b]: number[], openTiles: number, winner: Params["winner"]): number {
  const least = Math.min(a, b);
  // Close, but with a gap the eye can see (about a second).
  let s = Math.abs(Math.abs(a - b) / least - 0.06);
  // Both should have to roam: nobody wants a winner who walks straight out.
  s += 3 * Math.max(0, 0.5 - least / openTiles);
  if (a === b) s += 1;
  if (winner !== "any" && (winner === "first") !== a < b) s += 10;
  return s;
}

export function init(p: Params, { rng }: InitContext): State {
  const ids = [p.first, p.second];
  const rows = Math.round(p.cells * 1.1);
  let best: Candidate | null = null;
  for (let i = 0; i < p.attempts; i++) {
    const maze = generateMaze(p.cells, rows, p.shape, p.braid, rng);
    const cells: number[] = [];
    maze.open.forEach((open, t) => {
      if (open && (t % maze.width) % 2 === 1 && Math.floor(t / maze.width) % 2 === 1) cells.push(t);
    });
    const start = rng.pick(cells);
    const far = cells.filter((t) => manhattan(maze.width, start, t) >= p.cells);
    if (!far.length) continue;
    const goal = rng.pick(far);
    const searchRng = rng.fork(`search${i}`);
    const searches = ids.map((id) => runSearch(id, maze, start, goal, searchRng));
    const s = score(searches.map((x) => x.order.length), maze.open.reduce((n, o) => n + o, 0), p.winner);
    if (!best || s < best.score) best = { maze, start, goal, searches, score: s };
    if (s < 0.02) break;
  }
  if (!best) throw new Error("No maze with a start and exit far enough apart; use more cells or attempts");
  const { maze, start, goal, searches } = best;
  const startDist = manhattan(maze.width, start, goal);
  const racers = ids.map((id, i) => ({
    id,
    name: ALGORITHM_NAMES[id],
    order: searches[i].order,
    from: searches[i].from,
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
    pendingLead: -1,
    pulse: 0,
    intensity: 1,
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
      const d = manhattan(s.maze.width, tile, s.goal);
      if (d < r.best) r.best = d;
      if (r.progress === r.order.length) {
        r.place = s.finished + 1; // racers finishing on the same tick share a place
        r.foundAt = s.time;
        placedThisTick++;
        emit("found", { racer: i, place: r.place, explored: r.order.length, pulse: s.pulse });
      }
    });
    s.finished += placedThisTick;
    updateLeader(s);
  }

  // The soundtrack's clock. The music fills out as the first racer gets close
  // to finishing, then drops back once someone has won.
  while (s.finished < s.racers.length && s.time >= INTRO + (s.pulse * BEAT) / 4) {
    if (s.pulse % 16 === 0) {
      const done = Math.max(...s.racers.map((r) => r.progress / r.order.length));
      s.intensity = s.finished ? 0 : done > 0.68 ? 3 : done > 0.25 ? 2 : 1;
    }
    emit("beat", { pulse: s.pulse, intensity: s.intensity });
    if (s.pendingLead >= 0) emit("lead", { racer: s.pendingLead, pulse: s.pulse });
    s.pendingLead = -1;
    s.pulse++;
  }
}

/** Notes a lead change when a racer still searching gets strictly closer to the exit than the current leader. */
function updateLeader(s: State): void {
  const current = s.leader >= 0 && !s.racers[s.leader].place ? s.racers[s.leader].best : s.startDist;
  let next = s.leader >= 0 && !s.racers[s.leader].place ? s.leader : -1;
  let best = current;
  s.racers.forEach((r, i) => {
    if (!r.place && r.best < best) {
      best = r.best;
      next = i;
    }
  });
  if (next !== s.leader && next >= 0) s.pendingLead = next;
  s.leader = next;
}

export function isFinished(s: State): boolean {
  return s.finished >= s.racers.length;
}
