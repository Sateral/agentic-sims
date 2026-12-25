import { maths, type SimEvent } from "@reels/core";
import { clamp, drawDusk, drawSparks, easeOut, makeLights, mix, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

/** The cannon hangs outside the circle and fires right through it. */
interface Plan {
  muzzle: Spot;
  angle: number;
}

/** Distance of the muzzle from the middle of the circle, and half the width of the trench it melts. */
const OUTSIDE = 1.07;
const HALF = 0.19;
/** Seconds the blast takes to cross the circle, and then to widen. */
const CROSS = 0.13;
const WIDEN = 0.14;
/** Seconds it fires for, and that the beam takes to go out. */
const FIRE = 1.05;
const OUT = 0.3;
const COOLS = 2.6;
/** When it flies in, has stopped, opens up, has all its rings lit, and holds its breath. All before it fires. */
const WARNING = 2.7;
const PARKED = -2.15;
const OPENS = -2;
const FULL = -0.45;
const HUSH = -0.16;
/** When it leaves. */
const LEAVE = FIRE + 0.55;
const RINGS = 6;
/** Points along each edge of the beam. */
const EDGE = 60;
/** Length of the beam: far enough to leave the picture. */
const BEYOND = 4;
/** Size of the machine: small enough to see nearly all of it below the circle. */
const SCALE = 0.56;
const COLORS = { heart: 0xe9fcff, beam: 0x4fdcff, glow: 0x1f7dff, rim: 0x8b4dff, molten: 0xffa53a };

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

/** When each ring along the barrel lights up: ever faster. */
const litAt = (k: number) => OPENS + 0.25 + (FULL - OPENS - 0.25) * (1 - (1 - k / RINGS) ** 2);

/** How far the far end of the beam is from the muzzle: where it leaves the circle. */
function reachOf({ muzzle, angle }: Plan): number {
  const along = -(muzzle.x * maths.cos(angle) + muzzle.y * maths.sin(angle));
  const aside = muzzle.x * maths.sin(angle) - muzzle.y * maths.cos(angle);
  return along + Math.sqrt(Math.max(0, 1 - aside * aside));
}

export const orbital = defineWeapon<Plan>({
  name: "Orbital cannon",
  picks: "anyone",
  seconds: FIRE + 0.35,
  warning: WARNING,
  hot: true,
  cools: COOLS,
  alert: "Orbital cannon charging!",
  news: (target) => `Orbital strike on ${target}!`,
  hooks: ["Wait for the orbital cannon", "Something is aiming from space", "Who survives the laser?"],
  aim(sight, rng) {
    const target = placeIn(sight, 0.35, rng);
    // From below, where there is room for it and it hides no text. Of a few places, the one it fires most deeply from.
    const plans = Array.from({ length: 8 }, () => {
      const place = rng.range(0.32, 0.68) * Math.PI;
      const muzzle = { x: OUTSIDE * maths.cos(place), y: OUTSIDE * maths.sin(place) };
      return { muzzle, angle: maths.atan2(target.y - muzzle.y, target.x - muzzle.x) };
    });
    return plans.reduce((a, b) => (reachOf(b) > reachOf(a) ? b : a));
  },
  hits: (board, { muzzle, angle }) => {
    const [cos, sin] = [maths.cos(angle), maths.sin(angle)];
    return collect(board, (spot, tile) => {
      const [dx, dy] = [spot.x - muzzle.x, spot.y - muzzle.y];
      const along = dx * cos + dy * sin;
      const aside = dy * cos - dx * sin;
      const part = Math.abs(aside) / (HALF * (0.92 + 0.16 * scatter(tile)));
      if (along < 0 || part > 1) return null;
      // Everything is thrown forward, and out to the sides.
      return { at: (CROSS * along) / 2 + WIDEN * part * part, push: angle + Math.sign(aside) * (0.5 + 0.8 * scatter(tile, 1)) };
    });
  },
  moments: ({ muzzle }) => {
    const pan = muzzle.x * 0.6;
    return [
      { at: -WARNING, sound: "thruster", pan },
      { at: PARKED, sound: "lock", pan, shake: 10 },
      { at: OPENS + 0.1, sound: "windup", pan },
      ...Array.from({ length: RINGS }, (_, k) => ({ at: litAt(k), shake: 2 + k })),
      { at: HUSH, sound: "breath" },
      { at: 0, sound: "blast", pan: pan * 0.5, shake: 46 },
      ...[0.25, 0.5, 0.75].map((at) => ({ at, shake: 12 })),
    ];
  },
  sounds: {
    thruster: (ev) => ({ preset: "crackle", seconds: 0.8, gain: 0.16, pan: panOf(ev) }),
    lock: (ev) => [
      { preset: "pump", gain: 0.4, pan: panOf(ev), reverb: 0.3 },
      { preset: "kick", gain: 0.3 },
    ],
    // Ends a moment before it fires, and then the music holds its breath too.
    windup: (ev) => ({ preset: "charge", note: 43, seconds: HUSH - OPENS - 0.1, gain: 0.3, pan: panOf(ev), reverb: 0.15 }),
    breath: { hush: -HUSH },
    blast: (ev) => [
      { hush: FIRE },
      { preset: "boom", note: 28, seconds: 2, gain: 0.42, pan: panOf(ev), reverb: 0.25 },
      { preset: "kick", gain: 0.35 },
      { preset: "laser", note: 38, seconds: FIRE, gain: 0.34, pan: panOf(ev), reverb: 0.2 },
      { preset: "crackle", seconds: 1.6, gain: 0.16, pan: panOf(ev), delay: 0.9 },
    ],
  },
  view,
});

type Shape = InstanceType<Scene["pixi"]["Graphics"]>;

function view({ pixi, sky, radius: R, dark }: Scene) {
  const { Graphics, Container } = pixi;
  const shade = new Graphics();
  sky.addChild(shade);
  // Everything from here on points to the right, with the muzzle at 0, 0.
  const aimed = new Container();
  sky.addChild(aimed);
  const halo = makeLights(pixi, aimed, dark);
  const beam = new Graphics();
  const cannon = new Container();
  aimed.addChild(beam, cannon);
  const draw = makeCannon(pixi, cannon, (R / 100) * SCALE);
  const lights = makeLights(pixi, aimed, dark);
  const arcs = new Graphics();
  aimed.addChild(arcs);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    for (const g of [shade, beam, arcs]) g.clear();
    for (const l of [halo, lights, sparks]) l.clear();
    aimed.visible = plan !== null && time > -WARNING && time < LEAVE + 0.7;
    if (!plan || !aimed.visible) return;
    const [mx, my] = [plan.muzzle.x * R, plan.muzzle.y * R];
    const [cos, sin] = [maths.cos(plan.angle), maths.sin(plan.angle)];
    aimed.position.set(mx, my);
    aimed.rotation = plan.angle;

    const charge = ramp(time, OPENS, FULL);
    const open = easeOut(ramp(time, OPENS, OPENS + 0.35)) * (1 - smooth(ramp(time, FIRE + 0.1, LEAVE)));
    const firing = time < 0 ? 0 : easeOut(time / 0.05) * (1 - smooth((time - FIRE) / OUT));

    // The arena goes dark while it winds up, so that nothing else is as bright.
    drawDusk(shade, R, smooth(ramp(time, OPENS, FULL)) * (1 - smooth(ramp(time, 0.1, FIRE))), dark);

    // In with a swing, trembling more and more, thrown back when it fires, and out again.
    const arrive = 1 - easeOut((time + WARNING) / (PARKED + WARNING));
    const leave = smooth((time - LEAVE) / 0.6);
    const tremble = time < 0 ? 5 * charge ** 2 : 7 * firing;
    const kick = time < 0 ? -0.05 * ramp(time, HUSH, 0) : 0.3 * maths.exp(-time * 5) * Math.min(1, time / 0.03) + 0.07 * firing;
    cannon.position.set(-R * (2 * arrive + 2 * leave + kick) + tremble * maths.sin(time * 91), tremble * maths.sin(time * 113));
    cannon.rotation = 0.5 * arrive - 0.35 * leave;

    const spent = smooth(ramp(time, FIRE, FIRE + 0.5));
    const lit = (k: number) => ramp(time, litAt(k), litAt(k) + 0.1) * (1 - spent);
    draw(open, lit, time);
    const at = cannon.position;
    const light = (x: number, y: number, size: number, color: number, alpha: number) => lights.add({ x: at.x + x * R, y: at.y + y * R, size: size * R, color, alpha });
    for (let k = 0; k < RINGS; k++) {
      // Each ring flares up as it comes on.
      const flare = lit(k) * (1 + 1.4 * (1 - ramp(time, litAt(k), litAt(k) + 0.3)));
      light((ringAt(k) / 100) * SCALE, 0, 0.42 * (0.6 + 0.4 * flare), COLORS.glow, 0.45 * Math.min(1.6, flare));
    }
    light(-1.16 * SCALE, 0, 0.7, COLORS.rim, 0.6 * charge * (1 - spent));
    if (arrive > 0 || leave > 0) for (const side of [-1, 1]) light(-1.75 * SCALE, 0.2 * SCALE * side, 0.6, 0xff7a24, 0.9);

    if (time < 0) {
      // Light is drawn in from all around and gathers in front of the muzzle.
      const held = 1 - 0.65 * easeOut(ramp(time, HUSH, -0.02));
      const ball = charge ** 1.6 * held;
      const x = R * 0.06;
      if (ball > 0) {
        lights.add({ x, y: 0, size: R * 1.25 * ball, color: COLORS.glow, alpha: 0.75 });
        lights.add({ x, y: 0, size: R * 0.62 * ball, color: COLORS.beam, alpha: 0.95 });
        arcs.circle(x, 0, R * 0.105 * ball * (1 + 0.06 * maths.sin(time * 60))).fill({ color: COLORS.beam });
        arcs.circle(x, 0, R * 0.07 * ball).fill({ color: COLORS.heart });
        for (let k = 0; k < 44; k++) {
          const t = (ramp(time, OPENS, 0) * (3 + 2 * scatter(k, 9)) + scatter(k, 1)) % 1;
          const angle = (scatter(k, 2) - 0.5) * 4.6 + 0.9 * t;
          const away = R * (0.95 - 0.25 * scatter(k, 3)) * (1 - t) ** 1.4;
          lights.add({ x: x + away * maths.cos(angle), y: away * maths.sin(angle), size: R * 0.055 * (0.5 + t), stretch: 3.2, angle, color: k % 3 ? COLORS.beam : COLORS.rim, alpha: Math.min(1, 1.6 * charge) * t * held });
        }
        // Lightning plays between the open jaws, somewhere else 15 times a second.
        const beat = Math.floor(time * 15);
        for (let k = 0; k < 3; k++) if (scatter(beat, k) < charge) drawArc(arcs, at.x - R * 0.75 * scatter(beat, k + 3), -R * 0.2, at.x + x, 0, beat + k * 50, R);
      }
      // A thin line shows where it will go through.
      const line = ramp(time, OPENS + 0.2, OPENS + 0.6);
      beam.moveTo(0, 0).lineTo(R * BEYOND * line, 0).stroke({ width: 3 + 4 * charge, color: COLORS.beam, alpha: 0.3 + 0.5 * charge });
      for (const side of [-1, 1]) {
        const gap = R * HALF * side * (1 + 1.6 * (1 - charge));
        beam.moveTo(R * 0.12, gap).lineTo(R * BEYOND * line, gap).stroke({ width: 3, color: COLORS.beam, alpha: 0.35 * charge });
      }
      return;
    }

    if (firing > 0) {
      const far = R * Math.min(BEYOND, (2 * time) / CROSS);
      const half = R * HALF * firing * (1 + 0.35 * maths.exp(-time * 9)) * (1 + 0.04 * maths.sin(time * 75));
      const from = at.x + R * 0.02;
      // Narrow in the muzzle and full width a little further on, with edges that boil as they race away.
      const layer = (width: number, color: number, alpha: number, salt: number) => {
        const edge = (side: number) =>
          Array.from({ length: EDGE + 1 }, (_, k) => {
            const x = from + ((far - from) * k) / EDGE;
            const boil = 1 + 0.07 * maths.sin(x * 0.021 - time * 60 + salt * side) + 0.05 * maths.sin(x * 0.047 - time * 95 + salt * 3 * side);
            return { x, y: side * width * boil * (0.4 + 0.6 * easeOut((x - from) / (R * 0.3))) };
          });
        beam.poly([...edge(1), ...edge(-1).reverse()]).fill({ color, alpha });
      };
      for (const [size, color, alpha] of [[8, COLORS.rim, 0.4], [4.6, COLORS.glow, 0.7]]) {
        halo.add({ x: far / 2, y: 0, size: half * size, stretch: Math.max(1, (far * 1.7) / (half * size)), color, alpha: alpha * firing });
      }
      layer(half * 1.16, COLORS.rim, 0.75, 1);
      layer(half * 0.98, COLORS.glow, 1, 2);
      layer(half * 0.74, COLORS.beam, 1, 4);
      layer(half * 0.42, COLORS.heart, 1, 7);
      // Streaks and rings race along it.
      for (let k = 0; k < 30; k++) {
        const t = (time * (2.2 + scatter(k, 4)) + scatter(k, 5)) % 1;
        const y = half * 0.85 * (2 * scatter(k, 6) - 1);
        beam.moveTo(far * t, y).lineTo(Math.min(far, far * t + R * 0.22), y).stroke({ width: 5, color: COLORS.heart, alpha: 0.75 * firing });
      }
      for (let k = 0; k < 4; k++) {
        const t = (time * 1.7 + k / 4) % 1;
        arcs.ellipse(far * t, 0, half * 0.4, half * (1.25 + 0.5 * t)).stroke({ width: 8 * (1 - 0.6 * t), color: COLORS.beam, alpha: 0.85 * firing * (1 - t) });
      }
      const beat = Math.floor(time * 18);
      for (let k = 0; k < 4; k++) {
        const from = far * 0.75 * scatter(beat, k + 7);
        const side = k % 2 ? 1 : -1;
        drawArc(arcs, from, side * half * 0.8, from + R * 0.3, side * half * (1 + 1.1 * scatter(beat, k)), beat + k * 50, R);
      }
      // It bursts out of the muzzle.
      const star = 1 - ramp(time, 0, 0.3);
      lights.add({ x: R * 0.05, y: 0, size: R * (0.9 + 1.2 * star) * firing, color: COLORS.glow, alpha: 0.9 });
      lights.add({ x: R * 0.05, y: 0, size: R * 0.55 * firing, color: COLORS.beam, alpha: 0.9 });
    }
    // Rings of force spread from the muzzle over the whole picture.
    for (const [late, size] of [[0, 3.4], [0.1, 2.6], [0.45, 2.6]]) {
      const t = ramp(time, late, late + 0.75);
      if (t > 0 && t < 1) arcs.circle(R * 0.04, 0, R * size * easeOut(t)).stroke({ width: 26 * (1 - t), color: COLORS.beam, alpha: 0.6 * (1 - t) });
    }
    // Sparks fly from both edges of the trench for as long as it fires.
    const long = reachOf(plan);
    for (let k = 0; k < 44; k++) {
      const born = CROSS + (FIRE * k) / 44;
      const along = long * (0.12 + 0.86 * scatter(k, 11));
      const side = k % 2 ? 1 : -1;
      const [x, y] = [mx + R * (along * cos - side * HALF * sin), my + R * (along * sin + side * HALF * cos)];
      drawSparks(sparks, { x, y, r: 4 }, time - born, { count: 11, life: 0.75, speed: R * 5, colors: [0xbdf4ff, 0xffd45e, 0xff8a2b], angle: plan.angle + side * 1, spread: 0.7, salt: k * 9, fall: 900 });
    }
    drawSparks(sparks, { x: mx + R * long * cos, y: my + R * long * sin, r: 8 }, time - CROSS, { count: 70, life: 1.1, speed: R * 5, colors: [0xbdf4ff, COLORS.beam, 0xffd45e], angle: plan.angle, spread: 1.9, salt: 77, fall: 700 });
  };
}

