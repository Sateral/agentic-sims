import { z } from "zod";
import { look, track, type InitContext, type Rng, type StepContext } from "@reels/core";
import { music, pickBand } from "@reels/tunes";
import { ALGORITHM_NAMES, ALGORITHMS, runSearch, stepsTo, type AlgorithmId, type Search } from "./algorithms";
import { generateMaze, manhattan, SHAPES, type Maze } from "./maze";

const algorithm = z.enum(ALGORITHMS);

export const params = z.object({
  first: algorithm.default("bfs").meta({ title: "First racer", labels: ALGORITHM_NAMES }),
  second: algorithm.default("dfs").meta({ title: "Second racer", labels: ALGORITHM_NAMES }),
  /** Only the maze is chosen; the searches always run for real. */
  winner: z.enum(["any", "first", "second"]).default("any").meta({
    title: "Winner",
    description: "Looks for a maze this racer wins. The race itself is never faked.",
    labels: { any: "Either one", first: "First racer", second: "Second racer" },
  }),
  shape: z.enum(SHAPES).default("full").meta({ title: "Maze shape", labels: { blob: "Random outline" } }),
  /** Cells across the maze; the height follows from the space on screen. */
  cells: z.number().int().min(8).max(24).default(14).meta({ title: "Maze size", description: "Squares across the maze." }),
  /** Seconds from GO until the last racer reaches the exit. */
  raceSeconds: z.number().min(5).max(55).default(18).meta({ title: "Race length", unit: "s" }),
  branching: z.number().min(0).max(1).default(0.1).meta({ title: "Branching", description: "0 is long winding corridors, 1 is many short branches." }),
  braid: z.number().min(0).max(1).default(0.35).meta({ title: "Loops", description: "Share of dead ends opened into loops." }),
  /** 0..1; the colour drifts from there during the race. */
  color: z.number().min(0).max(1).default(0).meta({ title: "Starting colour" }),
  music,
  /** Picks the key, chords and pattern of the soundtrack. */
  song: z.number().int().min(0).max(999).default(0).meta({ title: "Song number" }),
  /** Mazes to try when looking for a good race. */
  attempts: z.number().int().min(1).max(400).default(150).meta({ hidden: true }),
  look,
});
export type Params = z.infer<typeof params>;

/** The countdown is three beats of the soundtrack. */
export const BEAT = track.BEAT;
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
  /** Fewest steps left to the exit so far, along the corridors. */
  best: number;
}

export interface State {
  maze: Maze;
  start: number;
  goal: number;
  /** Steps to the exit from every square, along the corridors. */
  stepsLeft: number[];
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
  song: number;
  time: number;
}

/** Pairs where one side practically always wins, which makes for a dull race. */
const ONE_SIDED = ["bfs-astar", "dfs-tremaux", "bfs-tremaux", "random-tremaux"];

const isDull = (a: AlgorithmId, b: AlgorithmId) => a === b || ONE_SIDED.includes(`${a}-${b}`) || ONE_SIDED.includes(`${b}-${a}`);

function pickMatchup(rng: Rng): [AlgorithmId, AlgorithmId] {
  for (;;) {
    const pair: [AlgorithmId, AlgorithmId] = [rng.pick(ALGORITHMS), rng.pick(ALGORITHMS)];
    if (!isDull(...pair)) return pair;
  }
}

/** The hand-on-the-wall walker needs few loops, or it goes round in circles. */
const WALL_BRAID = 0.15;

export function vary(rng: Rng): Partial<Params> {
  const [first, second] = pickMatchup(rng);
  return {
    first,
    second,
    cells: rng.int(12, 17),
    // Half the videos get an outline nobody has seen before.
    shape: rng.next() < 0.5 ? "blob" : rng.pick(SHAPES),
    braid: first === "wall" || second === "wall" ? rng.range(0, WALL_BRAID) : rng.range(0.15, 0.6),
    branching: rng.pick([rng.range(0, 0.1), rng.range(0.1, 0.5)]),
    raceSeconds: rng.range(16, 20),
    winner: rng.pick(["first", "second"] as const),
    color: rng.next(),
    song: rng.int(0, 999),
    music: pickBand(rng),
  };
}

export function fit(params: Params, keep: ReadonlySet<string>): Params {
  const p = { ...params };
  const rivalOf = (id: AlgorithmId) => ALGORITHMS.find((other) => !isDull(id, other))!;
  if (isDull(p.first, p.second)) {
    if (!keep.has("second")) p.second = rivalOf(p.first);
    else if (!keep.has("first")) p.first = rivalOf(p.second);
    else if (p.first === p.second) throw new Error("A racer cannot race itself");
  }
  if ((p.first === "wall" || p.second === "wall") && !keep.has("braid")) p.braid = Math.min(p.braid, WALL_BRAID);
  return p;
}

