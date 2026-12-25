import { z } from "zod";
import { music, pickBand } from "@reels/tunes";
import { maths, PHYSICS_HZ, type InitContext, type Rng, type StepContext } from "@reels/core";

export const params = z.object({
  balls: z.number().int().min(1).max(8).default(1).meta({ title: "Balls" }),
  rings: z.number().int().min(1).max(40).default(18).meta({ title: "Rings" }),
  gapDeg: z.number().min(14).max(120).default(34).meta({ title: "Gap size", unit: "°", description: "A bigger gap is easier to escape through." }),
  ballRadius: z.number().min(3).max(20).default(7).meta({ title: "Ball size", unit: "px", step: 0.5 }),
  ringWidth: z.number().min(2).max(12).default(5).meta({ title: "Ring thickness", unit: "px", step: 0.5 }),
  innerRadius: z.number().min(60).max(200).default(90).meta({ title: "Smallest ring", unit: "px", description: "Radius of the innermost ring." }),
  outerRadius: z.number().min(300).max(520).default(500).meta({ title: "Largest ring", unit: "px", description: "Radius of the outermost ring. The others are spread evenly between." }),
  gravity: z.number().min(0).max(4000).default(1500).meta({ title: "Gravity", step: 50 }),
  spin: z.number().min(0).max(4).default(1.1).meta({ title: "Ring spin", step: 0.1, description: "How fast rings turn. Each ring varies around it." }),
  minBounceSpeed: z.number().min(200).max(2000).default(950).meta({ title: "Slowest bounce", step: 50, description: "The ball never leaves a bounce slower than this, which keeps the action going." }),
  maxSpeed: z.number().min(600).max(4000).default(2600).meta({ title: "Top speed", step: 50 }),
  music,
  song: z.number().int().min(0).max(999).default(0).meta({ title: "Song number", description: "Picks the tune, except in calm music." }),
  hue: z.number().min(0).max(360).default(200).meta({ title: "Colour", unit: "°", description: "Shifts the rainbow." }),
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
  /** In the gap of that ring. Only then may it cross the ring's line. */
  passing: boolean;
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
    music: pickBand(rng),
    song: rng.int(0, 999),
  };
}

/** Distance between rings, and the least that lets the ball pass between them. */
const room = (p: Params) => (p.rings > 1 ? (p.outerRadius - p.innerRadius) / (p.rings - 1) : Infinity);
const needed = (p: Params) => 2 * p.ballRadius + p.ringWidth + 2;
/** Balls start up to 36 px from the centre and must be inside the first ring. */
const smallestInner = (p: Params) => 38 + p.ballRadius + p.ringWidth / 2;
/** The ball as seen from the centre at the first ring, plus some slack. */
const smallestGap = (p: Params) => (2 * maths.asin(p.ballRadius / p.innerRadius) * 180) / Math.PI + 8;
/** Any faster and a ball could jump over a ring within one physics step. */
const fastest = (p: Params) => PHYSICS_HZ * (2 * p.ballRadius + p.ringWidth);

/** Why these parameters cannot work together, or null when they can. */
function conflict(p: Params): string | null {
  if (room(p) < needed(p)) return `${p.rings} rings leave no room between them for this ball`;
  if (p.innerRadius < smallestInner(p)) return "The ball does not fit inside the smallest ring";
  if (p.gapDeg < smallestGap(p)) return "The ball does not fit through the gap";
  if (p.maxSpeed > fastest(p)) return "The ball is fast enough to jump over a ring";
  if (p.minBounceSpeed > p.maxSpeed) return "The slowest bounce is above the top speed";
  return null;
}

