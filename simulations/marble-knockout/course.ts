import type { Rng } from "@reels/core";
import { BEAT, type Plan } from "./race";

export const GRAVITY = 1800;
/** Pixels per second at which the course slides up into the teeth. */
export const SCROLL = 200;
/** Seconds of free fall before the first note. */
export const DROP = 0.6;
/** Screen height of the tips of the teeth. */
export const TEETH = 400;
/** Marble radius: the first size that fits. */
const SIZES = [31, 27, 23, 19];
const RELEASE = 480;
/** A post is gone this soon after it was hit. */
const POST_GONE = 0.15;
const SAMPLE = 1 / 90;

export interface Post {
  marble: number;
  x: number;
  y: number;
  radius: number;
  pitch: number;
  lead: boolean;
  /** Seconds after the first note; Infinity for a post its marble never gets to. */
  hitAt: number;
}

/** Free flight from `t` until the next arc begins. Times are seconds after the first note. */
export interface Arc {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Course {
  /** Marble radius. */
  size: number;
  /** posts[m][k] is hit by marble m on its k-th note. */
  posts: Post[][];
  /** arcs[m][0] is the opening drop; arcs[m][k + 1] leaves posts[m][k]. */
  arcs: Arc[][];
  /** Posts still ahead of a marble when it is caught. */
  leftovers: Post[];
}

/** How far the course has moved up, `t` seconds after the first note. */
export const scrollAt = (t: number) => SCROLL * Math.max(0, t + DROP);

export function along(arc: Arc, t: number): { x: number; y: number } {
  const dt = t - arc.t;
  return { x: arc.x + arc.vx * dt, y: arc.y + arc.vy * dt + (GRAVITY * dt * dt) / 2 };
}

interface Sample {
  t: number;
  x: number;
  y: number;
}

/** One flight in small steps, with its extent so that far-away posts can skip it. */
interface Path {
  points: Sample[];
  top: number;
  bottom: number;
}

function sample(arc: Arc, until: number): Path {
  const points: Sample[] = [];
  for (let t = arc.t; t < until; t += SAMPLE) points.push({ t, ...along(arc, t) });
  points.push({ t: until, ...along(arc, until) });
  const ys = points.map((p) => p.y);
  return { points, top: Math.min(...ys), bottom: Math.max(...ys) };
}

/**
 * Gives every marble its own route: one post per note, placed so that a marble obeying gravity
 * reaches it exactly on time. Works through all bounces of all marbles in order of time. Picking
 * where the next bounce happens fixes the speed needed, which fixes the angle of the current post.
 * Null when the plan turns out to be impossible.
 */
export function buildCourse(plan: Plan, width: number, rng: Rng): Course | null {
  for (const size of SIZES) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const course = tryCourse(plan, width, size, rng);
      if (course) return course;
    }
  }
  return null;
}

