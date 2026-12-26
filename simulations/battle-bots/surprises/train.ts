import { maths } from "@reels/core";
import { CHALK, clamp, easeOut, FONT, ramp, type Shape } from "@reels/drawing";
import { ARENA, PICTURE, RADIUS } from "../arena";
import { standing, strike, type Bot } from "../fight";
import { bar, css, gunmetal, plate, shades } from "../steel";
import { defineSurprise, due, tell } from "./surprise";

const COLOR = 0xffb04a;
const RED = 0xff3b2e;
const SPEED = 2300;
/** Seconds the crossing rings before the train arrives, and when it blows its horn. */
const WARNING = 2;
const HORN = 1.15;
/** Half of its height, from the middle to the rails. */
const HALF = 125;
const ENGINE = 680;
const WAGON = 540;
const WAGONS = 4;
const LENGTH = ENGINE + WAGONS * WAGON;
/** What a hit takes, as a share of full health, and how fast whoever is in the way is shoved aside. */
const HIT = { share: 0.22, push: 700, aside: 1500 };
/** Driving wheels along the engine, seen from its middle. */
const WHEELS = [-150, -40, 70];
const WHEEL = 48;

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
    const smoke = Array.from({ length: 30 }, () =>
      picture(200, 200, (pen) => {
        const soft = pen.createRadialGradient(0, 0, 10, 0, 0, 100);
        for (const [at, alpha] of [[0, 0.75], [0.5, 0.45], [1, 0]]) soft.addColorStop(at, `rgba(116,122,136,${alpha})`);
        bar(pen, -100, -100, 200, 200, soft, 100);
      }),
    );
    const wagons = Array.from({ length: WAGONS }, (_, i) => picture(WAGON, 320, (pen) => paintWagon(pen, i)));
    const engine = picture(ENGINE + 60, 340, paintEngine);
    // One that comes from the right looks the other way, but its writing must not.
    const words = picture(420, 130, (pen) => {
      pen.font = `800 122px ${FONT}`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillStyle = css(CHALK, 0.92);
      pen.fillText("SORRY", 0, 6);
    });
    const wheels = WHEELS.map(() => picture(2 * WHEEL + 8, 2 * WHEEL + 8, paintWheel));
    const rod: Shape = new pixi.Graphics();
    layer.addChild(signals, ...smoke, ...wagons, words, engine, ...wheels, rod);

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
        signals.rect(x - 5, y, 10, (HALF * 2 + 70) * up).fill(0x3a3e47);
        signals.roundRect(x - 78, y - 36, 156, 72, 36).fill(0x101114).stroke({ color: 0x4b505b, width: 5 });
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
      const pin = (x: number) => [at + own.way * x + maths.cos(crank) * 27, bottom - WHEEL + maths.sin(crank) * 27] as const;
      rod.clear().moveTo(...pin(WHEELS[0])).lineTo(...pin(WHEELS[2])).stroke({ color: 0xc3c8d1, width: 11, cap: "round" });
      wagons.forEach((wagon, i) => face(wagon, along(front - ENGINE - WAGON * (i + 0.5)), own.y + 3 * maths.sin(time * 74 + i + 1)));
      words.position.set(wagons[WAGONS - 1].x, wagons[WAGONS - 1].y - 22);

      // Long enough to cross the picture, also while the train is still far away.
      const reach = 1500 - Math.min(0, front);
      const lamp = { x: along(front - 52), y: own.y - 92 };
      const near = clamp(1 + front / (SPEED * 0.9));
      const passing = 1 - ramp(front, PICTURE.right * 1.1, PICTURE.right * 1.8);
      if (passing > 0 && near > 0) {
        const far = (length: number, spread: number) => [lamp.x + own.way * length, lamp.y + spread];
        for (const [spread, alpha] of [[330, 0.1], [210, 0.13], [110, 0.18]]) {
          shine.poly([lamp.x, lamp.y - 16, ...far(reach, -spread), ...far(reach, spread + 60), lamp.x, lamp.y + 16]).fill({ color: 0xffe3ad, alpha: alpha * near * passing });
        }
        lights.add({ ...lamp, size: 620 * near, color: 0xffd58c, alpha: passing });
      }

      const chimney = front - 110;
      smoke.forEach((puff, i) => {
        // Every puff stays where it was let out, and grows and fades there.
        const age = i * 0.034 + (time % 0.034);
        const far = chimney - age * SPEED * 0.94;
        puff.visible = front > 0 && far > -200 && far < PICTURE.right + 200;
        puff.position.set(along(far), own.y - 175 - 150 * easeOut(age) + 12 * maths.sin(Math.floor(time / 0.034) - i));
        puff.scale.set((0.35 + 0.95 * easeOut(age)) / 2);
        puff.alpha = 0.8 * (1 - clamp(age / 1.02));
      });
      if (front > 0) {
        lights.add({ x: along(chimney), y: own.y - 170, size: 260, color: COLOR, alpha: 0.7 });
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

function paintWheel(pen: Pen): void {
  const disc = (radius: number, fill: string | CanvasGradient) => {
    pen.beginPath();
    pen.arc(0, 0, radius, 0, 2 * Math.PI);
    pen.fillStyle = fill;
    pen.fill();
  };
  disc(WHEEL, "#c3c8d1");
  disc(WHEEL - 5, "#17181c");
  for (let i = 0; i < 5; i++) {
    pen.rotate(Math.PI / 5);
    bar(pen, -WHEEL + 6, -4, 2 * WHEEL - 12, 8, css(RED), 0);
  }
  disc(15, "#8d929c");
  disc(7, "#17181c");
}

/** A steam engine that looks to the right, with the teeth of a shark. Its wheels come on top. */
function paintEngine(pen: Pen): void {
  const back = -ENGINE / 2;
  const rail = HALF;
  // Frame, with a red beam along it.
  bar(pen, back + 6, 34, ENGINE - 90, 40, gunmetal(pen, 34, 74), 6);
  bar(pen, back + 6, 40, ENGINE - 90, 11, css(RED), 3);
  for (const [x, radius] of [[back + 62, 32], [180, 29], [246, 29]]) {
    pen.beginPath();
    pen.arc(x, rail - radius, radius, 0, 2 * Math.PI);
    pen.fillStyle = "#0b0c0e";
    pen.fill();
    pen.lineWidth = 6;
    pen.strokeStyle = "#9aa0ab";
    pen.stroke();
  }
  // Chimney and domes.
  plate(pen, [[214, -84], [204, -150], [258, -150], [248, -84]], shades(pen, -150, -84, ["#565b66", "#1b1c20"]));
  bar(pen, 196, -164, 70, 20, shades(pen, -164, -144, ["#c3c8d1", "#4a4e57"]), 6);
  for (const x of [-60, 80]) bar(pen, x, -116, 62, 50, shades(pen, -116, -70, ["#ffcf7a", "#a8661c", "#4a2a0a"]), 24);
  // Boiler.
  bar(pen, -160, -88, 460, 126, shades(pen, -88, 38, ["#5a5f6b", "#a6adba", "#3a3e47", "#17181c", "#0c0d0f"]), 26);
  for (const x of [-96, -10, 76, 150]) bar(pen, x, -88, 9, 126, shades(pen, -88, 38, ["#e6e9ef", "#8d929c", "#2b2d33"]), 2);
  // Teeth.
  pen.beginPath();
  pen.moveTo(304, -22);
  pen.quadraticCurveTo(230, -34, 172, 8);
  pen.quadraticCurveTo(236, 34, 304, 22);
  pen.closePath();
  pen.fillStyle = "#7a120c";
  pen.fill();
  pen.save();
  pen.clip();
  for (let i = 0; i < 7; i++) {
    const x = 184 + i * 19;
    const [upper, lower] = [-4 - i * 3.6, 12 + i * 2.6];
    plate(pen, [[x - 11, upper - 14], [x + 11, upper - 14], [x, upper + 15]], "#f2f1ee");
    plate(pen, [[x - 1, lower + 13], [x + 21, lower + 13], [x + 10, lower - 12]], "#d8dae0");
  }
  pen.restore();
  pen.lineWidth = 5;
  pen.strokeStyle = "#08090a";
  pen.stroke();
  // An eye like those of the bots.
  plate(pen, [[186, -44], [252, -66], [246, -36], [204, -30]], "#08090a");
  plate(pen, [[196, -43], [244, -58], [240, -39], [208, -34]], css(COLOR));
  // Cab with a lit window.
  bar(pen, back + 14, -134, 186, 176, shades(pen, -134, 42, ["#4a4e57", "#24262b", "#101114"]), 10);
  bar(pen, back, -154, 214, 26, shades(pen, -154, -128, ["#c3c8d1", "#4a4e57"]), 10);
  bar(pen, back + 44, -108, 116, 74, "#08090a", 10);
  bar(pen, back + 51, -101, 102, 60, shades(pen, -101, -41, ["#ffe08a", "#ff9a2e", "#c2410c"]), 6);
  bar(pen, back + 98, -101, 8, 60, "#08090a", 0);
  bar(pen, back + 14, -14, 186, 12, css(RED), 2);
  // Lamp and cowcatcher.
  bar(pen, 262, -112, 48, 42, gunmetal(pen, -112, -70), 8);
  bar(pen, 294, -106, 18, 30, "#fff0c2", 6);
  plate(pen, [[262, 46], [300, 46], [ENGINE / 2 + 18, rail - 2], [262, rail - 2]], shades(pen, 46, rail, ["#f4f6fa", "#8d929c", "#3a3d45"]));
  for (const x of [276, 294, 312]) plate(pen, [[x - 6, 52], [x, 52], [x + 16, rail - 6], [x + 4, rail - 6]], "#17181c");
}

/** The first wagons carry glowing coal, the last one is a box. */
function paintWagon(pen: Pen, index: number): void {
  const [left, right] = [-WAGON / 2 + 12, WAGON / 2 - 12];
  const box = index === WAGONS - 1;
  bar(pen, -WAGON / 2 - 4, 52, WAGON + 8, 13, "#4a4e57", 3);
  if (box) {
    bar(pen, left, -128, right - left, 180, shades(pen, -128, 52, ["#b3261b", "#8c1d14", "#4d0f0a"]), 10);
    for (let x = left + 26; x < right - 10; x += 34) bar(pen, x, -118, 4, 160, "rgba(0,0,0,.28)", 0);
    bar(pen, left - 6, -138, right - left + 12, 18, shades(pen, -138, -120, ["#c3c8d1", "#4a4e57"]), 6);
  } else {
    pen.beginPath();
    pen.moveTo(left + 20, -70);
    for (let i = 0; i <= 12; i++) pen.lineTo(left + 26 + (i * (right - left - 52)) / 12, -88 - 26 * maths.sin((i / 12) * Math.PI) - (i % 2 ? 14 : 0));
    pen.lineTo(right - 20, -70);
    pen.closePath();
    pen.fillStyle = shades(pen, -128, -70, ["#ffe08a", "#ff7a1f", "#8c2218"]);
    pen.fill();
    plate(pen, [[left, -78], [right, -78], [right - 34, 52], [left + 34, 52]], shades(pen, -78, 52, ["#7b818d", "#363940", "#121316"]));
    bar(pen, left - 6, -86, right - left + 12, 16, shades(pen, -86, -70, ["#e6e9ef", "#6a6f7a"]), 5);
    // Warning stripes.
    pen.save();
    pen.beginPath();
    pen.rect(left + 30, 14, right - left - 60, 22);
    pen.clip();
    for (let x = left - 20; x < right + 20; x += 44) plate(pen, [[x, 36], [x + 22, 14], [x + 44, 14], [x + 22, 36]], css(0xffc53d));
    pen.restore();
    for (let x = left + 44; x < right - 30; x += 62) bar(pen, x, -52, 9, 56, "rgba(0,0,0,.4)", 3);
  }
  for (const x of [left + 58, left + 122, right - 122, right - 58]) {
    pen.beginPath();
    pen.arc(x, HALF - 29, 29, 0, 2 * Math.PI);
    pen.fillStyle = "#0b0c0e";
    pen.fill();
    pen.lineWidth = 6;
    pen.strokeStyle = "#9aa0ab";
    pen.stroke();
  }
}
