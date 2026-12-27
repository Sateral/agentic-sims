import { maths, scatter } from "@reels/core";
import { clamp, easeOut, FONT, ramp, type Shape } from "@reels/drawing";
import { ARENA, PICTURE, RADIUS } from "../arena";
import { standing, strike, type Bot } from "../fight";
import { block, box, BRASS, COAL, disc, INK, IRON, ORANGE, polygon, solid, STEEL, type Tones } from "../paint";
import { defineSurprise, due, tell } from "./surprise";

const COLOR = 0xffb04a;
const RED = 0xff3b2e;
const SPEED = 2300;
/** Seconds the crossing rings before the train arrives, and when it blows its horn. */
const WARNING = 2;
const HORN = 1.15;
/** Half of its height, from the middle to the rails. */
const HALF = 140;
const ENGINE = 650;
const WAGON = 480;
const WAGONS = 4;
const LENGTH = ENGINE + WAGONS * WAGON;
/** What a hit takes, as a share of full health, and how fast whoever is in the way is shoved aside. */
const HIT = { share: 0.22, push: 700, aside: 1500 };
/** Driving wheels along the engine, seen from its middle. */
const WHEELS = [-148, -16, 116];
const WHEEL = 62;

interface Own {
  /** The height of the rails' middle, and 1 for a train that comes from the left. */
  y: number;
  way: number;
  /** Who was run over already. */
  hit: Bot[];
}

/** How far the nose is from the edge it comes in at. */
const nose = (time: number) => (time - WARNING) * SPEED;

