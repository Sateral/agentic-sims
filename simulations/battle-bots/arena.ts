import { maths } from "@reels/core";

/** The whole picture. What comes in from outside comes from beyond this. */
export const PICTURE = { left: 0, right: 1080, top: 0, bottom: 1920 };
/** The floor the bots fight on, in pixels of the video. */
export const ARENA = { left: 50, right: 1030, top: 420, bottom: 1540 };
/** Every bot is the same size; only their weapons differ. */
export const RADIUS = 80;

export interface Point {
  x: number;
  y: number;
}

export interface Body extends Point {
  vx: number;
  vy: number;
}

export const distance = (a: Point, b: Point) => maths.hypot(b.x - a.x, b.y - a.y);
export const angleTo = (from: Point, to: Point) => maths.atan2(to.y - from.y, to.x - from.x);
/** The point this far away in that direction. */
export const along = (from: Point, angle: number, far: number): Point => ({ x: from.x + maths.cos(angle) * far, y: from.y + maths.sin(angle) * far });

export function push(body: Body, angle: number, speed: number): void {
  body.vx += maths.cos(angle) * speed;
  body.vy += maths.sin(angle) * speed;
}

/** `angle` turned towards `goal` the short way round, by `most` at most. */
export function turnTo(angle: number, goal: number, most: number): number {
  const full = 2 * Math.PI;
  let left = (goal - angle) % full;
  if (left > Math.PI) left -= full;
  if (left < -Math.PI) left += full;
  return angle + Math.max(-most, Math.min(most, left));
}

/** The place on the line from a to b that is closest to p. */
export function closest(a: Point, b: Point, p: Point): Point {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** How far a line from `from` gets before it meets a wall. */
export function toWall(from: Point, angle: number): number {
  const [cx, cy] = [maths.cos(angle), maths.sin(angle)];
  const across = cx > 0 ? (ARENA.right - from.x) / cx : cx < 0 ? (ARENA.left - from.x) / cx : Infinity;
  const down = cy > 0 ? (ARENA.bottom - from.y) / cy : cy < 0 ? (ARENA.top - from.y) / cy : Infinity;
  return Math.max(0, Math.min(across, down));
}

export const inside = (p: Point) => p.x > ARENA.left && p.x < ARENA.right && p.y > ARENA.top && p.y < ARENA.bottom;

/** Puts a bot back that something shoved into a wall. */
export function keepIn(body: Point): void {
  body.x = Math.max(ARENA.left + RADIUS, Math.min(ARENA.right - RADIUS, body.x));
  body.y = Math.max(ARENA.top + RADIUS, Math.min(ARENA.bottom - RADIUS, body.y));
}

/** Moves a body, and says whether it bounced off a wall. */
export function move(body: Body, dt: number): boolean {
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  const [x, y] = [body.x, body.y];
  keepIn(body);
  if (body.x !== x) body.vx = Math.abs(body.vx) * (body.x > x ? 1 : -1);
  if (body.y !== y) body.vy = Math.abs(body.vy) * (body.y > y ? 1 : -1);
  return body.x !== x || body.y !== y;
}

/** Two bots bounce off each other. Returns how hard they met, 0 when they did not. */
export function bump(a: Body, b: Body): number {
  const apart = distance(a, b);
  if (apart >= 2 * RADIUS || apart === 0) return 0;
  const [nx, ny] = [(b.x - a.x) / apart, (b.y - a.y) / apart];
  const overlap = RADIUS - apart / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (speed <= 0) return 0;
  a.vx -= speed * nx;
  a.vy -= speed * ny;
  b.vx += speed * nx;
  b.vy += speed * ny;
  return speed;
}
