import { maths, type SimEvent } from "@reels/core";
import { clamp, drawCloud, drawSparks, drawTarget, easeOut, makeLights, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

/** Where the bomb lands. */
interface Plan extends Spot {
  /** Makes no two clouds and craters alike. */
  salt: number;
}

/** Radius of the crater, and how ragged its edge is. */
const CRATER = 0.46;
const RAGGED = 0.07;
/** Seconds the blast takes to the edge of the crater. */
const BLAST = 0.32;
/** How long the ground burns, in turns per tile: longest in the middle. */
const BURNS = [0.05, 0.17];
const WARNING = 1.7;
/** Seconds the bomb is seen falling. */
const FALL = 0.75;
/** Seconds until the last of the cloud is gone. */
const CLOUD = 3.5;

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

/** How far from the middle the crater ends in some direction. */
const rim = (angle: number, salt: number) => CRATER + RAGGED * (0.5 * maths.sin(3 * angle + salt) + 0.3 * maths.sin(7 * angle + 2 * salt) + 0.2 * maths.sin(13 * angle + 3 * salt));

export const nuke = defineWeapon<Plan>({
  name: "Nuke",
  picks: "anyone",
  seconds: 1.4,
  warning: WARNING,
  hot: true,
  alert: "Nuke incoming!",
  news: (target) => `${target} got nuked!`,
  hooks: ["Wait for the nuke", "Who survives the nuke?", "It was fair until the nuke"],
  aim: (sight, rng) => ({ ...placeIn(sight, CRATER, rng), salt: rng.range(0, 100) }),
  hits: (board, { x, y, salt }) =>
    collect(board, (spot, tile) => {
      const away = maths.hypot(spot.x - x, spot.y - y);
      const push = maths.atan2(spot.y - y, spot.x - x);
      const part = away / rim(push, salt);
      if (part > 1) return null;
      return { at: BLAST * part, push, burn: BURNS[0] + (BURNS[1] - BURNS[0]) * clamp(1 - part + 0.3 * (scatter(tile) - 0.5)) };
    }),
  moments: ({ x }) => [
    { at: -WARNING, sound: "siren", pan: 0 },
    { at: -FALL, sound: "bomb", pan: x * 0.5 },
    { at: 0, sound: "nuke", pan: x * 0.4, shake: 34 },
    { at: 0.35, shake: 14 },
  ],
  sounds: {
    siren: { preset: "siren", note: 64, seconds: 0.9, gain: 0.22, reverb: 0.2 },
    bomb: (ev) => ({ preset: "slide", note: 74, seconds: -FALL, gain: 0.26, pan: panOf(ev) }),
    nuke: (ev) => [
      { hush: 1.5 },
      { preset: "boom", note: 30, seconds: 2.4, gain: 0.42, pan: panOf(ev), reverb: 0.25 },
      { preset: "kick", gain: 0.3 },
      { preset: "crackle", seconds: 2.6, gain: 0.2, pan: panOf(ev), delay: 0.5 },
    ],
  },
  view,
});

function view({ pixi, ground, sky, radius: R, edge, dark }: Scene) {
  const { Graphics } = pixi;
  const target = new Graphics();
  ground.addChild(target);
  const glow = makeLights(pixi, sky, dark);
  const wave = new Graphics();
  const cloud = new Graphics();
  const bomb = drawBomb(new Graphics(), R * 0.13);
  sky.addChild(wave, cloud, bomb);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    for (const g of [target, wave, cloud]) g.clear();
    glow.clear();
    sparks.clear();
    bomb.visible = false;
    if (!plan || time < -WARNING || time > CLOUD) return;
    const [x, y] = [plan.x * R, plan.y * R];

    if (time < 0) {
      drawTarget(target, { x, y, r: CRATER * R * 0.8 }, 1 + time / WARNING, 0xff3b24);
      if (time < -FALL) return;
      // Ever faster, from above the screen.
      const down = (1 + time / FALL) ** 1.7;
      const from = edge.top - R * 0.4;
      bomb.visible = true;
      bomb.position.set(x, from + (y - from) * down);
      bomb.rotation = 0.07 * maths.sin(time * 22);
      for (let k = 0; k < 9; k++) {
        glow.add({ x: x + 8 * maths.sin(time * 40 + k), y: bomb.y - R * (0.17 + 0.05 * k), size: R * (0.2 - 0.016 * k), color: k < 3 ? 0xffc23d : 0xff5a24, alpha: 0.7 - 0.07 * k });
      }
      return;
    }

    // A warm glow over everything near, and a ring of light that runs across the whole circle.
    const fade = 1 - smooth(time / 1.6);
    glow.add({ x, y, size: R * (1.6 + 1.6 * easeOut(time / 0.3)), color: 0xff5a1f, alpha: 0.75 * fade });
    glow.add({ x, y, size: R * 1.3 * easeOut(time / 0.18), color: 0xffb648, alpha: 0.8 * (1 - ramp(time, 0.15, 0.9)) });
    const ring = R * (0.2 + 1.9 * easeOut(time / 1.3));
    const thin = 1 - ramp(time, 0.05, 1.05);
    if (thin > 0) {
      wave.circle(x, y, ring).stroke({ width: 70 * thin, color: 0xff7a2a, alpha: 0.22 * thin });
      wave.circle(x, y, ring).stroke({ width: 16 * thin, color: 0xffd27a, alpha: 0.85 * thin });
    }

    drawCloud(cloud, mushroom(time, x, y, R, plan.salt), smooth(ramp(time, 0.45, 2.3)));
    // The fire inside lights up the cap from below.
    glow.add({ x, y: y - R * 0.35 * easeOut(time / 1.3), size: R * 1.5, color: 0xff6a24, alpha: 0.45 * (1 - ramp(time, 1, 2.6)) });
    drawSparks(sparks, { x, y, r: R * 0.1 }, time, { count: 110, life: 1.5, speed: R * 5, colors: [0xffd45e, 0xff8a2b, 0xff5230], salt: plan.salt });
  };
}

