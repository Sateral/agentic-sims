import { maths, type SimEvent } from "@reels/core";
import { drawSparks, easeOut, makeLights, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

interface Pellet extends Spot {
  /** Radius of the hole it makes. */
  hole: number;
}

/** The gun comes in from outside the screen, and fires twice. */
interface Plan {
  muzzle: Spot;
  angle: number;
  shots: Pellet[][];
}

const PELLETS = 11;
/** How far to each side pellets go, as an angle. */
const SPREAD = 0.5;
/** Distance from the muzzle to the middle of the target. */
const RANGE = 0.62;
/** The muzzle stays this close to the middle of the circle if it can, so that the gun can be seen. */
const IN_VIEW = 0.62;
/** Seconds of the shots, and that a pellet flies. */
const SHOTS = [0, 0.72];
const FLIGHT = 0.11;
const WARNING = 1.3;
const LEAVE = 1.15;
const BURN = 0.02;

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

export const shotgun = defineWeapon<Plan>({
  name: "Shotgun",
  picks: "anyone",
  seconds: 1.15,
  warning: WARNING,
  hot: true,
  alert: "Someone brought a shotgun!",
  news: (target) => `${target} got blasted!`,
  hooks: ["Wait for the shotgun", "Never bring paint to a gunfight", "Who survives the shotgun?"],
  aim(sight, rng) {
    const target = placeIn(sight, 0.35, rng);
    // From any side but the top, where the gun would hide who has how much.
    const ways = Array.from({ length: 12 }, () => -rng.range(0.15, Math.PI - 0.15));
    const muzzleOf = (angle: number) => ({ x: target.x - RANGE * maths.cos(angle), y: target.y - RANGE * maths.sin(angle) });
    const outside = (angle: number) => Math.max(IN_VIEW, maths.hypot(muzzleOf(angle).x, muzzleOf(angle).y));
    const angle = ways.reduce((a, b) => (outside(b) < outside(a) ? b : a));
    const muzzle = muzzleOf(angle);
    const shots = SHOTS.map(() =>
      Array.from({ length: PELLETS }, (_, k) => {
        // Evenly spread with some luck, as it is never a line.
        const way = angle + (((k + rng.next()) / PELLETS) * 2 - 1) * SPREAD;
        const far = RANGE * rng.range(0.5, 1.7);
        return { x: muzzle.x + far * maths.cos(way), y: muzzle.y + far * maths.sin(way), hole: rng.range(0.055, 0.105) };
      }),
    );
    return { muzzle, angle, shots };
  },
  hits: (board, { muzzle, shots }) =>
    collect(board, (spot, tile) => {
      for (let shot = 0; shot < shots.length; shot++) {
        for (const pellet of shots[shot]) {
          const away = maths.hypot(spot.x - pellet.x, spot.y - pellet.y);
          if (away > pellet.hole * (0.9 + 0.2 * scatter(tile))) continue;
          const push = maths.atan2(pellet.y - muzzle.y, pellet.x - muzzle.x) + (scatter(tile, 1) - 0.5) * 1.2;
          return { at: SHOTS[shot] + FLIGHT + 0.04 * (away / pellet.hole), push, burn: BURN * (0.5 + scatter(tile, 2)) };
        }
      }
      return null;
    }),
  moments: ({ muzzle }) => {
    const pan = Math.max(-0.6, Math.min(0.6, muzzle.x));
    return [
      { at: -0.55, sound: "pump", pan },
      { at: SHOTS[0], sound: "shot", pan, shake: 18 },
      { at: SHOTS[0] + 0.3, sound: "pump", pan },
      { at: SHOTS[1], sound: "shot", pan, shake: 18 },
    ];
  },
  sounds: {
    pump: (ev) => ({ preset: "pump", gain: 0.5, pan: panOf(ev) }),
    shot: (ev) => [
      { hush: 0.5 },
      { preset: "bang", gain: 0.55, pan: panOf(ev), reverb: 0.3 },
      { preset: "kick", gain: 0.35 },
    ],
  },
  view,
});

function view({ pixi, sky, radius: R, dark }: Scene) {
  const { Graphics, Container } = pixi;
  const glow = makeLights(pixi, sky, dark);
  const flash = new Graphics();
  const gun = new Container();
  const slide = new Graphics();
  drawGun(gun, slide, new Graphics(), new Graphics(), R);
  const shells = new Graphics();
  sky.addChild(gun, shells, flash);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    glow.clear();
    sparks.clear();
    flash.clear();
    shells.clear();
    gun.visible = plan !== null && time > -WARNING && time < LEAVE + 0.6;
    if (!plan || !gun.visible) return;
    const { angle, shots } = plan;
    const [mx, my] = [plan.muzzle.x * R, plan.muzzle.y * R];
    const [cos, sin] = [maths.cos(angle), maths.sin(angle)];

    // In, kicked back by each shot, and out again.
    let back = 2.6 * R * (1 - easeOut((time + WARNING) / 0.55)) + 2.6 * R * smooth((time - LEAVE) / 0.5);
    let kick = 0;
    let pumped = maths.sin(Math.PI * ramp(time, -0.55, -0.25)) + maths.sin(Math.PI * ramp(time, SHOTS[0] + 0.3, SHOTS[0] + 0.58));
    for (const shot of SHOTS) if (time >= shot) kick += maths.exp(-(time - shot) * 9) * Math.min(1, (time - shot) / 0.02);
    back += R * 0.16 * kick;
    pumped = Math.max(0, pumped);
    // It lies on its side, and the right way up whichever way it points.
    const up = cos < 0 ? -1 : 1;
    gun.position.set(mx - back * cos, my - back * sin);
    gun.rotation = angle - up * 0.13 * kick;
    gun.scale.set(1, up);
    slide.x = -R * 0.13 * pumped;

    shots.forEach((pellets, k) => {
      const age = time - SHOTS[k];
      if (age < 0) return;
      // The flash is a star that is gone in a moment, on a glow that lasts a little longer.
      const star = 1 - ramp(age, 0.02, 0.13);
      glow.add({ x: mx + cos * R * 0.1, y: my + sin * R * 0.1, size: R * 1.5, color: 0xff7a24, alpha: 0.8 * (1 - ramp(age, 0, 0.35)) });
      if (star > 0) {
        for (const [size, color] of [[1, 0xff6a1f], [0.72, 0xffb52e], [0.42, 0xffeeaa]]) drawStar(flash, mx, my, angle, R * 0.34 * size * (0.6 + 0.4 * star), color);
      }
      pellets.forEach((pellet, i) => {
        const [tx, ty] = [pellet.x * R, pellet.y * R];
        const flown = age / FLIGHT;
        const way = maths.atan2(ty - my, tx - mx);
        const tail = 1 - ramp(age, FLIGHT, FLIGHT + 0.16);
        if (tail > 0) {
          // A bright line that catches up with the pellet once that has landed.
          const [a, b] = [Math.max(0, ramp(age, FLIGHT * 0.7, FLIGHT + 0.16)), Math.min(1, flown)];
          const [x1, y1, x2, y2] = [mx + (tx - mx) * a, my + (ty - my) * a, mx + (tx - mx) * b, my + (ty - my) * b];
          const length = maths.hypot(x2 - x1, y2 - y1);
          sparks.add({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, size: 46, stretch: Math.max(1, (length * 1.5) / 46), angle: way, color: 0xffa02e, alpha: 1 });
          sparks.add({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, size: 18, stretch: Math.max(1, (length * 1.4) / 18), angle: way, color: 0xfff0b8, alpha: 1 });
        }
        const since = age - FLIGHT;
        if (since < 0) return;
        sparks.add({ x: tx, y: ty, size: R * pellet.hole * 5 * easeOut(since / 0.06), color: 0xff8a2b, alpha: 0.9 * (1 - ramp(since, 0.04, 0.4)) });
        drawSparks(sparks, { x: tx, y: ty, r: 6 }, since, { count: 8, life: 0.6, speed: R * 2.6, colors: [0xffd45e, 0xff8a2b], angle: way, spread: 1.3, salt: k * 20 + i });
      });
      drawShell(shells, age - 0.36, mx, my, cos, sin, up, R);
    });
  };
}