export function fit(params: Params, keep: ReadonlySet<string>): Params {
  const p = { ...params };
  const free = (key: keyof Params) => !keep.has(key);
  const half = (n: number) => Math.floor(n * 2) / 2;

  if (p.innerRadius < smallestInner(p) && free("innerRadius")) p.innerRadius = Math.ceil(smallestInner(p));
  if (p.innerRadius < smallestInner(p) && free("ballRadius")) p.ballRadius = half(p.innerRadius - 38 - p.ringWidth / 2);
  if (p.gapDeg < smallestGap(p) && !free("gapDeg") && free("ballRadius")) {
    p.ballRadius = Math.max(3, half(p.innerRadius * maths.sin(((p.gapDeg - 8) * Math.PI) / 360)));
  }

  // Too tight: a smaller ball first, then fewer rings, thinner ones, and a wider spread.
  if (room(p) < needed(p) && free("ballRadius")) {
    const smallest = Math.min(p.ballRadius, free("rings") ? 5 : 3);
    p.ballRadius = Math.max(smallest, half((room(p) - 2 - p.ringWidth) / 2));
  }
  if (room(p) < needed(p) && free("rings")) p.rings = Math.floor((p.outerRadius - p.innerRadius) / needed(p)) + 1;
  if (room(p) < needed(p) && free("ringWidth")) p.ringWidth = Math.max(2, half(room(p) - 2 - 2 * p.ballRadius));
  if (room(p) < needed(p) && free("innerRadius")) {
    p.innerRadius = Math.max(60, Math.ceil(smallestInner(p)), Math.floor(p.outerRadius - needed(p) * (p.rings - 1)));
  }
  if (room(p) < needed(p) && free("outerRadius")) p.outerRadius = Math.min(520, Math.ceil(p.innerRadius + needed(p) * (p.rings - 1)));

  if (p.gapDeg < smallestGap(p) && free("gapDeg")) p.gapDeg = Math.ceil(smallestGap(p));
  if (p.maxSpeed > fastest(p) && free("maxSpeed")) p.maxSpeed = fastest(p);
  if (p.minBounceSpeed > p.maxSpeed) {
    if (free("minBounceSpeed")) p.minBounceSpeed = p.maxSpeed;
    else if (free("maxSpeed")) p.maxSpeed = Math.min(fastest(p), p.minBounceSpeed);
  }

  const problem = conflict(p);
  if (problem) throw new Error(problem);
  return p;
}

export function init(p: Params, { rng, width, height }: InitContext): State {
  const cx = width / 2;
  const cy = height * 0.53;
  const spacing = p.rings > 1 ? room(p) : 0;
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
      passing: false,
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
    const sp = maths.hypot(b.vx, b.vy);
    if (sp > p.maxSpeed) {
      b.vx *= p.maxSpeed / sp;
      b.vy *= p.maxSpeed / sp;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Skip rings that another ball already broke.
    while (b.layer < s.rings.length && s.rings[b.layer].broken) {
      b.layer++;
      b.passing = false;
    }
    if (b.layer >= s.rings.length) continue;

    const ring = s.rings[b.layer];
    const dx = b.x - s.cx;
    const dy = b.y - s.cy;
    const d = maths.hypot(dx, dy);
    const inner = ring.radius - p.ringWidth / 2;

    if (d - p.ballRadius > ring.radius + p.ringWidth / 2) {
      // Fully outside: the ball escaped through the gap.
      ring.broken = true;
      ring.brokenAt = s.time;
      s.broken++;
      emit("escape", { ring: b.layer, left: s.rings.length - s.broken });
      b.layer++;
      b.passing = false;
      continue;
    }

    if (d + p.ballRadius <= inner) {
      b.passing = false;
      continue;
    }

    // Touching the ring: pass if the ball fits inside the gap, otherwise bounce.
    const rel = wrap(maths.atan2(dy, dx) - ring.angle);
    const ballHalfAngle = maths.asin(Math.min(1, p.ballRadius / Math.max(d, p.ballRadius)));
    if (Math.abs(rel) < ring.gap / 2 - ballHalfAngle) {
      b.passing = true;
      continue;
    }
    if (b.passing && d > ring.radius) continue; // already partly through the gap; let it finish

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
      const out = maths.hypot(b.vx, b.vy);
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
