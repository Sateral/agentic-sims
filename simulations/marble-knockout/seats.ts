import { maths, type Rng } from "@reels/core";
import { RADIUS } from "./course";
import { bounce, type Body } from "./physics";

/** Half the width of a seat's opening. */
export const HALF = RADIUS + 16;
/** Thickness of the lid that closes over a taken seat. */
export const LID = 10;
/** From the top of the floor to the bottom of a seat. */
export const DEPTH = LID + 2 * RADIUS + 8;
/** Steepest the floor gets, in radians, and how long it takes to rock there and back, in seconds. */
const TILT = 0.15;
const PERIOD = 7.4;
/** How much of that time it spends leaning rather than turning. */
const FIRM = 2;
/** Share of its speed along the floor that a rolling marble loses per second, or it would skip over the seats. */
const DRAG = 0.3;

export interface Seat {
  /** Place along the floor, from its middle. */
  x: number;
  /** Index of the marble in it, or -1. */
  taken: number;
}

/** A rocking floor right across the course, with one seat too few. It turns around its middle. */
export interface Floor {
  x: number;
  y: number;
  seats: Seat[];
  angle: number;
  /** Change of `angle` per second. */
  turning: number;
  /** Where in its rocking it starts, so that floors differ. */
  phase: number;
  /** Time a marble first got here, or -1. */
  reachedAt: number;
  /** Time the seats let go, or -1. */
  openedAt: number;
}

export function makeFloor(y: number, count: number, width: number, rng: Rng): Floor {
  const share = width / count;
  const play = Math.min(150, share / 2 - 1.4 * HALF);
  return {
    x: width / 2,
    y,
    seats: Array.from({ length: count }, (_, i) => ({ x: share * (i + 0.5) - width / 2 + rng.range(-play, play), taken: -1 })),
    angle: 0,
    turning: 0,
    phase: rng.range(0, 2 * Math.PI),
    reachedAt: -1,
    openedAt: -1,
  };
}

/** Rocks the floor, so marbles keep rolling past every seat. */
export function rock(floor: Floor, time: number): void {
  const rate = (2 * Math.PI) / PERIOD;
  // It leans one way for a while before it tips over, long enough to roll from wall to wall.
  const lean = maths.tanh(FIRM * maths.sin(floor.phase + rate * time));
  floor.angle = (TILT * lean) / maths.tanh(FIRM);
  floor.turning = (TILT * (1 - lean * lean) * FIRM * maths.cos(floor.phase + rate * time) * rate) / maths.tanh(FIRM);
}

/** A marble's place as the floor sees it: along it from its middle, and down from its top. */
function onFloor(m: Body, { x, y, angle }: Floor): [along: number, down: number] {
  const [sin, cos] = [maths.sin(angle), maths.cos(angle)];
  return [(m.x - x) * cos + (m.y - y) * sin, (m.y - y) * cos - (m.x - x) * sin];
}

/** Bounces a marble off the floor. Returns the speed of the impact, 0 without one. */
export function land(m: Body, floor: Floor, dt: number): number {
  if (Math.abs(m.y - floor.y) > 400) return 0;
  const { seats, angle, turning } = floor;
  const [sin, cos] = [maths.sin(angle), maths.cos(angle)];
  const closed = floor.openedAt < 0;
  let hardest = 0;
  const hit = (left: number, right: number, top: number, bottom: number) => {
    const [along, down] = onFloor(m, floor);
    const dx = along - Math.max(left, Math.min(right, along));
    const dy = down - Math.max(top, Math.min(bottom, down));
    const distance = maths.hypot(dx, dy);
    if (distance >= RADIUS || distance === 0) return;
    const nx = (dx * cos - dy * sin) / distance;
    const ny = (dx * sin + dy * cos) / distance;
    m.x += nx * (RADIUS - distance);
    m.y += ny * (RADIUS - distance);
    const speed = bounce(m, nx, ny, -turning * (m.y - floor.y), turning * (m.x - floor.x));
    hardest = Math.max(hardest, speed);
    const rolling = (m.vx * -ny + m.vy * nx) * DRAG * dt;
    m.vx += rolling * ny;
    m.vy -= rolling * nx;
  };
  let left = -Infinity;
  for (const { x, taken } of seats) {
    hit(left, x - HALF, 0, DEPTH);
    left = x + HALF;
    if (closed) hit(x - HALF, x + HALF, DEPTH, DEPTH + LID);
    if (closed && taken >= 0) hit(x - HALF, x + HALF, 0, LID);
  }
  hit(left, Infinity, 0, DEPTH);
  return hardest;
}

/** Index of the seat that a marble rolling on top of the floor is over, or -1. */
export function seatUnder(m: Body, floor: Floor): number {
  const [along, down] = onFloor(m, floor);
  if (down < -RADIUS - 4 || down > 0) return -1;
  return floor.seats.findIndex((s) => Math.abs(s.x - along) < HALF);
}

/** The free seat this marble has just dropped into, if any. */
export function seatFor(m: Body, floor: Floor): Seat | undefined {
  const [along, down] = onFloor(m, floor);
  if (down < LID + RADIUS || down > DEPTH) return undefined;
  return floor.seats.find((s) => s.taken < 0 && Math.abs(s.x - along) < HALF);
}