/** A crossing rings, and a whole train goes through the arena as if it was not there. */
export const train = defineSurprise<Own>({
  id: "train",
  name: "A train",
  news: "Train???",
  color: COLOR,
  seconds: WARNING + (LENGTH + PICTURE.right) / SPEED + 0.1,

  start({ rng }) {
    // There is always room for a bot on both sides.
    const room = HALF + 2 * RADIUS + 20;
    return { y: rng.range(ARENA.top + room, ARENA.bottom - room), way: rng.sign(), hit: [] };
  },

  act({ fight, visit, dt }) {
    const { time, own } = visit;
    const along = (far: number) => (own.way > 0 ? far : PICTURE.right - far);
    if (time < WARNING + 0.6 && due(time, dt, 0, 0.26)) tell(fight, visit, "bell", { x: along(120), y: own.y });
    if (due(time, dt, HORN)) tell(fight, visit, "horn", { x: along(0), y: own.y });
    if (due(time, dt, WARNING)) tell(fight, visit, "pass", { x: along(0), y: own.y }, { shake: 16 });
    const front = nose(time);
    if (front < 0) return;
    const back = front - LENGTH;
    if (back < PICTURE.right) for (const bot of standing(fight)) shove(bot);
    fight.bullets = fight.bullets.filter((bullet) => {
      const far = along(bullet.x);
      const stopped = far < front && far > back && Math.abs(bullet.y - own.y) < HALF;
      if (stopped && !fight.winner) fight.emit("miss", { x: bullet.x, y: bullet.y, color: COLOR });
      return !stopped;
    });

    function shove(bot: Bot): void {
      const far = along(bot.x);
      const side = bot.y < own.y ? -1 : 1;
      const inside = HALF + RADIUS - Math.abs(bot.y - own.y);
      if (inside <= 0 || far - RADIUS > front || far + RADIUS < back) return;
      if (!own.hit.includes(bot)) {
        own.hit.push(bot);
        const at = { x: along(front), y: bot.y };
        strike(fight, visit, bot, { ...at, damage: fight.health * HIT.share, push: HIT.push, angle: own.way > 0 ? 0 : Math.PI });
        tell(fight, visit, "crash", at, { sparks: 40, ring: 260, shake: 24 });
      }
      // The nose takes it along while it slips off to the side.
      if (far > front - RADIUS) bot.x = along(front + RADIUS * 0.6);
      bot.y += side * Math.min(inside, HIT.aside * dt);
      bot.vy = side * Math.max(HIT.push, Math.abs(bot.vy));
    }
  },

  spotlight: ({ time }) => ramp(time, 0.2, 1) * (1 - ramp(time, WARNING, WARNING + 0.4)),

  view({ pixi, ground, layer, shine, lights, picture }) {
    const rails: Shape = new pixi.Graphics();
    ground.addChild(rails);
    const signals: Shape = new pixi.Graphics();
    const smoke: Shape = new pixi.Graphics();
    const wagons = Array.from({ length: WAGONS }, (_, i) => picture(WAGON + 20, 340, (pen) => paintWagon(pen, i)));
    const engine = picture(ENGINE + 100, 420, paintEngine);
    // One that comes from the right looks the other way, but its writing must not.
    const words = picture(420, 140, (pen) => {
      pen.font = `800 112px ${FONT}`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillStyle = "#fff3df";
      pen.fillText("SORRY", 0, 6);
    });
    const wheels = WHEELS.map(() => picture(2 * WHEEL + 20, 2 * WHEEL + 20, paintWheel));
    const rod: Shape = new pixi.Graphics();
    ground.addChild(smoke);
    layer.addChild(signals, ...wagons, words, engine, ...wheels, rod);

    return ({ time, own }) => {
      const along = (far: number) => (own.way > 0 ? far : PICTURE.right - far);
      const front = nose(time);
      const bottom = own.y + HALF;
      const leaving = 1 - ramp(front - LENGTH, PICTURE.right * 0.6, PICTURE.right);

      // Rails run in from the side the train will come from.
      const laid = PICTURE.right * easeOut(time / 0.5);
      rails.clear();
      rails.alpha = leaving;
      for (let far = 20; far < laid; far += 54) rails.rect(along(far) - 9, bottom - 3, 18, 22).fill(0x2a2320);
      rails.moveTo(along(0), bottom).lineTo(along(laid), bottom).stroke({ color: 0x8c93a0, width: 7 });

      signals.clear();
      signals.alpha = leaving;
      for (const x of [ARENA.left + 92, ARENA.right - 92]) {
        const y = own.y - HALF - 74;
        const up = easeOut(time / 0.3);
        signals.rect(x - 5, y, 10, (HALF * 2 + 70) * up).fill(0x596274);
        signals.roundRect(x - 78, y - 36, 156, 72, 36).fill(0x2f3542).stroke({ color: 0x07080b, width: 6 });
        for (const side of [-1, 1]) {
          // One lamp comes on as the other goes out.
          const lit = clamp(0.5 + side * 1.4 * maths.sin((time * 2 * Math.PI) / 0.52));
          signals.circle(x + side * 36, y, 25).fill(0x3a0f0c).circle(x + side * 36, y, 25).fill({ color: RED, alpha: lit });
          lights.add({ x: x + side * 36, y, size: 230, color: RED, alpha: 0.75 * lit * leaving });
        }
      }

      const at = along(front - ENGINE / 2);
      const face = (sprite: typeof engine, x: number, y: number) => {
        sprite.position.set(x, y);
        sprite.scale.x = own.way * Math.abs(sprite.scale.x);
      };
      // It rattles.
      const jolt = 3 * maths.sin(time * 74);
      face(engine, at, own.y + jolt);
      wheels.forEach((wheel, i) => {
        wheel.position.set(at + own.way * WHEELS[i], bottom - WHEEL);
        wheel.rotation = (own.way * front) / WHEEL;
      });
      const crank = (own.way * front) / WHEEL;
      const pin = (x: number) => [at + own.way * x + maths.cos(crank) * 34, bottom - WHEEL + maths.sin(crank) * 34] as const;
      rod.clear().moveTo(...pin(WHEELS[0])).lineTo(...pin(WHEELS[2])).stroke({ color: INK, width: 26, cap: "round" }).moveTo(...pin(WHEELS[0])).lineTo(...pin(WHEELS[2])).stroke({ color: STEEL.light, width: 14, cap: "round" });
      wagons.forEach((wagon, i) => face(wagon, along(front - ENGINE - WAGON * (i + 0.5)), own.y + 3 * maths.sin(time * 74 + i + 1)));
      words.position.set(wagons[WAGONS - 1].x, wagons[WAGONS - 1].y - 26);

      // Long enough to cross the picture, also while the train is still far away.
      const reach = 1500 - Math.min(0, front);
      const lamp = { x: along(front - 22), y: own.y - 116 };
      const near = clamp(1 + front / (SPEED * 0.9));
      const passing = 1 - ramp(front, PICTURE.right * 1.1, PICTURE.right * 1.8);
      if (passing > 0 && near > 0) {
        const far = (length: number, spread: number) => [lamp.x + own.way * length, lamp.y + spread];
        for (const [spread, alpha] of [[300, 0.13], [150, 0.2]]) {
          shine.poly([lamp.x, lamp.y - 16, ...far(reach, -spread), ...far(reach, spread + 60), lamp.x, lamp.y + 16]).fill({ color: 0xffe3ad, alpha: alpha * near * passing });
        }
        lights.add({ ...lamp, size: 420 * near, color: 0xffd58c, alpha: 0.8 * passing });
      }

      smoke.clear();
      if (front > 0) {
        const chimney = front - 118;
        const puffs = Array.from({ length: 34 }, (_, i) => {
          // Every puff stays where it was let out, swells there and shrinks away.
          const age = i * 0.03 + (time % 0.03);
          const luck = scatter(Math.floor(time / 0.03) - i, 3);
          return { x: along(chimney - age * SPEED), y: own.y - 222 - 80 * easeOut(age) - 34 * luck, r: (36 + 44 * luck) * easeOut(age * 9) * (1 - clamp(age)) };
        });
        for (const [color, up] of [[0x3a4150, 0], [0x596274, 0.24]]) {
          for (const { x, y, r } of puffs) if (r > 14) smoke.circle(x - up * r * 0.5, y - up * r, r * (1 - up)).fill(color);
        }
        for (let far = front - 60; far > front - LENGTH; far -= 135) {
          if (far > -60 && far < PICTURE.right + 60) lights.add({ x: along(far) - own.way * 30, y: bottom - 4, size: 44, stretch: 4.5, color: COLOR, alpha: 0.55 + 0.35 * maths.sin(time * 90 + far) });
        }
      }
    };
  },

  sounds: {
    bell: (_, i) => ({ preset: "chime", note: i % 2 ? 83 : 86, gain: 0.5 }),
    horn: () => [51, 56, 59, 63].map((note) => ({ preset: "honk", note, seconds: 0.9, gain: 0.55, reverb: 0.25 })),
    pass: () => [
      { preset: "boom", gain: 0.8 },
      { preset: "crackle", seconds: 1.7, gain: 0.5 },
      ...Array.from({ length: 15 }, (_, i) => ({ preset: "kick" as const, gain: 0.5, delay: 0.05 + Math.floor(i / 2) * 0.235 + (i % 2) * 0.08 })),
    ],
    crash: () => [{ preset: "boom", gain: 0.7 }, { preset: "shatter", gain: 0.5 }],
  },
});

