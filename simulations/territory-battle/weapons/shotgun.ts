import { maths, type SimEvent } from "@reels/core";
import { drawDusk, drawSparks, easeOut, makeLights, mix, ramp, smooth } from "./effects";
import { collect, defineWeapon, placeIn, scatter, type Scene, type Spot } from "./weapon";

interface Pellet extends Spot {
  /** Radius of the hole it makes. */
  hole: number;
}

/** The gun comes in from below, and fires twice. */
interface Plan {
  muzzle: Spot;
  angle: number;
  shots: Pellet[][];
}

const PELLETS = 11;
/** How far around the middle of the target pellets land: to each side, and short of it or beyond it. */
const WIDE = 0.34;
const SHORT = 0.3;
const PAST = 0.42;
/** Distance of the muzzle from the middle of the circle. */
const AWAY = 0.76;
/** Size of the gun, and how much thicker it is than drawn. */
const SCALE = 0.74;
const THICK = 1.3;
/** Times it spins around, and how far it is thrown up while it does. */
const TURNS = 2;
const LIFT = 0.5;
/** Seconds of the shots, and that a pellet flies. */
const SHOTS = [0, 0.72];
const FLIGHT = 0.11;
/** When it slides in, is thrown up spinning, and is pumped. All before it fires. */
const WARNING = 2.1;
const SPINS = -1.55;
const SPUN = -0.8;
const PUMPED = -0.55;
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
    // From below, where there is room for it and it hides no text.
    const place = rng.range(0.32, 0.68) * Math.PI;
    const muzzle = { x: AWAY * maths.cos(place), y: AWAY * maths.sin(place) };
    const angle = maths.atan2(target.y - muzzle.y, target.x - muzzle.x);
    const range = maths.hypot(target.x - muzzle.x, target.y - muzzle.y);
    const shots = SHOTS.map(() =>
      Array.from({ length: PELLETS }, (_, k) => {
        // Evenly spread with some luck, as it is never a line.
        const aside = (((k + rng.next()) / PELLETS) * 2 - 1) * WIDE;
        const far = Math.max(0.15, range + rng.range(-SHORT, PAST));
        const [cos, sin] = [maths.cos(angle), maths.sin(angle)];
        return { x: muzzle.x + far * cos - aside * sin, y: muzzle.y + far * sin + aside * cos, hole: rng.range(0.065, 0.12) };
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
      { at: SPINS, sound: "spin", pan },
      { at: (SPINS + SPUN) / 2, sound: "spin", pan },
      { at: SPUN, shake: 9 },
      { at: PUMPED, sound: "pump", pan, shake: 5 },
      { at: SHOTS[0], sound: "shot", pan, shake: 30 },
      { at: SHOTS[0] + 0.3, sound: "pump", pan },
      { at: SHOTS[1], sound: "shot", pan, shake: 30 },
    ];
  },
  sounds: {
    spin: (ev) => ({ preset: "whoosh", gain: 0.3, pan: panOf(ev) }),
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
  const shade = new Graphics();
  sky.addChild(shade);
  const glow = makeLights(pixi, sky, dark);
  const flash = new Graphics();
  const gun = new Container();
  const slide = new Graphics();
  const barrel = new Graphics();
  const G = R * SCALE;
  drawGun(gun, slide, new Graphics(), barrel, new Graphics(), G);
  gun.pivot.set(GRIP.x * G, GRIP.y * G);
  const shells = new Graphics();
  sky.addChild(gun, shells, flash);
  const sparks = makeLights(pixi, sky, dark);

  return (plan: Plan | null, time: number) => {
    glow.clear();
    sparks.clear();
    flash.clear();
    shells.clear();
    shade.clear();
    gun.visible = plan !== null && time > -WARNING && time < LEAVE + 0.6;
    if (!plan || !gun.visible) return;
    const { angle, shots } = plan;
    const [mx, my] = [plan.muzzle.x * R, plan.muzzle.y * R];
    const [cos, sin] = [maths.cos(angle), maths.sin(angle)];

    // In, kicked back by each shot, and out again.
    let back = 2.6 * R * (1 - easeOut((time + WARNING) / (SPINS + WARNING + 0.1))) + 2.6 * R * smooth((time - LEAVE) / 0.5);
    let kick = 0;
    let pumped = maths.sin(Math.PI * ramp(time, PUMPED, PUMPED + 0.3)) + maths.sin(Math.PI * ramp(time, SHOTS[0] + 0.3, SHOTS[0] + 0.58));
    for (const shot of SHOTS) if (time >= shot) kick += maths.exp(-(time - shot) * 9) * Math.min(1, (time - shot) / 0.02);
    back += R * 0.16 * kick;
    pumped = Math.max(0, pumped);
    // It lies on its side, and the right way up whichever way it points.
    const up = cos < 0 ? -1 : 1;
    const spun = (1 - smooth(ramp(time, SPINS, SPUN))) * Math.PI * 2 * TURNS;
    const lift = LIFT * R * maths.sin(Math.PI * ramp(time, SPINS, SPUN));
    // It turns around the hand that holds it, and ends with its muzzle where it should be.
    gun.position.set(mx + (GRIP.x * cos - up * THICK * GRIP.y * sin) * G - back * cos, my + (GRIP.x * sin + up * THICK * GRIP.y * cos) * G - back * sin - lift);
    gun.rotation = angle - up * (0.17 * kick + spun);
    gun.scale.set(1, up * THICK);
    slide.x = -G * 0.16 * pumped;
    drawDusk(shade, R, smooth(ramp(time, SPINS, PUMPED)) * (1 - smooth(ramp(time, SHOTS[1], LEAVE))), dark);
    // Once pumped it glows from inside, with fire licking out of the muzzle, and it stays hot after each shot.
    const primed = time < 0 ? ramp(time, PUMPED + 0.15, -0.05) : 0;
    drawBarrel(barrel, G, SHOTS.reduce((heat, shot) => Math.max(heat, time < shot ? 0 : 1 - ramp(time, shot + 0.1, shot + 1.1)), primed));
    if (primed > 0) {
      glow.add({ x: mx, y: my, size: R * 1.3 * primed, color: 0xff6a1f, alpha: 0.8 * primed });
      for (let k = 0; k < 26; k++) {
        const t = (time * (2.5 + scatter(k, 40)) + scatter(k, 41) + 9) % 1;
        const [far, aside] = [R * 0.38 * t * primed, R * 0.16 * (scatter(k, 42) - 0.5) * (1 - 0.6 * t)];
        sparks.add({ x: mx + cos * far - sin * aside, y: my + sin * far + cos * aside, size: R * 0.17 * (1 - 0.7 * t) * primed, stretch: 1.7, angle, color: t < 0.3 ? 0xffe58a : t < 0.6 ? 0xffa02e : 0xff4a1c, alpha: 0.9 * (1 - t) });
      }
    }

    shots.forEach((pellets, k) => {
      const age = time - SHOTS[k];
      if (age < 0) return;
      // The flash is a star that is gone in a moment, on a glow that lasts a little longer.
      const star = 1 - ramp(age, 0.03, 0.17);
      glow.add({ x: mx + cos * R * 0.1, y: my + sin * R * 0.1, size: R * 2.6, color: 0xff7a24, alpha: 0.85 * (1 - ramp(age, 0, 0.35)) });
      if (star > 0) {
        for (const [size, color] of [[1, 0xff6a1f], [0.72, 0xffb52e], [0.42, 0xffeeaa]]) drawStar(flash, mx, my, angle, R * 0.62 * size * (0.6 + 0.4 * star), color);
      }
      // A ring of force spreads over the whole circle, and sparks spray out of the muzzle.
      const wave = ramp(age, 0, 0.5);
      if (wave < 1) flash.circle(mx, my, R * 2.2 * easeOut(wave)).stroke({ width: 24 * (1 - wave), color: 0xffa02e, alpha: 0.6 * (1 - wave) });
      drawSparks(sparks, { x: mx, y: my, r: 8 }, age, { count: 60, life: 0.8, speed: R * 7, colors: [0xffe58a, 0xffa02e, 0xff5a1c], angle, spread: 0.8, salt: 300 + k, fall: 700 });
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
          sparks.add({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, size: 60, stretch: Math.max(1, (length * 1.5) / 60), angle: way, color: 0xffa02e, alpha: 1 });
          sparks.add({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, size: 18, stretch: Math.max(1, (length * 1.4) / 18), angle: way, color: 0xfff0b8, alpha: 1 });
        }
        const since = age - FLIGHT;
        if (since < 0) return;
        sparks.add({ x: tx, y: ty, size: R * pellet.hole * 6 * easeOut(since / 0.06), color: 0xff8a2b, alpha: 0.9 * (1 - ramp(since, 0.04, 0.4)) });
        drawSparks(sparks, { x: tx, y: ty, r: 6 }, since, { count: 10, life: 0.7, speed: R * 2.6, colors: [0xffd45e, 0xff8a2b], angle: way, spread: 1.3, salt: k * 20 + i });
      });
      drawShell(shells, age - 0.36, mx, my, cos, sin, up, G);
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

/** Where the hand holds it. */
const GRIP = { x: -1.16, y: 0.12 };
const INKED = { width: 8, color: INK, join: "round" as const };
const [STEEL, LIGHT, GOLD, RED] = [0x2f3543, 0x8893aa, 0xf2b33d, 0xb3261c];

/** Two barrels side by side under a shield with slits, which show how hot (0 to 1) it is inside. */
function drawBarrel(g: Shape, R: number, heat: number): void {
  const u = R / 100;
  g.clear();
  g.roundRect(-92 * u, -12 * u, 92 * u, 9.5 * u, 3 * u).fill({ color: STEEL }).stroke(INKED);
  g.roundRect(-92 * u, -3.5 * u, 92 * u, 9.5 * u, 3 * u).fill({ color: STEEL }).stroke(INKED);
  g.roundRect(-88 * u, -10 * u, 66 * u, 2.2 * u, 1.1 * u).fill({ color: LIGHT });
  for (let k = 0; k < 6; k++) g.roundRect((-33 + 4.6 * k) * u, -9.6 * u, 2.4 * u, 12.6 * u, 1.2 * u);
  g.fill({ color: mix(0x12141c, 0xffa02e, heat) });
  // Bands of gold, and a brake on the muzzle.
  for (const x of [-60, -38]) g.roundRect(x * u, -13.4 * u, 3.4 * u, 20.8 * u, 1.2 * u).fill({ color: GOLD }).stroke({ ...INKED, width: 5 });
  g.poly([-7, -14.5, 1, -16, 1, 10, -7, 8.5].map((p) => p * u)).fill({ color: mix(0x4a5368, 0xff6a24, 0.8 * heat) }).stroke(INKED);
}

/** Points to the right with its muzzle at 0, 0. The parts that move or heat up are shapes of their own. */
function drawGun(gun: InstanceType<Scene["pixi"]["Container"]>, slide: Shape, below: Shape, barrel: Shape, above: Shape, R: number): void {
  const u = R / 100;
  const shape = (g: Shape, ...points: number[]) => g.poly(points.map((p) => p * u));
  // The tube below, and the part you pump with.
  below.roundRect(-90 * u, 6 * u, 74 * u, 7 * u, 3 * u).fill({ color: STEEL }).stroke(INKED);
  shape(slide, -70, 3, -40, 3, -37, 7, -40, 17, -67, 17, -72, 12).fill({ color: RED }).stroke(INKED);
  for (let k = 0; k < 5; k++) slide.roundRect((-65 + 5 * k) * u, 6 * u, 2 * u, 8 * u, u);
  slide.fill({ color: 0x5c0f10 });
  // Stock with a flame painted on it, grip, trigger, and the block that holds it all together.
  shape(above, -124, -9, -150, -4, -204, 0, -210, 6, -208, 33, -198, 35, -160, 19, -140, 15, -124, 13).fill({ color: STEEL }).stroke(INKED);
  shape(above, -200, 6, -188, 5, -164, 0, -176, 7, -152, 3, -170, 11, -158, 11, -180, 20, -200, 28).fill({ color: RED });
  shape(above, -200, 12, -184, 10, -174, 9, -184, 14, -200, 22).fill({ color: GOLD });
  shape(above, -128, 10, -114, 10, -122, 34, -136, 32).fill({ color: RED }).stroke(INKED);
  above.ellipse(-105 * u, 16 * u, 9 * u, 7 * u).stroke(INKED);
  shape(above, -130, -13, -90, -15, -84, -10, -84, 13, -128, 14).fill({ color: 0x434c60 }).stroke(INKED);
  shape(above, -126, -10, -91, -12, -88, -9.5, -126, -7).fill({ color: LIGHT });
  // A skull on its side.
  above.circle(-107 * u, 0, 6.2 * u).roundRect(-110.5 * u, 3 * u, 7 * u, 6 * u, 1.4 * u).fill({ color: GOLD });
  above.circle(-109.4 * u, 0.3 * u, 1.7 * u).circle(-104.6 * u, 0.3 * u, 1.7 * u).fill({ color: INK });
  for (const x of [-108.6, -107, -105.4]) above.rect((x - 0.35) * u, 5 * u, 0.7 * u, 4 * u);
  above.fill({ color: INK });
  // A sight, open to both sides.
  for (const x of [-124, -92]) shape(above, x, -14, x + 5, -14, x + 4, -20, x + 1, -20).fill({ color: GOLD }).stroke({ ...INKED, width: 5 });
  gun.addChild(below, slide, barrel, above);
}
