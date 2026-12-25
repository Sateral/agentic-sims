import { maths, type Rng } from "@reels/core";
import { BEAT, type Tune } from "@reels/tunes";

export const GRAVITY = 1100;
/** Seconds of free fall before the first note. */
export const DROP = 0.6;

export interface Post {
  x: number;
  y: number;
  radius: number;
  pitch: number;
}

/** Free flight from `t` (seconds after the first note) until the next arc begins. */
export interface Arc {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Layout {
  /** Marble radius. */
  marble: number;
  posts: Post[];
  /** arcs[0] is the opening drop; arcs[k + 1] leaves post k. */
  arcs: Arc[];
}

interface Bounds {
  left: number;
  right: number;
  /** Where marbles are released, and the heights of the first and last bounce. */
  release: number;
  top: number;
  bottom: number;
  floor: number;
}

export function along(arc: Arc, t: number): { x: number; y: number } {
  const dt = t - arc.t;
  return { x: arc.x + arc.vx * dt, y: arc.y + arc.vy * dt + (GRAVITY * dt * dt) / 2 };
}

const SAMPLE = 1 / 90;

/**
 * Places one post per note so that a marble obeying gravity reaches post k
 * exactly when note k sounds. It works forwards: pick where the next bounce
 * should happen, which fixes the speed needed to get there in time, which fixes
 * the angle the current post must have. Anything that would need an impossible
 * bounce or touch another post is thrown away, backing up when stuck.
 */
export function buildLayout(tune: Tune, marbles: number, bounds: Bounds, rng: Rng): Layout {
  for (let attempt = 0; attempt < 80; attempt++) {
    // As big as fits: tunes with many notes, or an awkward one, get smaller marbles and posts.
    const marble = tune.notes.length > 38 || attempt >= 30 ? 17 : 20;
    const layout = tryLayout(tune, marbles, marble, bounds, rng);
    if (layout) return layout;
  }
  throw new Error("Could not fit this tune on screen; try another seed or fewer marbles");
}

function tryLayout(tune: Tune, marbles: number, marble: number, bounds: Bounds, rng: Rng): Layout | null {
  const times: number[] = [];
  let end = 0;
  for (const n of tune.notes) {
    times.push(end);
    end += n.beats * BEAT;
  }
  const lastHit = times[times.length - 1];
  const delay = tune.delay * BEAT;
  const pitches = tune.notes.map((n) => n.pitch);
  const [low, high] = [Math.min(...pitches), Math.max(...pitches)];
  // Lower notes get bigger posts, like the bars of a marimba.
  const radiusOf = (pitch: number) => 2.1 * marble + 1 - (0.75 * marble * (pitch - low)) / Math.max(1, high - low);

  const posts: Post[] = [];
  const arcs: Arc[] = [{ t: -DROP, x: rng.range(bounds.left + 260, bounds.right - 260), y: bounds.release, vx: 0, vy: 0 }];
  /** Sampled flight of each arc, for the distance checks. */
  const paths: { x: number; y: number }[][] = [];
  const sample = (arc: Arc, until: number) => {
    const out: { x: number; y: number }[] = [];
    for (let t = arc.t; t < until; t += SAMPLE) out.push(along(arc, t));
    out.push(along(arc, until));
    return out;
  };
  paths.push(sample(arcs[0], 0));

  /** Marbles follow each other at a fixed delay; none may touch another. */
  const meetsAnotherMarble = (path: { x: number; y: number }[], from: number) =>
    path.some((p, i) => {
      const t = from + i * SAMPLE;
      for (let m = 1; m < marbles; m++) {
        const then = t - m * delay;
        if (then < -DROP) return false;
        let k = arcs.length - 1;
        while (k > 0 && arcs[k].t > then) k--;
        const q = along(arcs[k], then);
        if (maths.hypot(p.x - q.x, p.y - q.y) < 2 * marble + 4) return true;
      }
      return false;
    });

  const budget = { left: 9000 };
  const place = (k: number): boolean => {
    if (k === times.length) return true;
    const arc = arcs[k];
    const t = times[k];
    const p = along(arc, t);
    const inX = arc.vx;
    const inY = arc.vy + GRAVITY * (t - arc.t);
    const radius = radiusOf(pitches[k]);
    const reach = radius + marble;
    const last = k === times.length - 1;
    const flight = last ? 1.6 : times[k + 1] - t;

    for (let tries = 0; tries < 48; tries++) {
      if (budget.left-- <= 0) return false;
      let outX: number;
      let outY: number;
      if (last) {
        outX = rng.range(-160, 160);
        outY = rng.range(-420, -200);
      } else {
        const goalY = bounds.top + ((bounds.bottom - bounds.top) * times[k + 1]) / lastHit + rng.range(-80, 80);
        // Mostly keep sweeping the same way, which leaves the field tidier than darting about.
        const onward = Math.sign(inX) || rng.sign();
        const goalX = p.x + (rng.next() < 0.7 ? onward : -onward) * rng.range(70, 170 + 170 * flight);
        if (goalX < bounds.left || goalX > bounds.right) continue;
        outX = (goalX - p.x) / flight;
        outY = (goalY - p.y) / flight - (GRAVITY * flight) / 2;
      }
      // The post pushes along the change in velocity, so that is where it must sit.
      const push = maths.hypot(outX - inX, outY - inY);
      const nx = (outX - inX) / push;
      const ny = (outY - inY) / push;
      const hit = -(inX * nx + inY * ny);
      const bounce = (outX * nx + outY * ny) / hit;
      if (hit < 40 || bounce < 0.3 || bounce > 1.35) continue;

      const post: Post = { x: p.x - nx * reach, y: p.y - ny * reach, radius, pitch: pitches[k] };
      if (post.x < bounds.left - 20 || post.x > bounds.right + 20) continue;
      if (posts.some((o) => maths.hypot(o.x - post.x, o.y - post.y) < o.radius + radius + 8)) continue;
      const touches = (o: Post, q: { x: number; y: number }, gap: number) =>
        maths.hypot(o.x - q.x, o.y - q.y) < o.radius + marble + gap;
      // The two arcs that belong to this post may touch it; all others keep clear.
      if (paths.some((path, i) => path.some((q) => touches(post, q, i === k ? -1.5 : 5)))) continue;

      const next: Arc = { t, x: p.x, y: p.y, vx: outX, vy: outY };
      const path = sample(next, t + flight);
      if (path.some((q) => q.y < bounds.release + 70 || q.x < bounds.left - 10 || q.x > bounds.right + 10)) continue;
      if (path.some((q) => touches(post, q, -1.5) || posts.some((o) => touches(o, q, 5)))) continue;
      if (last && path[path.length - 1].y < bounds.floor) continue;
      if (meetsAnotherMarble(path, t)) continue;

      posts.push(post);
      arcs.push(next);
      paths.push(path);
      if (place(k + 1)) return true;
      posts.pop();
      arcs.pop();
      paths.pop();
    }
    return false;
  };
  return place(0) ? { marble, posts, arcs } : null;
}