interface Candidate {
  maze: Maze;
  start: number;
  goal: number;
  searches: Search[];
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
    const maze = generateMaze({ cols: p.cells, rows, shape: p.shape, branching: p.branching, braid: p.braid }, rng);
    const cells: number[] = [];
    maze.open.forEach((open, t) => {
      if (open && (t % maze.width) % 2 === 1 && Math.floor(t / maze.width) % 2 === 1) cells.push(t);
    });
    const start = rng.pick(cells);
    const far = cells.filter((t) => manhattan(maze.width, start, t) >= p.cells * 0.9);
    if (!far.length) continue;
    const goal = rng.pick(far);
    const searchRng = rng.fork(`search${i}`);
    const searches = ids.map((id) => runSearch(id, maze, start, goal, searchRng)).filter((x) => x !== null);
    if (searches.length < ids.length) continue;
    const s = score(searches.map((x) => x.order.length), maze.open.reduce((n, o) => n + o, 0), p.winner);
    if (!best || s < best.score) best = { maze, start, goal, searches, score: s };
    if (s < 0.02) break;
  }
  if (!best) throw new Error("No maze both algorithms can solve; use more cells or attempts");
  const { maze, start, goal, searches } = best;
  const stepsLeft = stepsTo(maze, goal);
  const racers = ids.map((id, i) => ({
    id,
    name: ALGORITHM_NAMES[id],
    order: searches[i].order,
    from: searches[i].from,
    path: searches[i].path,
    progress: 0,
    place: 0,
    foundAt: -1,
    best: stepsLeft[start],
  }));
  const longest = Math.max(...racers.map((r) => r.order.length));
  return {
    maze,
    start,
    goal,
    stepsLeft,
    racers,
    rate: longest / p.raceSeconds,
    clock: 0,
    finished: 0,
    countdown: 0,
    leader: -1,
    pendingLead: -1,
    pulse: 0,
    intensity: 1,
    song: p.song,
    time: 0,
  };
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  s.time = time + dt;
  // The video runs on for a moment after the race. Nothing more happens in it.
  if (isFinished(s)) return;
  if (s.time < INTRO) {
    // 3, 2, 1 ... then GO at INTRO.
    const beat = Math.floor((s.time / INTRO) * 3);
    if (beat > s.countdown - 1 && s.countdown < 3) {
      emit("count", { n: 3 - s.countdown, song: s.song });
      s.countdown++;
    }
    return;
  }
  if (s.countdown === 3) {
    emit("go", { song: s.song });
    s.countdown++;
  }

  s.clock += dt * s.rate;
  while (s.clock >= 1) {
    s.clock -= 1;
    let placedThisTick = 0;
    s.racers.forEach((r, i) => {
      if (r.place) return;
      const d = s.stepsLeft[r.order[r.progress++]];
      if (d < r.best) r.best = d;
      if (r.progress === r.order.length) {
        r.place = s.finished + 1; // racers finishing on the same tick share a place
        r.foundAt = s.time;
        placedThisTick++;
        emit("found", { racer: i, place: r.place, explored: r.order.length, pulse: s.pulse, song: s.song });
      }
    });
    s.finished += placedThisTick;
    if (isFinished(s)) emit("resolve", { song: s.song });
    updateLeader(s);
  }

  // The soundtrack's clock. The music fills out as the first racer gets close
  // to finishing, then drops back once someone has won.
  while (s.finished < s.racers.length && s.time >= INTRO + (s.pulse * BEAT) / 4) {
    if (s.pulse % 16 === 0) {
      const done = Math.max(...s.racers.map((r) => r.progress / r.order.length));
      s.intensity = s.finished ? 0 : done > 0.68 ? 3 : done > 0.25 ? 2 : 1;
    }
    emit("beat", { pulse: s.pulse, intensity: s.intensity, song: s.song });
    if (s.pendingLead >= 0) emit("lead", { racer: s.pendingLead, pulse: s.pulse, song: s.song });
    s.pendingLead = -1;
    s.pulse++;
  }
}

/** Notes a lead change when a racer still searching gets strictly closer to the exit than the current leader. */
function updateLeader(s: State): void {
  const current = s.leader >= 0 && !s.racers[s.leader].place ? s.racers[s.leader].best : s.stepsLeft[s.start];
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
