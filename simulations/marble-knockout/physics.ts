import { maths } from "@reels/core";
import { RADIUS, type Post } from "./course";

/** Pixels per second squared; the same for every marble, all the time. */
export const GRAVITY = 1300;
/** Share of its speed a marble keeps when it bounces off a post or wall. */
const BOUNCE = 0.72;
/** And off another marble. */
const CLACK = 0.9;

/** No post is close enough to touch from further away than this. */
const REACH = 100;

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Moves one marble by dt and bounces it off walls and posts. Calls `hit` with the post and the speed of the impact. */
export function move(m: Body, posts: Post[], width: number, dt: number, hit: (post: number, speed: number) => void): void {
  m.vy += GRAVITY * dt;
  m.x += m.vx * dt;
  m.y += m.vy * dt;

  if (m.x < RADIUS || m.x > width - RADIUS) {
    m.x = m.x < RADIUS ? RADIUS : width - RADIUS;
    m.vx = -Math.sign(m.vx) * Math.abs(m.vx) * BOUNCE;
  }
  for (let i = firstBelow(posts, m.y - REACH); i < posts.length && posts[i].y < m.y + REACH; i++) {
    const post = posts[i];
    const dx = m.x - post.x;
    const dy = m.y - post.y;
    const reach = post.radius + RADIUS;
    const distance = maths.hypot(dx, dy);
    if (distance >= reach) continue;
    const nx = dx / distance;
    const ny = dy / distance;
    m.x = post.x + nx * reach;
    m.y = post.y + ny * reach;
    const speed = bounce(m, nx, ny);
    if (speed > 0) hit(i, speed);
  }
}

/**
 * Bounces a marble off a surface facing (nx, ny), which may itself move at (sx, sy).
 * Returns the speed of the impact, 0 without one.
 */
export function bounce(m: Body, nx: number, ny: number, sx = 0, sy = 0): number {
  const speed = -((m.vx - sx) * nx + (m.vy - sy) * ny);
  if (speed <= 0) return 0;
  m.vx += (1 + BOUNCE) * speed * nx;
  m.vy += (1 + BOUNCE) * speed * ny;
  return speed;
}

/** Bounces two marbles of equal weight off each other. Returns the speed of the impact, 0 if they do not touch. */
export function collide(a: Body, b: Body): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = maths.hypot(dx, dy);
  if (distance >= 2 * RADIUS || distance === 0) return 0;
  const nx = dx / distance;
  const ny = dy / distance;
  const overlap = RADIUS - distance / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (speed <= 0) return 0;
  const push = ((1 + CLACK) / 2) * speed;
  a.vx -= push * nx;
  a.vy -= push * ny;
  b.vx += push * nx;
  b.vy += push * ny;
  return speed;
}

function firstBelow(posts: Post[], y: number): number {
  let low = 0;
  let high = posts.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (posts[mid].y < y) low = mid + 1;
    else high = mid;
  }
  return low;
}