type Pen = CanvasRenderingContext2D;

/** A solid wheel with a rim, a few thick spokes and the weight that balances the rod. */
function paintWheel(pen: Pen): void {
  solid(pen, disc(0, 0, WHEEL), STEEL, { ink: 7 });
  solid(pen, disc(0, 0, WHEEL - 9), COAL, { ink: 0 });
  for (let i = 0; i < 3; i++) {
    solid(pen, box(-WHEEL + 9, -7, 2 * WHEEL - 18, 14, 0), ORANGE, { ink: 0 });
    pen.rotate(Math.PI / 3);
  }
  pen.rotate(Math.PI);
  const weight = new Path2D();
  weight.arc(0, 0, WHEEL - 9, Math.PI * 0.72, Math.PI * 1.28);
  weight.closePath();
  solid(pen, weight, ORANGE, { ink: 0 });
  solid(pen, disc(0, 0, 17), STEEL, { ink: 5 });
}

/** Small wheels that only roll along. */
function smallWheel(pen: Pen, x: number, radius: number): void {
  solid(pen, disc(x, HALF - radius, radius), STEEL);
  solid(pen, disc(x, HALF - radius, radius - 8), COAL, { ink: 0 });
  solid(pen, disc(x, HALF - radius, 8), STEEL, { ink: 0 });
}

