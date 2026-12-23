import type { Rng } from "@reels/core";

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

/** Room between posts, and between a post and the wall, so that no marble can get stuck. */
const GAP = 2 * RADIUS + 14;

/** Scatters posts at random, as tightly as the gap allows. Sorted from top to bottom. */
export function scatterPosts(width: number, from: number, to: number, rng: Rng): Post[] {
  const posts: Post[] = [];
  const BAND = 60;
  for (let top = from; top < to; top += BAND) {
    for (let tries = 0; tries < 60; tries++) {
      const post = { x: rng.range(0, width), y: top + rng.range(0, BAND), radius: rng.range(20, 36) };
      const toWall = Math.min(post.x, width - post.x) - post.radius;
      // A post may stick out of the wall, but not stand just off it.
      if (toWall > -8 && toWall < GAP) continue;
      const near = posts.slice(-24);
      if (near.every((o) => Math.hypot(o.x - post.x, o.y - post.y) >= o.radius + post.radius + GAP)) posts.push(post);
    }
  }
  return posts.sort((a, b) => a.y - b.y);
}