type Shape = InstanceType<Scene["pixi"]["Graphics"]>;
const INK = 0x2a1512;

function drawStar(g: Shape, x: number, y: number, angle: number, size: number, color: number): void {
  const points: number[] = [];
  for (let k = 0; k < 18; k++) {
    const way = (k / 18) * Math.PI * 2;
    // Longest straight ahead.
    const reach = size * (k % 2 ? 0.38 : 0.55 + 0.75 * Math.max(0, maths.cos(way)) ** 3 + 0.2 * scatter(k));
    points.push(x + reach * maths.cos(way + angle), y + reach * maths.sin(way + angle));
  }
  g.poly(points).fill({ color });
}

/** An empty shell jumps out of the gun when it is pumped. */
function drawShell(g: Shape, age: number, mx: number, my: number, cos: number, sin: number, up: number, R: number): void {
  if (age < 0 || age > 1.2) return;
  const x = mx - cos * R * 0.95 + up * sin * 60 - cos * 160 * age;
  const y = my - sin * R * 0.95 - up * cos * 60 - 900 * age + 1500 * age * age;
  const turned = 14 * age;
  const corner = (dx: number, dy: number) => [x + dx * maths.cos(turned) - dy * maths.sin(turned), y + dx * maths.sin(turned) + dy * maths.cos(turned)];
  const box = (from: number, to: number) => [...corner(from, -13), ...corner(to, -13), ...corner(to, 13), ...corner(from, 13)];
  g.poly(box(-34, 34)).fill({ color: 0xe23d2a }).stroke({ width: 6, color: INK, join: "round" });
  g.poly(box(-34, -14)).fill({ color: 0xf0b93a });
}