/** A short, heavy steam engine that looks to the right. The driving wheels come on top. */
function paintEngine(pen: Pen): void {
  const back = -ENGINE / 2;
  const front = ENGINE / 2;
  // Under the boiler.
  block(pen, back + 20, 40, ENGINE - 70, 44, COAL, { lit: 0 });
  smallWheel(pen, back + 52, 34);
  smallWheel(pen, 214, 34);
  // The plough.
  solid(pen, polygon([246, 52], [front - 34, 52], [front + 28, HALF - 4], [246, HALF - 4]), ORANGE, {
    light: polygon([246, 52], [front, 52], [front, 64], [246, 64]),
    shade: polygon([246, 108], [front + 40, 108], [front + 40, HALF], [246, HALF]),
  });
  for (const x of [262, 284, 306]) solid(pen, polygon([x, 72], [x + 8, 72], [x + 8 + (x - 246) * 0.5, HALF - 14], [x + (x - 246) * 0.4, HALF - 14]), COAL, { ink: 0 });
  // Chimney, wide at the top, and the dome.
  solid(pen, polygon([184, -96], [190, -142], [152, -196], [272, -196], [234, -142], [240, -96]), IRON, {
    light: polygon([140, -200], [280, -200], [280, -184], [140, -184]),
    shade: polygon([222, -200], [280, -200], [250, -90], [222, -90]),
  });
  block(pen, 142, -210, 140, 22, ORANGE, { corner: 8 });
  for (const x of [-92, 40]) block(pen, x, -142, 78, 70, BRASS, { corner: [36, 36, 0, 0], lit: 0, dark: 0.34 });
  // Boiler, with its bands, and the black front of it.
  block(pen, -180, -104, 400, 128, IRON, { corner: 0, ink: 7, lit: 0.16, dark: 0.36 });
  for (const x of [-124, 10, 142]) block(pen, x, -104, 15, 128, BRASS, { corner: 0, ink: 0, lit: 0.16, dark: 0.36 });
  block(pen, 208, -114, 82, 148, COAL, { corner: [6, 26, 26, 6], ink: 7, lit: 0.14 });
  // Lamp.
  block(pen, 254, -142, 48, 52, BRASS, { corner: 8 });
  solid(pen, box(292, -136, 18, 40, 9), { light: "", base: "#fff3cf", shade: "" });
  // Cab.
  block(pen, back + 14, -150, 158, 190, ORANGE, { corner: 4, ink: 7, lit: 0, dark: 0.3 });
  solid(pen, box(back + 42, -120, 102, 74, 10), { light: "#fff3cf", base: "#ffd977", shade: "" }, { light: polygon([back + 90, -120], [back + 126, -120], [back + 82, -46], [back + 46, -46]) });
  block(pen, back - 8, -176, 206, 32, IRON, { corner: [16, 16, 4, 4], ink: 7, lit: 0.3 });
  // The running board, which covers the tops of the wheels.
  block(pen, back + 14, 22, 548, 24, ORANGE, { corner: 4, lit: 0.34, dark: 0 });
  // The cylinder that drives it.
  block(pen, 160, 48, 92, 52, IRON, { corner: 10 });
}

/** The first wagons carry coal, the last one is a box. */
function paintWagon(pen: Pen, index: number): void {
  const [left, right] = [-WAGON / 2 + 14, WAGON / 2 - 14];
  block(pen, -WAGON / 2 - 6, 66, WAGON + 12, 16, COAL, { corner: 0, lit: 0 });
  for (const x of [left + 56, left + 128, right - 128, right - 56]) smallWheel(pen, x, 33);
  if (index === WAGONS - 1) {
    block(pen, left, -128, right - left, 196, ORANGE, { corner: 4, ink: 7, lit: 0, dark: 0.22 });
    block(pen, left - 8, -146, right - left + 16, 26, IRON, { corner: 6, ink: 7, lit: 0.3 });
    return;
  }
  const lump = (x: number, y: number, radius: number, tones: Tones) => {
    const sides = Array.from({ length: 7 }, (_, i) => {
      const angle = (i * 2 * Math.PI) / 7 + x;
      return [x + radius * maths.cos(angle), y + radius * maths.sin(angle)] as [number, number];
    });
    solid(pen, polygon(...sides), tones, { ink: 5, light: polygon([x - radius, y - radius], [x + radius, y - radius], [x - radius * 0.4, y]) });
  };
  for (let i = 0; i < 9; i++) lump(left + 42 + i * 46, -78 - 24 * maths.sin((i / 8) * Math.PI) - 12 * scatter(i, index), 34 + 8 * scatter(i, index + 5), COAL);
  const tub = polygon([left, -74], [right, -74], [right - 36, 68], [left + 36, 68]);
  solid(pen, tub, IRON, { ink: 7, shade: box(left, 22, right - left, 60, 0) });
  for (let i = 0; i < 4; i++) block(pen, left + 72 + i * 92, -60, 16, 128, { ...IRON, base: IRON.shade }, { corner: 0, ink: 0, lit: 0, dark: 0 });
  block(pen, left - 8, -84, right - left + 16, 24, ORANGE, { corner: 5, ink: 7, lit: 0.34 });
}
