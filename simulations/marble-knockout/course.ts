import { maths, type Rng } from "@reels/core";

/** Marble radius. */
export const RADIUS = 34;
/** Screen height of the tips of the teeth. */
export const TEETH = 400;
/** Screen height the marbles are let go from. */
export const RELEASE = 480;

export interface Post {
  x: number;
  y: number;
  radius: number;
}

/** The least room between posts, and between a post and the wall, that a marble cannot get stuck in. */
const ROOM = 2 * RADIUS + 14;
/** Longest drop, in pixels, that a marble may find with no post in the way. */
const LONGEST_DROP = 600;

/** Average post diameter at size 1. */
const POST = 56;
/** Posts on screen, and the distance between their middles, of the usual field. */
const USUAL = { posts: 70, distance: ROOM + POST };
/** Smallest room between posts that still lets every marble through. */
const TIGHTEST = 2 * RADIUS + 8;

// How many posts chance fits on screen at a distance: part grows with the area, part with the walls. Measured.
const AREA = 0.468;
const WALLS = 1 - AREA;
const distanceFor = (posts: number) => {
  const n = posts / USUAL.posts;
  return (USUAL.distance * (WALLS + Math.sqrt(WALLS * WALLS + 4 * AREA * n))) / (2 * n);
};

/** Most posts of this size that leave room for the marbles. */
export function mostPosts(size: number): number {
  const r = (TIGHTEST + POST * size) / USUAL.distance;
  return Math.floor(USUAL.posts * (AREA / (r * r) + WALLS / r));
}

/** Biggest size at which this many posts leave room for the marbles. */
export const biggestSize = (posts: number) => (distanceFor(posts) - TIGHTEST) / POST;

/** Scatters about `count` posts per screen at random. Sorted from top to bottom. */
export function scatterPosts(width: number, from: number, to: number, count: number, size: number, rng: Rng): Post[] {
  const gap = distanceFor(count) - POST * size;
  const fits = (post: Post, near: Post[], room: number) => {
    const toWall = Math.min(post.x, width - post.x) - post.radius;
    // A post may stick out of the wall, but not stand just off it.
    if (toWall > -8 && toWall < room) return false;
    return near.every((o) => {
      const apart = o.radius + post.radius + room;
      // Most are far enough by height alone, which is much quicker to see.
      return Math.abs(o.y - post.y) >= apart || maths.hypot(o.x - post.x, o.y - post.y) >= apart;
    });
  };

  const posts: Post[] = [];
  const BAND = 60;
  for (let top = from; top < to; top += BAND) {
    for (let tries = 0; tries < 60; tries++) {
      const post = { x: rng.range(0, width), y: top + rng.range(0, BAND), radius: size * rng.range(20, 36) };
      if (fits(post, posts.slice(-40), gap)) posts.push(post);
    }
  }
  const byHeight = (a: Post, b: Post) => a.y - b.y;
  posts.sort(byHeight);

  if (gap < ROOM + 1) return posts;

  // With more room between posts, chance leaves straight lanes open. Move a post from a crowded spot into each.
  // Moving one can open another lane, so go over the course twice.
  const mover = rng.fork("lanes");
  const columns = Math.floor((width - 2 * RADIUS) / (RADIUS / 2));
  for (let i = 0; i < 2 * columns; i++) {
    const x = RADIUS + (i % columns) * (RADIUS / 2);
    const blocks = posts.filter((p) => Math.abs(p.x - x) < p.radius + RADIUS * 0.3);
    for (let b = 1; b < blocks.length; b++) {
      const [top, bottom] = [blocks[b - 1].y, blocks[b].y];
      const parts = Math.ceil((bottom - top) / LONGEST_DROP);
      for (let part = 1; part < parts; part++) {
        const middle = top + ((bottom - top) * part) / parts;
        const near = posts.filter((p) => Math.abs(p.y - middle) < 400);
        const moved = mostCrowded(near.filter((p) => !blocks.includes(p)));
        if (!moved) continue;
        const others = near.filter((p) => p !== moved);
        for (let tries = 0; tries < 80; tries++) {
          const post = { x: x + mover.range(-RADIUS, RADIUS), y: middle + mover.range(-200, 200), radius: moved.radius };
          if (post.x < 0 || post.x > width || !fits(post, others, ROOM)) continue;
          Object.assign(moved, post);
          break;
        }
      }
    }
    posts.sort(byHeight);
  }
  return posts;
}

/** The post with the closest neighbour. */
function mostCrowded(posts: Post[]): Post | undefined {
  let best: Post | undefined;
  let closest = Infinity;
  for (const p of posts) {
    for (const o of posts) {
      if (o === p || Math.abs(o.y - p.y) - o.radius - p.radius >= closest) continue;
      const distance = maths.hypot(o.x - p.x, o.y - p.y) - o.radius - p.radius;
      if (distance < closest) [best, closest] = [p, distance];
    }
  }
  return best;
}
