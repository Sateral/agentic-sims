import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";

export const params = z.object({
  rings: z.number().int().min(1).max(40).default(18),
  /** Gap size in degrees. */
  gapDeg: z.number().min(5).max(120).default(34),
  innerRadius: z.number().min(40).default(90),
  /** Radius of the outermost ring; rings are spread evenly between inner and outer. */
  outerRadius: z.number().min(60).default(500),
  ringWidth: z.number().min(1).default(5),
  ballRadius: z.number().min(2).default(7),
  balls: z.number().int().min(1).max(8).default(1),
  /** px/s^2 */
  gravity: z.number().default(1500),
  /** rad/s, base speed of ring rotation; each ring varies around it. */
  spin: z.number().default(1.1),
  /** Ball never leaves a bounce slower than this (px/s), keeps the action going. */
  minBounceSpeed: z.number().default(950),
  /** Speed cap (px/s) so the ball never tunnels through a ring. */
  maxSpeed: z.number().default(2600),
  /** 0..360, shifts the rainbow. */
  hue: z.number().default(200),
});
export type Params = z.infer<typeof params>;

export interface Ring {
  radius: number;
  angle: number;
  speed: number;
  gap: number;
  broken: boolean;
  brokenAt: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Index of the innermost unbroken ring this ball is inside. */
  layer: number;
}

export interface State {
  cx: number;
  cy: number;
  rings: Ring[];
  balls: Ball[];
  broken: number;
  bounces: number;
  time: number;
  p: Params;
}

export function vary(rng: Rng): Partial<Params> {
  return {
    rings: rng.int(14, 20),
    gapDeg: rng.range(30, 40),
    spin: rng.range(0.8, 1.4),
    hue: rng.range(0, 360),
    balls: rng.next() < 0.2 ? 2 : 1,
  };
}

export function init(p: Params, { rng, width, height }: InitContext): State {
  const cx = width / 2;
  const cy = height * 0.53;
  const spacing = p.rings > 1 ? (p.outerRadius - p.innerRadius) / (p.rings - 1) : 0;
  if (p.rings > 1 && spacing < 2 * p.ballRadius + p.ringWidth + 2) {
    throw new Error(`Rings are too close for the ball: spacing ${spacing.toFixed(1)} px, need ${2 * p.ballRadius + p.ringWidth + 2}`);
  }
  const rings: Ring[] = [];
  for (let i = 0; i < p.rings; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    rings.push({
      radius: p.innerRadius + i * spacing,
      angle: rng.range(0, Math.PI * 2),
      speed: dir * p.spin * rng.range(0.7, 1.3),
      gap: (p.gapDeg * Math.PI) / 180,
      broken: false,
      brokenAt: -1,
    });
  }
  const balls: Ball[] = [];
  for (let i = 0; i < p.balls; i++) {
    balls.push({
      x: cx + rng.range(-20, 20),
      y: cy - rng.range(0, 30),
      vx: rng.range(-260, 260),
      vy: rng.range(-200, 0),
      layer: 0,
    });
  }
  return { cx, cy, rings, balls, broken: 0, bounces: 0, time: 0, p };
}

const TAU = Math.PI * 2;

/** Angle difference wrapped to (-PI, PI]. */
function wrap(a: number): number {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export function step(s: State, { dt, time, emit }: StepContext): void {
  const p = s.p;
  s.time = time + dt;
  for (const ring of s.rings) if (!ring.broken) ring.angle += ring.speed * dt;

  for (const b of s.balls) {
    b.vy += p.gravity * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > p.maxSpeed) {
      b.vx *= p.maxSpeed / sp;
      b.vy *= p.maxSpeed / sp;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Skip rings that another ball already broke.
    while (b.layer < s.rings.length && s.rings[b.layer].broken) b.layer++;
    if (b.layer >= s.rings.length) continue;

    const ring = s.rings[b.layer];
    const dx = b.x - s.cx;
    const dy = b.y - s.cy;
    const d = Math.hypot(dx, dy);
    const inner = ring.radius - p.ringWidth / 2;

    if (d - p.ballRadius > ring.radius + p.ringWidth / 2) {
      // Fully outside: the ball escaped through the gap.
      ring.broken = true;
      ring.brokenAt = s.time;
      s.broken++;
      emit("escape", { ring: b.layer, left: s.rings.length - s.broken });
      b.layer++;
      continue;
    }

    if (d + p.ballRadius <= inner) continue;

    // Touching the ring: pass if the ball fits inside the gap, otherwise bounce.
    const rel = wrap(Math.atan2(dy, dx) - ring.angle);
    const ballHalfAngle = Math.asin(Math.min(1, p.ballRadius / Math.max(d, p.ballRadius)));
    if (Math.abs(rel) < ring.gap / 2 - ballHalfAngle) continue;
    if (d > ring.radius) continue; // already partly through the gap; let it finish

    const nx = dx / d;
    const ny = dy / d;
    const vn = b.vx * nx + b.vy * ny;
    if (vn > 0) {
      b.vx -= 2 * vn * nx;
      b.vy -= 2 * vn * ny;
      // Carry a little of the ring's spin, like friction on a moving wall.
      const tx = -ny;
      const ty = nx;
      const wall = ring.speed * ring.radius * 0.15;
      b.vx += tx * wall;
      b.vy += ty * wall;
      const out = Math.hypot(b.vx, b.vy);
      if (out < p.minBounceSpeed) {
        b.vx *= p.minBounceSpeed / out;
        b.vy *= p.minBounceSpeed / out;
      }
      s.bounces++;
      emit("bounce", { ring: b.layer, speed: Math.round(Math.abs(vn)) });
    }
    const target = inner - p.ballRadius;
    b.x = s.cx + nx * target;
    b.y = s.cy + ny * target;
  }
}

export function isFinished(s: State): boolean {
  return s.broken >= s.rings.length;
}
