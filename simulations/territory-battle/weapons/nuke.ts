import { maths, type SimEvent } from "@reels/core";
import { clamp, drawCloud, drawDusk, drawSparks, drawTarget, easeOut, makeLights, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

/** Where the missile lands. */
interface Plan extends Spot {
  /** On which side of the circle it stands before it takes off: -1 is left, 1 is right. */
  side: number;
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
/** When the missile rises into the picture, has stopped, fires up its engine and takes off. All before it lands. */
const WARNING = 2.9;
const PARKED = -2.3;
const IGNITES = -2.1;
const LAUNCH = -1.05;
/** Where its nose is until then, outside the circle, and the highest point it aims for on its way. */
const STAND = { x: 0.7, y: 0.87 };
const APEX = -2.5;
/** Length of the missile. */
const LONG = 0.78;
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
  aim: (sight, rng) => ({ ...placeIn(sight, CRATER, rng), salt: rng.range(0, 100), side: rng.sign() }),
  hits: (board, { x, y, salt }) =>
    collect(board, (spot, tile) => {
      const away = maths.hypot(spot.x - x, spot.y - y);
      const push = maths.atan2(spot.y - y, spot.x - x);
      const part = away / rim(push, salt);
      if (part > 1) return null;
      return { at: BLAST * part, push, burn: BURNS[0] + (BURNS[1] - BURNS[0]) * clamp(1 - part + 0.3 * (scatter(tile) - 0.5)) };
    }),
  moments: ({ x, side }) => [
    { at: -WARNING, sound: "siren", pan: 0 },
    { at: PARKED, shake: 6 },
    { at: IGNITES, sound: "ignite", pan: side * 0.5 },
    ...[0.3, 0.55, 0.8].map((later, k) => ({ at: IGNITES + later, shake: 3 + 2 * k })),
    { at: LAUNCH, sound: "launch", pan: side * 0.4, shake: 16 },
    { at: 0, sound: "nuke", pan: x * 0.4, shake: 42 },
    { at: 0.35, shake: 16 },
  ],
  sounds: {
    siren: { preset: "siren", note: 64, seconds: 1.6, gain: 0.22, reverb: 0.2 },
    ignite: (ev) => ({ preset: "crackle", seconds: 1.4, gain: 0.24, pan: panOf(ev) }),
    launch: (ev) => [
      { preset: "boom", note: 40, seconds: 1, gain: 0.26, pan: panOf(ev) },
      { preset: "slide", note: 78, seconds: -LAUNCH, gain: 0.22, pan: panOf(ev) },
    ],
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
  const shade = new Graphics();
  const trail = new Graphics();
  sky.addChild(shade, trail);
  const glow = makeLights(pixi, sky, dark);
  const wave = new Graphics();
  const cloud = new Graphics();
  const missile = drawMissile(new Graphics(), (R * LONG) / 100);
  sky.addChild(wave, cloud, missile);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    for (const g of [shade, trail, target, wave, cloud]) g.clear();
    glow.clear();
    sparks.clear();
    missile.visible = false;
    if (!plan || time < -WARNING || time > CLOUD) return;
    const [x, y] = [plan.x * R, plan.y * R];
    drawDusk(shade, R, smooth(ramp(time, IGNITES, -0.3)) * (1 - smooth(ramp(time, 0, 0.7))), dark);
    drawTrail(trail, plan, time, R);

    if (time < 0) {
      drawTarget(target, { x, y, r: CRATER * R * 0.8 }, 1 + time / WARNING, 0xff3b24);
      const { x: nx, y: ny, way, near } = flightAt(plan, time);
      const power = 0.25 + 0.75 * ramp(time, IGNITES, LAUNCH);
      const tremble = time < LAUNCH && time > IGNITES ? 7 * power ** 2 : 0;
      missile.visible = true;
      missile.position.set(nx * R + tremble * maths.sin(time * 97), ny * R + tremble * maths.sin(time * 121));
      missile.rotation = way;
      missile.scale.set(near, near * (maths.cos(way) < 0 ? -1 : 1));
      if (time < IGNITES) return;
      // Fire shoots out of its tail.
      const [cos, sin] = [maths.cos(way), maths.sin(way)];
      glow.add({ x: missile.x - cos * R * LONG * near, y: missile.y - sin * R * LONG * near, size: R * 1.7 * power, color: 0xff6a1f, alpha: 0.7 * power });
      const flame = R * (time < LAUNCH ? 0.16 : 0.34) * power * near;
      for (let k = 0; k < 14; k++) {
        const back = R * LONG * 0.96 * near + flame * (0.12 + 0.17 * k) * (0.9 + 0.2 * scatter(Math.floor(time * 30), k));
        const size = R * 0.3 * near * power * (1 - 0.055 * k);
        glow.add({ x: missile.x - cos * back, y: missile.y - sin * back, size, stretch: 1.6, angle: way, color: k < 4 ? 0xffe58a : k < 8 ? 0xffa02e : 0xff4a1c, alpha: 0.95 - 0.055 * k });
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
    drawSparks(sparks, { x, y, r: R * 0.1 }, time, { count: 130, life: 1.6, speed: R * 5, colors: [0xffd45e, 0xff8a2b, 0xff5230], salt: plan.salt });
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

/** Where the nose of the missile is, which way it points, and how near it comes to the camera. */
function flightAt({ x, y, side }: Plan, time: number): Spot & { way: number; near: number } {
  const start = { x: side * STAND.x, y: STAND.y };
  if (time < LAUNCH) return { x: start.x, y: start.y + (LONG + 0.2) * (1 - easeOut((time + WARNING) / (PARKED + WARNING))), way: -Math.PI / 2, near: 1 };
  // Slow at first, then ever faster: up over the circle, and down on its nose.
  const t = ramp(time, LAUNCH, 0) ** 1.35;
  const over = { x: x + (start.x - x) * 0.35, y: APEX };
  const at = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
  const toward = (a: number, b: number, c: number) => (1 - t) * (b - a) + t * (c - b);
  const way = maths.atan2(toward(start.y, over.y, y), toward(start.x, over.x, x));
  return { x: at(start.x, over.x, x), y: at(start.y, over.y, y), way, near: 1 + 0.35 * maths.sin(Math.PI * t) - 0.2 * t };
}

/** Smoke where it stood, and along the way it flew. */
function drawTrail(g: InstanceType<Scene["pixi"]["Graphics"]>, plan: Plan, time: number, R: number): void {
  const puffs: { x: number; y: number; r: number }[] = [];
  for (let k = 0; k < 24; k++) {
    const age = time - (IGNITES + 0.25 + k * 0.045);
    if (age < 0 || age > 1.6) continue;
    const out = (scatter(k, 21) * 2 - 1) * easeOut(age) * 0.5;
    puffs.push({ x: R * (plan.side * STAND.x + out), y: R * (STAND.y + LONG + 0.06 - 0.16 * scatter(k, 22) * age), r: R * (0.06 + 0.09 * scatter(k, 23)) * easeOut(age * 3) * (1 - smooth(ramp(age, 0.7, 1.6))) });
  }
  const PUFFS = 90;
  for (let k = 0; k < PUFFS; k++) {
    const born = LAUNCH * (1 - k / PUFFS);
    const age = time - born;
    if (age < 0.03 || age > 0.95) continue;
    const { x, y, way, near } = flightAt(plan, born);
    const back = LONG * near * 1.05;
    const drift = (scatter(k, 25) - 0.5) * 0.09;
    puffs.push({ x: R * (x - back * maths.cos(way) - drift * maths.sin(way)), y: R * (y - back * maths.sin(way) + drift * maths.cos(way)), r: R * (0.045 + 0.05 * scatter(k, 24)) * near * easeOut(age * 5) * (1 - smooth(ramp(age, 0.25, 0.95))) });
  }
  drawCloud(g, puffs, 0.75, 5);
}

/** Points to the right with its nose at 0, 0. `u` is a hundredth of its length. */
function drawMissile(g: InstanceType<Scene["pixi"]["Graphics"]>, u: number) {
  const ink = { width: 8, color: 0x120c10, join: "round" as const };
  const [steel, light, red, gold, dark] = [0x3a4354, 0x7f8ba3, 0xd8321f, 0xffc63a, 0x1a1c26];
  const shape = (...points: number[]) => g.poly(points.map((p) => p * u));
  // Nozzle, and fins on both sides with a third one in front of them.
  shape(-93, -7, -101, -10, -101, 10, -93, 7).fill({ color: dark }).stroke(ink);
  for (const side of [-1, 1]) {
    shape(-66, 10 * side, -84, 27 * side, -101, 29 * side, -94, 9 * side).fill({ color: red }).stroke(ink);
    shape(-74, 14 * side, -86, 24 * side, -95, 25.5 * side, -89, 14 * side).fill({ color: 0xff6a45 });
    shape(-37, 10 * side, -47, 18 * side, -54, 18 * side, -50, 10 * side).fill({ color: red }).stroke(ink);
  }
  // Body and nose.
  g.moveTo(-95 * u, -9 * u).lineTo(-80 * u, -12 * u).lineTo(-30 * u, -12 * u).quadraticCurveTo(-9 * u, -10.5 * u, 0, 0).quadraticCurveTo(-9 * u, 10.5 * u, -30 * u, 12 * u).lineTo(-80 * u, 12 * u).lineTo(-95 * u, 9 * u).closePath().fill({ color: steel }).stroke(ink);
  shape(-91, -6.5, -80, -9, -31, -9, -14, -6.6, -31, -6.4, -80, -6.2).fill({ color: light });
  // Stripes of a wasp around its waist, and the sign for radiation.
  shape(-86, -11, -76, -12, -76, 12, -86, 11).fill({ color: gold });
  for (const x of [-85, -80.5]) shape(x, 11, x + 2.4, 11.4, x + 4.6, -11.5, x + 2.2, -11).fill({ color: dark });
  g.circle(-60 * u, 0, 9 * u).fill({ color: gold }).stroke({ ...ink, width: 5 });
  for (let k = 0; k < 3; k++) {
    const from = -0.5 + (k * Math.PI * 2) / 3;
    g.moveTo(-60 * u, 0).arc(-60 * u, 0, 7.2 * u, from, from + 1).closePath();
  }
  g.fill({ color: dark });
  // The face of a shark: a grin full of teeth, and an angry eye.
  shape(-5, 4.2, -14, 1.5, -40, 2.5, -45, 6, -38, 10.4, -28, 10.6, -14, 8.4).fill({ color: 0x7d1016 }).stroke({ ...ink, width: 5 });
  for (let k = 0; k < 6; k++) shape(-12 - 5 * k, 1.8, -16.6 - 5 * k, 1.9, -14.3 - 5 * k, 6.2).fill({ color: 0xfff4dc });
  for (let k = 0; k < 5; k++) shape(-15 - 5 * k, 8.8 + 0.35 * k, -19 - 5 * k, 9.2 + 0.25 * k, -17 - 5 * k, 5.4).fill({ color: 0xfff4dc });
  shape(-24, -2, -35, -7.5, -37, -3, -30, -0.6).fill({ color: gold }).stroke({ ...ink, width: 5 });
  g.circle(-31 * u, -3 * u, 1.5 * u).fill({ color: dark });
  return g;
}