/** A jagged spark of electricity from one point to another. */
function drawArc(g: Shape, x0: number, y0: number, x1: number, y1: number, salt: number, R: number): void {
  for (const [width, color, alpha] of [[9, COLORS.glow, 0.6], [4, COLORS.heart, 1]]) {
    g.moveTo(x0, y0);
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      const off = k < 6 ? R * 0.1 * (scatter(k, salt) - 0.5) : 0;
      g.lineTo(x0 + (x1 - x0) * t + off, y0 + (y1 - y0) * t + (k < 6 ? R * 0.1 * (scatter(k + 9, salt) - 0.5) : 0));
    }
    g.stroke({ width, color, alpha, join: "round", cap: "round" });
  }
}

/** Where a ring sits on the barrel, in the units of the machine. */
const ringAt = (k: number) => -82 + k * 13;

/** The machine itself. `u` is the length of one unit in pixels. */
function makeCannon(pixi: Scene["pixi"], cannon: InstanceType<Scene["pixi"]["Container"]>, u: number) {
  const { Graphics, Container } = pixi;
  const ink = { width: 8, color: 0x0b0d14, join: "round" as const };
  const [steel, plate, edge, gold] = [0x2c3342, 0x49536a, 0x8793ad, 0xf2b33d];
  const rounded = (g: Shape, x: number, y: number, w: number, h: number, r: number) => g.roundRect(x * u, y * u, w * u, h * u, r * u);
  const shape = (g: Shape, ...points: number[]) => g.poly(points.map((p) => p * u));

  /** Wings that fold out while it winds up. */
  const wings = [-1, 1].map((side) => {
    const wing = new Graphics();
    shape(wing, 0, 0, -20, -12, -62, -44, -84, -46, -70, -16, -46, 2).fill({ color: steel }).stroke(ink);
    shape(wing, -14, -5, -58, -37, -72, -39, -62, -18, -44, -5).fill({ color: plate });
    shape(wing, -58, -37, -72, -39, -67, -29, -52, -29).fill({ color: gold });
    wing.scale.y = -side;
    wing.position.set(-92 * u, 20 * side * u);
    return wing;
  });
  const core = new Graphics();
  /** The jaws of the barrel, which open. */
  const jaws = [-1, 1].map((side) => {
    const jaw = new Graphics();
    shape(jaw, -92, -8, -92, -24, -30, -22, -4, -15, 7, -5, -6, -6, -14, -8).fill({ color: plate }).stroke(ink);
    shape(jaw, -88, -20, -31, -18.5, -8, -12.5, -30, -14.5, -88, -15.5).fill({ color: edge });
    // Teeth along the inside.
    for (let k = 0; k < 4; k++) shape(jaw, -28 + 7 * k, -8, -25 + 7 * k, -3.5, -22 + 7 * k, -8).fill({ color: gold });
    jaw.scale.y = -side;
    return jaw;
  });
  const rings = new Graphics();
  const body = new Graphics();
  rounded(body, -215, -17, 60, 34, 6).fill({ color: steel }).stroke(ink);
  for (const y of [-1, 1]) rounded(body, -190, y * 20 - 9, 34, 18, 5).fill({ color: plate }).stroke(ink);
  shape(body, -165, -30, -106, -34, -86, -24, -86, 24, -106, 34, -165, 30).fill({ color: steel }).stroke(ink);
  shape(body, -160, -25, -108, -29, -92, -21, -160, -17).fill({ color: plate });
  shape(body, -157, -22.5, -110, -26, -106, -24, -157, -20.5).fill({ color: edge });
  for (let k = 0; k < 5; k++) shape(body, -162 + 9 * k, 27, -157 + 9 * k, 27, -151 + 9 * k, 18, -156 + 9 * k, 18).fill({ color: gold });
  const reactor = new Container();
  const wheel = new Graphics();
  reactor.position.set(-116 * u, 0);
  reactor.addChild(wheel);
  cannon.addChild(...wings, core, ...jaws, rings, body, reactor);

  return (open: number, lit: (ring: number) => number, time: number) => {
    const all = Array.from({ length: RINGS }, (_, k) => lit(k));
    const power = clamp(all.reduce((a, b) => a + b, 0) / RINGS);
    wings.forEach((wing, k) => (wing.rotation = (k ? 1 : -1) * (0.75 * open - 0.45)));
    jaws.forEach((jaw, k) => jaw.position.set(0, (k ? 1 : -1) * 7 * open * u));
    core.clear();
    rounded(core, -92, -9 - 5 * open, 86, 18 + 10 * open, 4).fill({ color: mix(0x10131d, 0x1b3f9c, power) });
    rounded(core, -92, -3 - 2 * power, 92, 6 + 4 * power, 3).fill({ color: mix(0x1a2030, COLORS.beam, power) });
    if (power > 0) rounded(core, -92, -1.6 * power, 92, 3.2 * power, 1.6).fill({ color: COLORS.heart });
    rings.clear();
    all.forEach((on, k) => {
      const tall = 21 + 5 * open - k * 1.2;
      rounded(rings, ringAt(k) - 2.6, -tall, 5.2, 2 * tall, 3).fill({ color: mix(0x39435a, COLORS.beam, on) }).stroke(ink);
      rounded(rings, ringAt(k) - 0.9, -tall + 3, 1.8, 2 * tall - 6, 1.2).fill({ color: mix(0x5c6883, COLORS.heart, on) });
    });
    wheel.clear();
    wheel.circle(0, 0, 19 * u).fill({ color: 0x10131d }).stroke(ink);
    wheel.circle(0, 0, 15.5 * u).fill({ color: mix(0x232b45, COLORS.rim, power) });
    const turned = time * 3 + 9 * power * Math.max(0, time + WARNING) ** 1.5;
    for (let k = 0; k < 3; k++) {
      const from = turned + (k * Math.PI * 2) / 3;
      wheel.moveTo(0, 0).arc(0, 0, 14 * u, from, from + 1).closePath();
    }
    wheel.fill({ color: mix(0x48557a, COLORS.beam, power) });
    wheel.circle(0, 0, 6 * u).fill({ color: mix(0x8793ad, COLORS.heart, power) }).stroke({ ...ink, width: 5 });
  };
}
