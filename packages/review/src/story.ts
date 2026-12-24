import { PHYSICS_HZ, SimRun, timelineOf, type RunOptions, type SimEvent, type SimulationDefinition, type Standing } from "@reels/core";
import { longestWait, readContest, SAMPLES, type Contest } from "@reels/casting";

/** What the renderer writes next to a video, as far as a review needs it. */
export interface Manifest {
  sim: string;
  seed: number;
  hook: string;
  params: Record<string, unknown>;
  video: RunOptions["video"];
  frames: number;
  finishTime: number | null;
  /** When each kind of event happened. */
  timeline: Record<string, number[]>;
}

export interface Story extends Contest {
  events: SimEvent[];
  finishTime: number | null;
  seconds: number;
  /** Standings `SAMPLES` times a second; empty when the simulation has no contest. */
  standings: Standing[][];
  /** Longest stretch without a turn. */
  longestWait: { from: number; seconds: number };
  physics: Physics | null;
}

export interface Physics {
  bodies: number;
  /** Flights between contacts, and how much their downward pull differs (0 = the same pull every time). */
  flights: number;
  pullSpread: number;
  /** How springy the middle bounce is (1 = as fast out as in), and how far apart the middle half of all bounces is. */
  bounce: number;
  bounceSpread: number;
  /** Closest that two bodies come to copying each other's path, as a share of the path's size (0 = a perfect copy). */
  copy: { a: number; b: number; delay: number; distance: number } | null;
}

/** Plays a simulation again without drawing it, watching what happens on the way. */
export function tellStory(def: SimulationDefinition, options: RunOptions): Story {
  // One physics step per frame, to follow bounces exactly. Results do not depend on the frame rate.
  const run = new SimRun(def, { ...options, video: { ...options.video, fps: PHYSICS_HZ } });
  const standings: Standing[][] = [];
  const paths = new BodyPaths();
  const watch = () => {
    if (def.standings && run.frame % (PHYSICS_HZ / SAMPLES) === 0) standings.push(def.standings(run.state));
    if (run.finishTime === null) paths.add(run.state);
  };
  watch();
  while (!run.done) {
    run.advanceFrame();
    watch();
  }
  const contest = readContest(standings);
  return {
    events: run.events,
    finishTime: run.finishTime,
    seconds: run.time,
    standings,
    ...contest,
    longestWait: longestWait(contest.turns, run.finishTime ?? run.time),
    physics: paths.measure(),
  };
}

/** Whether a replay ended the way the video did. It will not if the simulation changed since the render. */
export function matches(story: Story, manifest: Manifest): boolean {
  const timeline = timelineOf(story.events);
  return (
    story.finishTime === manifest.finishTime &&
    Object.keys({ ...timeline, ...manifest.timeline }).every((type) => timeline[type]?.length === manifest.timeline[type]?.length)
  );
}

type Point = { x: number; y: number };

const isPoint = (v: unknown): v is Point =>
  typeof v === "object" && v !== null && Number.isFinite((v as Point).x) && Number.isFinite((v as Point).y);

/** More things than this in one list are scenery, such as posts. */
const MOST_BODIES = 12;

/** Follows everything in a simulation's state that has a position and moves. */
export class BodyPaths {
  private readonly tracks = new Map<string, { x: number[]; y: number[] }>();

  add(state: unknown): void {
    if (typeof state !== "object" || state === null) return;
    for (const [key, value] of Object.entries(state)) {
      if (!Array.isArray(value) || value.length === 0 || value.length > MOST_BODIES || !value.every(isPoint)) continue;
      value.forEach((p, i) => {
        const id = `${key}.${i}`;
        const track = this.tracks.get(id) ?? this.tracks.set(id, { x: [], y: [] }).get(id)!;
        track.x.push(p.x);
        track.y.push(p.y);
      });
    }
  }

  measure(): Physics | null {
    const bodies = [...this.tracks.values()].filter(({ x, y }) => spread(x) + spread(y) > 50);
    if (bodies.length === 0) return null;
    const pulls: number[] = [];
    const bounces: number[] = [];
    for (const { x, y } of bodies) {
      const flights = findFlights(x, y);
      pulls.push(...flights.map((f) => f.pull));
      for (let i = 1; i < flights.length; i++) {
        const [before, after] = [flights[i - 1], flights[i]];
        if (after.from - before.to <= 0.05 * PHYSICS_HZ) bounces.push(springiness(before.end, after.start));
      }
    }
    return {
      bodies: bodies.length,
      flights: pulls.length,
      pullSpread: (quantile(pulls, 0.9) - quantile(pulls, 0.1)) / Math.max(1, Math.abs(quantile(pulls, 0.5))),
      bounce: quantile(bounces, 0.5),
      bounceSpread: quantile(bounces, 0.75) - quantile(bounces, 0.25),
      copy: closestCopy(bodies),
    };
  }
}

const spread = (values: number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity) - values.reduce((a, b) => Math.min(a, b), Infinity);

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

interface Flight {
  from: number;
  to: number;
  pull: number;
  /** Velocity at both ends, in pixels per second. */
  start: Point;
  end: Point;
}

/**
 * Speed away from a surface over speed towards it. The surface pushes straight out, so the direction
 * of the change in velocity tells how the surface was turned. For one material this is always the same.
 */
function springiness(before: Point, after: Point): number {
  const push = { x: after.x - before.x, y: after.y - before.y };
  return -(after.x * push.x + after.y * push.y) / (before.x * push.x + before.y * push.y || -Infinity);
}

/** Stretches of at least a tenth of a second in which nothing but a steady pull acts on a body. */
function findFlights(x: number[], y: number[]): Flight[] {
  const flights: Flight[] = [];
  const pull = (i: number) => (y[i + 1] - 2 * y[i] + y[i - 1]) * PHYSICS_HZ ** 2;
  const velocity = (i: number) => ({ x: (x[i + 1] - x[i]) * PHYSICS_HZ, y: (y[i + 1] - y[i]) * PHYSICS_HZ });
  let from = 1;
  for (let i = 2; i < y.length; i++) {
    const steady = i < y.length - 1 && Math.abs(pull(i) - pull(i - 1)) < 0.02 * Math.abs(pull(i - 1)) + 1;
    if (steady) continue;
    const start = velocity(from);
    if (i - from >= 0.1 * PHYSICS_HZ && Math.hypot(start.x, start.y) > 1) {
      flights.push({ from, to: i - 1, pull: pull((from + i - 1) >> 1), start, end: velocity(i - 2) });
    }
    from = i;
  }
  return flights;
}

/** Looks for two bodies where one takes the path the other took a moment earlier. */
function closestCopy(bodies: { x: number[]; y: number[] }[]): Physics["copy"] {
  const STEP = PHYSICS_HZ / 20;
  const LONGEST_DELAY = 5 * PHYSICS_HZ;
  let best: Physics["copy"] = null;
  bodies.forEach((a, i) => {
    bodies.forEach((b, j) => {
      if (i === j) return;
      const size = Math.max(spread(a.x), spread(a.y));
      const length = Math.min(a.x.length, b.x.length);
      for (let delay = 0; delay <= Math.min(LONGEST_DELAY, length / 2); delay += STEP) {
        let sum = 0;
        let n = 0;
        for (let k = 0; k + delay < length; k += STEP) {
          sum += Math.hypot(a.x[k] - b.x[k + delay], a.y[k] - b.y[k + delay]);
          n++;
        }
        const distance = sum / n / size;
        if (!best || distance < best.distance) best = { a: i, b: j, delay: delay / PHYSICS_HZ, distance };
      }
    });
  });
  return best;
}
