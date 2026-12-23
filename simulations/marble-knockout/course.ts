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

/** The least room between posts, and between a post and the wall, that a marble cannot get stuck in. */
const ROOM = 2 * RADIUS + 14;
/** Longest drop, in pixels, that a marble may find with no post in the way. */
const LONGEST_DROP = 600;

/** Room between posts, and how big they are, for a density in percent. Past 100, posts shrink to fit more in. */
function spacing(density: number): { gap: number; size: number } {
  const d = density / 100;
  if (d > 1) return { gap: ROOM - 8 * (d - 1), size: 1 - 0.8 * (d - 1) };
  const post = 56; // average diameter
  return { gap: (ROOM + post) / Math.sqrt(d) - post, size: 1 };
}

/** Scatters posts at random, as tightly as the density allows. Sorted from top to bottom. */
export function scatterPosts(width: number, from: number, to: number, density: number, rng: Rng): Post[] {
  const { gap, size } = spacing(density);
  const fits = (post: Post, near: Post[], room: number) => {
    const toWall = Math.min(post.x, width - post.x) - post.radius;
    // A post may stick out of the wall, but not stand just off it.
    if (toWall > -8 && toWall < room) return false;
    return near.every((o) => Math.hypot(o.x - post.x, o.y - post.y) >= o.radius + post.radius + room);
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

  if (density >= 100) return posts;

  // With fewer posts, chance leaves straight lanes open. Put a post in each.
  const fill = rng.fork("lanes");
  for (let x = RADIUS; x <= width - RADIUS; x += RADIUS / 2) {
    const blocks = posts.filter((p) => Math.abs(p.x - x) < p.radius + RADIUS * 0.3);
    for (let i = 1; i < blocks.length; i++) {
      const [top, bottom] = [blocks[i - 1].y, blocks[i].y];
      const parts = Math.ceil((bottom - top) / LONGEST_DROP);
      for (let part = 1; part < parts; part++) {
        const middle = top + ((bottom - top) * part) / parts;
        const near = posts.filter((p) => Math.abs(p.y - middle) < 400);
        for (let tries = 0; tries < 80; tries++) {
          const post = { x: x + fill.range(-RADIUS, RADIUS), y: middle + fill.range(-200, 200), radius: size * fill.range(20, 36) };
          if (post.x < 0 || post.x > width || !fits(post, near, ROOM)) continue;
          posts.push(post);
          break;
        }
      }
    }
    posts.sort(byHeight);
  }
  return posts;
}