/** Points to the right with its muzzle at 0, 0. The part you pump with moves, so it is a shape of its own. */
function drawGun(gun: InstanceType<Scene["pixi"]["Container"]>, slide: Shape, below: Shape, above: Shape, R: number): void {
  const u = R / 100;
  const ink = { width: 8, color: INK, join: "round" as const };
  const [steel, light, wood, grain] = [0x59616e, 0x8f9aab, 0xb5662e, 0xd98a45];
  // Two tubes, one over the other.
  below.roundRect(-88 * u, 1.5 * u, 80 * u, 7 * u, 3 * u).fill({ color: steel }).stroke(ink);
  below.roundRect(-92 * u, -8 * u, 92 * u, 10 * u, 3 * u).fill({ color: steel }).stroke(ink);
  below.roundRect(-88 * u, -6 * u, 84 * u, 2.4 * u, 1.2 * u).fill({ color: light });
  below.roundRect(-5 * u, -11 * u, 4 * u, 4 * u, 1 * u).fill({ color: 0xf0b93a }).stroke({ ...ink, width: 5 });
  slide.roundRect(-66 * u, -1.5 * u, 30 * u, 13 * u, 5 * u).fill({ color: wood }).stroke(ink);
  for (let k = 0; k < 5; k++) slide.roundRect((-61 + 5 * k) * u, 1.5 * u, 1.8 * u, 7 * u, 0.9 * u);
  slide.fill({ color: grain });
  // Stock, trigger and the block that holds it all together.
  above.poly([-120 * u, -7 * u, -150 * u, 2 * u, -205 * u, 9 * u, -205 * u, 36 * u, -193 * u, 38 * u, -146 * u, 20 * u, -120 * u, 13 * u]).fill({ color: wood }).stroke(ink);
  above.poly([-150 * u, 6 * u, -198 * u, 13 * u, -198 * u, 17 * u, -150 * u, 10 * u]).fill({ color: grain });
  above.ellipse(-113 * u, 16 * u, 9 * u, 7 * u).stroke(ink);
  above.roundRect(-128 * u, -10 * u, 42 * u, 23 * u, 4 * u).fill({ color: 0x3e4551 }).stroke(ink);
  above.roundRect(-116 * u, -5 * u, 18 * u, 6 * u, 2 * u).fill({ color: light });
  gun.addChild(below, slide, above);
}