function tryCourse(plan: Plan, width: number, size: number, rng: Rng): Course | null {
  const [left, right] = [80, width - 80];
  const marbles = plan.hits.length;
  const barSeconds = plan.beatsPerBar * BEAT;
  const outAt = plan.outAt.map((b) => b * BEAT);
  /** Course height a marble should be at, from the plan. */
  const goalY = (m: number, t: number) => {
    const row = plan.heights[m];
    const bar = Math.min(row.length - 1, t / barSeconds);
    const a = Math.floor(bar);
    const height = row[a] + ((row[a + 1] ?? row[a]) - row[a]) * (bar - a);
    return scrollAt(t) + height;
  };
  // Lower notes get bigger posts, like the bars of a marimba.
  const radiusOf = (pitch: number) => size * Math.max(0.78, Math.min(1.12, 0.94 + (67 - pitch) * 0.02));

  const events = plan.hits
    .flatMap((hits, m) => hits.map((hit, k) => ({ ...hit, m, k, t: hit.beat * BEAT })))
    .sort((a, b) => a.t - b.t || a.m - b.m);
  const posts: Post[][] = plan.hits.map(() => []);
  const arcs: Arc[][] = plan.hits.map((_, m) => [
    { t: -DROP, x: left + ((right - left) * (m + 0.5)) / marbles + rng.range(-25, 25), y: RELEASE, vx: 0, vy: 0 },
  ]);
  const paths: Path[][] = arcs.map(([drop]) => [sample(drop, 0)]);

  const spaced = (x: number, y: number, radius: number) =>
    posts.every((row) => row.every((o) => Math.hypot(o.x - x, o.y - y) >= o.radius + radius + 10));
  /** No marble may have flown through this spot while the post was still there. */
  const untouched = (x: number, y: number, radius: number, until: number, own?: Path) =>
    paths.every((row) =>
      row.every((path) => {
        const reach = radius + size + (path === own ? -2 : 6);
        if (y + reach < path.top || y - reach > path.bottom) return true;
        return path.points.every((p) => p.t > until || Math.abs(p.y - y) >= reach || Math.hypot(p.x - x, p.y - y) >= reach);
      }),
    );
  const meetsAnother = (m: number, path: Sample[]) =>
    arcs.some((row, o) => {
      if (o === m) return false;
      const flights = paths[o].slice(-2);
      const recent = row.slice(-2);
      return path.some((p) => {
        const f = recent.findLastIndex((a) => a.t <= p.t);
        if (f < 0 || p.t > flights[f].points.at(-1)!.t) return false;
        const q = along(recent[f], p.t);
        return Math.hypot(p.x - q.x, p.y - q.y) < 2 * size + 6;
      });
    });

  const place = ({ m, k, t, pitch, lead }: (typeof events)[number]): boolean => {
    const arc = arcs[m][k];
    const p = along(arc, t);
    const inX = arc.vx;
    const inY = arc.vy + GRAVITY * (t - arc.t);
    const radius = radiusOf(pitch);
    const next = plan.hits[m][k + 1];
    const caught = !next && outAt[m] < Infinity;
    const won = !next && !caught;
    const until = next ? next.beat * BEAT : caught ? outAt[m] : t + 1;
    const flight = until - t;

    for (let tries = 0; tries < 60; tries++) {
      let outX: number;
      let outY: number;
      if (won) {
        outX = rng.range(-120, 120);
        outY = -750;
      } else {
        const onward = Math.sign(inX) || rng.sign();
        const x = p.x + (rng.next() < 0.7 ? onward : -onward) * rng.range(50, 70 + 260 * flight);
        const y = caught ? scrollAt(until) + TEETH + size * 0.5 : goalY(m, until) + rng.range(goalY(m, until) - scrollAt(until) < 620 ? -10 : -50, 50);
        if (x < left || x > right) continue;
        outX = (x - p.x) / flight;
        outY = (y - p.y) / flight - (GRAVITY * flight) / 2;
      }
      // The post pushes along the change in velocity, so that is where it must sit.
      const push = Math.hypot(outX - inX, outY - inY);
      const nx = (outX - inX) / push;
      const ny = (outY - inY) / push;
      const hit = -(inX * nx + inY * ny);
      const bounce = (outX * nx + outY * ny) / hit;
      if (hit < 60 || bounce < 0.2 || bounce > (caught ? 1.8 : 1.5)) continue;

      const x = p.x - nx * (radius + size);
      const y = p.y - ny * (radius + size);
      if (x < left - 30 || x > right + 30 || !spaced(x, y, radius)) continue;

      const out: Arc = { t, x: p.x, y: p.y, vx: outX, vy: outY };
      const flown = sample(out, until);
      const path = flown.points;
      if (!won) {
        // Close calls are welcome, but only the caught marble touches the teeth, and only at the end.
        const clear = TEETH + size + 8;
        if (path.some((q) => (!caught || q.t < until - 0.06) && q.y - scrollAt(q.t) < clear)) continue;
        if (path.some((q) => Math.hypot(q.x - x, q.y - y) < radius + size - 2)) continue;
        if (meetsAnother(m, path)) continue;
        // Posts hit a moment ago are still fading.
        if (posts.some((row) => row.slice(-1).some((o) => path.some((q) => q.t < o.hitAt + POST_GONE && Math.hypot(q.x - o.x, q.y - o.y) < o.radius + size)))) continue;
      }
      if (!untouched(x, y, radius, t + POST_GONE, paths[m][k])) continue;

      // Look ahead: the landing spot needs room for a post at some workable angle.
      if (next) {
        const end = path.at(-1)!;
        const r = radiusOf(next.pitch);
        const fits = (angle: number) => {
          const px = end.x + Math.sin(angle) * (r + size);
          const py = end.y + Math.cos(angle) * (r + size);
          return spaced(px, py, r) && Math.hypot(px - x, py - y) >= r + radius + 10 && untouched(px, py, r, until + POST_GONE, flown);
        };
        if (![0, 0.35, -0.35, 0.7, -0.7].some(fits)) continue;
      }

      posts[m].push({ marble: m, x, y, radius, pitch, lead, hitAt: t });
      arcs[m].push(out);
      paths[m].push(flown);
      return true;
    }
    return false;
  };

  let budget = 2500;
  const stuck = events.map(() => 0);
  for (let e = 0; e < events.length; e++) {
    if (budget-- <= 0) return null;
    if (place(events[e])) continue;
    // Stuck: this marble arrived badly, so go back to its previous bounce, undoing everything since.
    // Getting stuck here again and again means the trouble began earlier, so go back further.
    const { m } = events[e];
    let back = 1 + Math.floor(stuck[e]++ / 8);
    while (back > 0) {
      if (--e < 0) return null;
      posts[events[e].m].pop();
      arcs[events[e].m].pop();
      paths[events[e].m].pop();
      if (events[e].m === m) back--;
    }
    e--;
  }

  // Without posts ahead of it, a marble about to be caught would be easy to spot.
  const leftovers: Post[] = [];
  outAt.forEach((end, m) => {
    if (end === Infinity) return;
    let x = arcs[m].at(-1)!.x;
    const pitches = plan.hits[m].map((h) => h.pitch);
    for (let t = end; t < end + 8; t += BEAT * rng.pick([1, 1, 1.5])) {
      for (let tries = 0; tries < 30; tries++) {
        const pitch = rng.pick(pitches);
        const radius = radiusOf(pitch);
        const nextX = x + rng.sign() * rng.range(70, 260);
        const y = scrollAt(t) + rng.range(750, 1250);
        if (nextX < left || nextX > right || !spaced(nextX, y, radius)) continue;
        if (leftovers.some((o) => Math.hypot(o.x - nextX, o.y - y) < o.radius + radius + 10)) continue;
        if (!untouched(nextX, y, radius, end + POST_GONE)) continue;
        leftovers.push({ marble: m, x: nextX, y, radius, pitch, lead: false, hitAt: Infinity });
        x = nextX;
        break;
      }
    }
  });
  return { size, posts, arcs, leftovers };
}