/** The puffs of a mushroom cloud that stands at x, y. */
function mushroom(time: number, x: number, y: number, R: number, salt: number) {
  const rise = easeOut(time / 1.5);
  const grow = easeOut(time / 1.1);
  const puffs: { x: number; y: number; r: number }[] = [];
  /** Every puff goes at its own time, and drifts up as it does. */
  const add = (k: number, px: number, py: number, r: number, leaves: number) => {
    const gone = smooth(ramp(time, leaves + 0.7 * scatter(k, salt), leaves + 0.8 + 0.7 * scatter(k, salt)));
    puffs.push({ x: px, y: py - R * 0.1 * gone, r: r * (1 - gone) * (0.85 + 0.3 * scatter(k, salt + 5)) });
  };
  const top = y - R * (0.04 + 0.72 * rise);

  // First a ball of fire, which the cloud then grows out of.
  puffs.push({ x, y: y - R * 0.12 * rise, r: R * 0.36 * easeOut(time / 0.16) * (1 - smooth(ramp(time, 0.12, 0.6))) });
  // The skirt rolls out low over the ground, bigger towards the middle so that it has no hole.
  const skirt = R * (0.1 + 0.36 * easeOut(time / 0.7));
  for (let k = 0; k < 13; k++) {
    const side = (k - 6) / 6;
    add(k, x + skirt * side, y + R * 0.05 * (1 - Math.abs(side)) * (k % 2 ? 1 : -0.6), R * (0.15 - 0.05 * Math.abs(side)) * easeOut(time / 0.2), 0.7);
  }
  // The stem, narrow in the middle.
  for (let k = 0; k <= 9; k++) {
    const up = k / 9;
    const wobble = R * 0.018 * maths.sin(k * 2.1 + time * 5);
    add(20 + k, x + wobble, y + (top - y) * up, R * (0.085 + 0.07 * (2 * up - 1) ** 2) * easeOut(time / 0.3), 1.5);
  }
  // The cap: a dome, with a rim in front of it that keeps rolling over.
  const wide = R * (0.14 + 0.31 * grow);
  for (let k = 0; k < 7; k++) {
    const side = (k - 3) / 3;
    add(60 + k, x + wide * 0.72 * side, top - wide * (0.42 - 0.34 * side ** 2), wide * (0.5 - 0.1 * Math.abs(side)), 1.85);
  }
  for (let k = 0; k < 11; k++) {
    const side = (((k + time * 0.9) % 11) - 5) / 5.5;
    add(40 + k, x + wide * 1.05 * side, top + wide * 0.16 * (1 - side ** 2), wide * (0.33 - 0.1 * side ** 2), 1.75);
  }
  return puffs;
}

/** Falls nose first, with its nose at 0, 0. `size` is half its width. */
function drawBomb(g: InstanceType<Scene["pixi"]["Graphics"]>, size: number) {
  const ink = { width: 8, color: 0x2a1512, join: "round" as const };
  g.poly([-size * 0.95, -size * 3.7, -size * 0.35, -size * 2.5, size * 0.35, -size * 2.5, size * 0.95, -size * 3.7]).fill({ color: 0xc9382a }).stroke(ink);
  g.ellipse(0, -size * 1.5, size, size * 1.5).fill({ color: 0x5d6b4a }).stroke(ink);
  g.ellipse(-size * 0.38, -size * 1.7, size * 0.16, size * 0.75).fill({ color: 0x8c9c70 });
  // The sign for radiation.
  g.circle(0, -size * 1.4, size * 0.6).fill({ color: 0xffcf3d }).stroke({ ...ink, width: 5 });
  for (let k = 0; k < 3; k++) {
    const from = -Math.PI / 2 - 0.5 + (k * Math.PI * 2) / 3;
    g.moveTo(0, -size * 1.4).arc(0, -size * 1.4, size * 0.47, from, from + 1).closePath();
  }
  return g.fill({ color: 0x2a1512 });
}
