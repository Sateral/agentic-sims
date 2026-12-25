import { maths, type SimEvent } from "@reels/core";
import { clamp, drawSparks, drawTarget, easeOut, makeLights, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

/** The beam comes down at one place and is dragged along a curve. */
interface Plan {
  path: Spot[];
}

/** Half the width of the trench it cuts, and how long that is. */
const HALF = 0.13;
const LENGTH = 1.35;
/** It never leaves this part of the circle. */
const INSIDE = 0.9;
/** Points on the curve. */
const STEPS = 60;
/** Seconds the beam moves for, how long before that it stands still, and how long it takes to go out. */
const DRAG = 1.2;
const SETTLE = 0.12;
const OUT = 0.25;
const WARNING = 1.6;
/** How long the trench burns, in turns per tile. */
const BURN = 0.075;
/** Width of the beam at the top of the screen, next to where it hits. It comes from far away, and must not hide the text. */
const FAR = 0.22;
const COLORS = { heart: 0xf2fdff, beam: 0x5fe3ff, glow: 0x2b8dff, rim: 0x8a5bff };

/** How far along the curve (0 to 1) the beam is. */
const progress = (time: number) => smooth((time - SETTLE) / DRAG);
/** When it is that far. */
const TIMES = Array.from({ length: 200 }, (_, k) => progress(SETTLE + (k / 199) * DRAG));
const timeAt = (part: number) => SETTLE + (TIMES.findIndex((p) => p >= part - 1e-9) / 199) * DRAG;

const at = (path: Spot[], part: number): Spot => {
  const k = clamp(part) * (path.length - 1);
  const [a, b] = [path[Math.floor(k)], path[Math.ceil(k)]];
  const t = k % 1;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
};

export const orbital = defineWeapon<Plan>({
  name: "Orbital cannon",
  picks: "anyone",
  seconds: SETTLE + DRAG + 0.15,
  warning: WARNING,
  hot: true,
  alert: "Orbital cannon locked on!",
  news: (target) => `Orbital strike on ${target}!`,
  hooks: ["Wait for the orbital cannon", "Something is aiming from space", "Who survives the laser?"],
  aim(sight, rng) {
    const middle = placeIn(sight, LENGTH / 3, rng);
    // Across the middle of the circle rather than out of it.
    const inward = maths.hypot(middle.x, middle.y) < 0.15 ? rng.range(0, Math.PI * 2) : maths.atan2(-middle.y, -middle.x);
    const angle = inward + rng.range(-0.9, 0.9);
    const bend = rng.sign() * rng.range(0.6, 1.5);
    const path = Array.from({ length: STEPS + 1 }, (_, k) => {
      const along = (k / STEPS - 0.35) * LENGTH;
      const aside = 0.16 * maths.sin((k / STEPS) * Math.PI * 2) * bend;
      const [x, y] = [middle.x + along * maths.cos(angle) - aside * maths.sin(angle), middle.y + along * maths.sin(angle) + aside * maths.cos(angle)];
      const shrink = Math.min(1, INSIDE / maths.hypot(x, y));
      return { x: x * shrink, y: y * shrink };
    });
    return { path };
  },
  hits: (board, { path }) =>
    collect(board, (spot, tile) => {
      const first = path.findIndex((p) => maths.hypot(p.x - spot.x, p.y - spot.y) < HALF * (0.93 + 0.14 * scatter(tile)));
      if (first < 0) return null;
      return { at: timeAt(first / STEPS), push: maths.atan2(spot.y - path[first].y, spot.x - path[first].x), burn: BURN * (0.7 + 0.6 * scatter(tile, 1)) };
    }),
  moments: ({ path }) => [
    { at: -WARNING, sound: "charge", pan: path[0].x * 0.5 },
    { at: 0, sound: "beam", pan: path[0].x * 0.5, shake: 20 },
    ...[0.35, 0.7, 1.05].map((time) => ({ at: time, shake: 7 })),
  ],
  sounds: {
    charge: (ev) => ({ preset: "charge", note: 50, seconds: WARNING, gain: 0.24, pan: panOf(ev) }),
    beam: (ev) => [
      { hush: SETTLE + DRAG + 0.1 },
      { preset: "laser", note: 45, seconds: SETTLE + DRAG, gain: 0.38, pan: panOf(ev), reverb: 0.2 },
      { preset: "boom", note: 36, seconds: 0.9, gain: 0.32, pan: panOf(ev) },
      { preset: "crackle", seconds: 1.4, gain: 0.18, pan: panOf(ev), delay: 1 },
    ],
  },
  view,
});

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

function view({ pixi, ground, sky, radius: R, edge, dark }: Scene) {
  const { Graphics } = pixi;
  const target = new Graphics();
  ground.addChild(target);
  const glow = makeLights(pixi, sky, dark);
  const beam = new Graphics();
  sky.addChild(beam);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    target.clear();
    beam.clear();
    glow.clear();
    sparks.clear();
    const end = SETTLE + DRAG;
    if (!plan || time < -WARNING || time > end + 1) return;
    const spot = at(plan.path, progress(time));
    const [x, y] = [spot.x * R, spot.y * R];
    const top = edge.top - 40;

    if (time < 0) {
      const closing = 1 + time / WARNING;
      drawTarget(target, { x, y, r: R * 0.2 }, closing, COLORS.beam);
      // A thin line finds the place first, then light gathers along it.
      const line = ramp(closing, 0.1, 0.3);
      beam.moveTo(x, top).lineTo(x, top + (y - top) * line).stroke({ width: 3 + 5 * closing ** 3, color: COLORS.beam, alpha: 0.35 + 0.4 * closing });
      glow.add({ x, y, size: R * (0.15 + 0.35 * closing ** 2), color: COLORS.glow, alpha: line });
      for (let k = 0; k < 26; k++) {
        const t = (closing * 2.4 + scatter(k, 1)) % 1;
        const angle = scatter(k, 2) * Math.PI * 2 + t;
        const away = R * 0.5 * (1 - t) ** 1.5;
        glow.add({ x: x + away * maths.cos(angle), y: y + away * maths.sin(angle), size: 26 * closing * (0.4 + t), color: k % 3 ? COLORS.beam : COLORS.rim, alpha: closing * t, stretch: 2.4, angle });
      }
      return;
    }

    const open = easeOut(time / 0.09) * (1 - smooth((time - end) / OUT));
    if (open > 0) {
      // It hums: the width trembles a little, the brightness does not.
      const half = R * HALF * open * (1 + 0.05 * maths.sin(time * 70));
      const column = (width: number, color: number, alpha: number) =>
        beam.poly([x - width * FAR, top, x + width * FAR, top, x + width, y, x - width, y]).fill({ color, alpha });
      for (const [size, color, alpha] of [[6, COLORS.rim, 0.3], [3.6, COLORS.glow, 0.5]]) {
        glow.add({ x, y: (top + y) / 2, size: half * size, stretch: ((y - top) * 1.5) / (half * size), angle: Math.PI / 2, color, alpha: alpha * open });
      }
      column(half * 1.15, COLORS.glow, 0.55);
      column(half * 0.8, COLORS.beam, 0.95);
      column(half * 0.42, COLORS.heart, 1);
      beam.ellipse(x, y, half * 1.5, half * 0.95).fill({ color: COLORS.beam, alpha: 0.9 });
      beam.ellipse(x, y, half * 0.95, half * 0.55).fill({ color: COLORS.heart });
      // Rings of light run down it.
      for (let k = 0; k < 4; k++) {
        const down = (time * 2.6 + k / 4) % 1;
        beam.ellipse(x, top + (y - top) * down, half * 1.7 * (FAR + (1 - FAR) * down), half * 0.35 * (FAR + (1 - FAR) * down)).stroke({ width: 7, color: COLORS.beam, alpha: 0.8 * open });
      }
      sparks.add({ x, y, size: R * 0.95 * open, color: COLORS.glow, alpha: 0.7 });
      sparks.add({ x, y, size: R * 0.5 * open, color: COLORS.beam, alpha: 0.7 });
    }
    // Sparks keep coming from wherever the beam was.
    const EVERY = 0.05;
    for (let born = 0; born < end; born += EVERY) {
      const age = time - born;
      if (age < 0 || age > 0.8) continue;
      const source = at(plan.path, progress(born));
      drawSparks(sparks, { x: source.x * R, y: source.y * R, r: 10 }, age, {
        count: 7, life: 0.75, speed: R * 4, colors: [0xa9f3ff, 0xffd45e, 0xff8a2b], angle: -Math.PI / 2, spread: 2.2, salt: born * 100, fall: 1500,
      });
    }
  };
}
