import { maths, scatter } from "@reels/core";
import { clamp, easeOut, mix, ramp, smooth, type Shape } from "@reels/drawing";
import { angleTo, ARENA, distance, push, type Point } from "../arena";
import { standing, strike, type Bot } from "../fight";
import { defineSurprise, due, tell } from "./surprise";

const COLOR = 0xffe9c4;
const LIGHTS = [0xff3d81, 0xffb52e, 0x35e0a1, 0x3fa9ff, 0xb46bff];
/** Seconds until everybody is in place, until the chain breaks, and until the ball lands. */
const PLACES = 0.7;
const SNAP = 4;
const LAND = 4.35;
const GONE = 5.2;
/** The circle they dance in. */
const RING = { x: (ARENA.left + ARENA.right) / 2, y: 1090, radius: 285 };
const BALL = { x: RING.x, y: 640, radius: 118 };
const HIT = { share: 0.24, push: 900, others: 1200 };
/** Squares of the dance floor. */
const TILE = 140;

interface Own {
  /** Who dances, in order, and where each one came from. */
  dancers: (Point & { bot: Bot; angle: number })[];
  /** Whom the ball will land on. */
  victim: Bot;
  way: number;
  /** The beat of the music it came on, and half beats played since. */
  from: number;
  played: number;
}

/** A mirror ball comes down and everybody stops fighting to dance. Then its chain breaks. */
export const disco = defineSurprise<Own>({
  id: "disco",
  name: "A disco break",
  news: "Disco???",
  color: COLOR,
  seconds: GONE,

  start(fight) {
    const dancers = standing(fight).map((bot) => ({ bot, x: bot.x, y: bot.y, angle: bot.angle }));
    // Everybody takes the place that is next on the way round, so that no paths cross.
    dancers.sort((a, b) => angleTo(RING, a) - angleTo(RING, b));
    return { dancers, victim: fight.rng.pick(dancers).bot, way: fight.rng.sign(), from: Math.floor(fight.beat), played: 0 };
  },

  act({ fight, visit, dt }) {
    const { time, own } = visit;
    if (due(time, dt, 0)) {
      fight.truce = true;
      tell(fight, visit, "drop", BALL);
    }
    if (time < LAND) {
      // One step on every beat of the music.
      const beat = fight.beat - own.from;
      const step = Math.floor(beat) + easeOut((beat % 1) * 1.8);
      const start = angleTo(RING, own.dancers[0]);
      own.dancers.forEach(({ bot, x, y, angle }, i) => {
        const place = start + (i * 2 * Math.PI) / own.dancers.length + own.way * step * (Math.PI / 8);
        const there = smooth(time / PLACES);
        const hop = 44 * maths.sin(Math.PI * (beat % 1)) * there;
        bot.x = x + (RING.x + RING.radius * maths.cos(place) - x) * there;
        bot.y = y + (RING.y + RING.radius * maths.sin(place) - y) * there - hop;
        bot.vx = bot.vy = 0;
        bot.angle = angle + (place + step * (Math.PI / 2) - angle) * there;
        bot.look = Math.floor(beat) % 2 ? 0 : Math.PI;
      });
    }
    if (time < SNAP && (fight.beat - own.from) * 2 > own.played + 1) {
      own.played++;
      tell(fight, visit, "groove", RING);
    }
    if (due(time, dt, SNAP)) tell(fight, visit, "snap", BALL);
    if (!due(time, dt, LAND)) return;
    fight.truce = false;
    const { victim } = own;
    const at = { x: victim.x, y: victim.y };
    tell(fight, visit, "crash", at, { ring: 460, sparks: 110, shake: 28 });
    for (const { bot } of own.dancers) if (bot !== victim && distance(at, bot) > 0) push(bot, angleTo(at, bot), HIT.others);
    strike(fight, visit, victim, { ...at, damage: fight.health * HIT.share, push: HIT.push, angle: fight.rng.range(0, 2 * Math.PI) });
  },

  view({ pixi, ground, layer, shine, lights }) {
    const floor: Shape = new pixi.Graphics();
    floor.blendMode = "add";
    ground.addChild(floor);
    const ball: Shape = new pixi.Graphics();
    layer.addChild(ball);

    return ({ time, own }, fight) => {
      const party = ramp(time, 0.35, 0.9) * (1 - ramp(time, LAND, LAND + 0.25));
      const beat = Math.floor(fight.beat);
      const fresh = smooth(ramp(fight.beat % 1, 0, 0.4));

      // The floor lights up in new colours on every beat. They fade over, they do not flash.
      floor.clear();
      for (let row = 0; row < (ARENA.bottom - ARENA.top) / TILE; row++) {
        for (let column = 0; column < (ARENA.right - ARENA.left) / TILE; column++) {
          const look = (on: number) => {
            const luck = scatter(row * 11 + column, on % 97);
            return { color: LIGHTS[Math.floor(luck * 50) % LIGHTS.length], alpha: (row + column + on) % 2 ? 0.3 : 0.07 };
          };
          const [now, last] = [look(beat), look(beat - 1)];
          floor
            .roundRect(ARENA.left + column * TILE + 5, ARENA.top + row * TILE + 5, TILE - 10, TILE - 10, 12)
            .fill({ color: mix(last.color, now.color, fresh), alpha: party * (last.alpha + (now.alpha - last.alpha) * fresh) });
        }
      }

      const falling = ramp(time, SNAP, LAND) ** 2;
      const drop = -900 * (1 - easeOut(time / 0.6)) + 26 * maths.exp(-4 * time) * maths.sin(time * 16);
      const at = {
        x: BALL.x + (own.victim.x - BALL.x) * falling,
        y: BALL.y + drop + (own.victim.y - BALL.y) * falling,
      };
      for (let k = 0; k < 10; k++) {
        // Beams from the ball, and the spots its mirrors throw on the floor.
        const angle = time * 0.55 * own.way + (k * 2 * Math.PI) / 10;
        const color = LIGHTS[k % LIGHTS.length];
        const edge = (spread: number, far = 1500) => [at.x + maths.cos(angle + spread) * far, at.y + maths.sin(angle + spread) * far];
        for (const [spread, alpha] of [[0.13, 0.1], [0.06, 0.16]]) {
          shine.poly([...edge(-spread, BALL.radius), ...edge(-spread), ...edge(spread), ...edge(spread, BALL.radius)]).fill({ color, alpha: alpha * party });
        }
      }
      for (let k = 0; k < 70; k++) {
        const angle = scatter(k, 1) * 2 * Math.PI - time * 0.4 * own.way;
        const far = 190 + 1000 * scatter(k, 2);
        lights.add({ x: at.x + maths.cos(angle) * far, y: at.y + maths.sin(angle) * far * 0.9, size: 34 + 40 * scatter(k, 3), color: LIGHTS[k % LIGHTS.length], alpha: 0.85 * party });
      }

      ball.clear();
      if (time > LAND) return pieces(ball, own.victim, time - LAND);
      const chain = time < SNAP ? at.y : BALL.y - 500 * ramp(time, SNAP, SNAP + 0.3);
      ball.moveTo(BALL.x, -40).lineTo(BALL.x, chain - BALL.radius).stroke({ color: 0x9aa0ab, width: 9 });
      drawBall(ball, at, time);
      lights.add({ ...at, size: 520, color: COLOR, alpha: 0.35 });
    };
  },

  sounds: {
    drop: () => [{ hush: SNAP + 0.5 }, { preset: "slide", note: 84, seconds: -0.5, gain: 0.5 }, { preset: "chime", note: 88, gain: 0.5, delay: 0.5 }],
    // Two bars of disco: a jumping bass, chords off the beat, a kick on every beat and a clap on every other.
    groove: (_, i) => {
      const chord = [[45, 60, 64, 69], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67]][Math.floor(i / 2) % 4];
      const off = i % 2 === 1;
      return [
        { preset: "bass", note: chord[0] + (off ? 12 : 0), gain: 0.75 },
        ...(off ? chord.slice(1).map((note) => ({ preset: "keys" as const, note: note + 12, gain: 0.32 })) : [{ preset: "kick" as const, gain: 0.8 }]),
        { preset: "hat", gain: off ? 0.5 : 0.2 },
        ...(i % 4 === 2 ? [{ preset: "snap" as const, gain: 0.7 }] : []),
      ];
    },
    snap: () => [{ preset: "snap", gain: 1 }, { preset: "slide", note: 90, seconds: -0.4, gain: 0.6 }],
    crash: () => [{ preset: "shatter", gain: 1 }, { preset: "boom", gain: 0.8 }, { preset: "trombone", note: 46, seconds: 0.7, gain: 0.5, delay: 0.25 }],
  },
});

/** A ball of small mirrors, turning. */
function drawBall(g: Shape, { x, y }: Point, time: number): void {
  const { radius } = BALL;
  g.circle(x, y, radius + 6).fill(0x08090a).circle(x, y, radius).fill(0x2a2d35);
  const ROWS = 11;
  for (let row = 0; row < ROWS; row++) {
    const [top, bottom] = [row, row + 1].map((r) => -Math.PI / 2 + (r * Math.PI) / ROWS);
    const count = Math.max(6, Math.round(22 * maths.cos((top + bottom) / 2)));
    for (let k = 0; k < count; k++) {
      const [left, right] = [k + 0.06, k + 0.94].map((c) => ((c / count) * 2 * Math.PI + time * 0.9) % (2 * Math.PI));
      if (maths.cos(left) < 0.02 || maths.cos(right) < 0.02) continue;
      const corner = (turn: number, up: number) => [x + radius * maths.cos(up) * maths.sin(turn), y + radius * maths.sin(up)];
      const [upper, lower] = [top + 0.02, bottom - 0.02];
      // Lit from the upper left, and every mirror catches its own bit of the room.
      const [turn, up] = [(left + right) / 2, (upper + lower) / 2];
      const lit = clamp(0.35 - 0.45 * maths.sin(up) - 0.35 * maths.cos(up) * maths.sin(turn) + 0.25 * maths.cos(up) * maths.cos(turn));
      const luck = scatter(row * 40 + k, 5);
      const glint = clamp(maths.sin(time * 5 + luck * 40) * 3 - 2);
      const base = mix(0x343843, 0xdfe4ee, clamp(lit + (luck - 0.5) * 0.35));
      const color = mix(luck > 0.62 ? mix(base, LIGHTS[Math.floor(luck * 100) % LIGHTS.length], 0.55) : base, 0xffffff, glint * 0.8);
      g.poly([corner(left, upper), corner(right, upper), corner(right, lower), corner(left, lower)].flat()).fill({ color });
    }
  }
}

/** What is left of it. */
function pieces(g: Shape, { x, y }: Point, age: number): void {
  for (let k = 0; k < 90; k++) {
    const angle = scatter(k, 7) * 2 * Math.PI;
    const far = 60 + 900 * (0.2 + scatter(k, 8)) * easeOut(age / 0.9);
    const size = 10 + 20 * scatter(k, 9);
    const turn = age * 14 * (scatter(k, 10) - 0.5) + k;
    const [px, py] = [x + maths.cos(angle) * far, y + maths.sin(angle) * far + 300 * age * age];
    const corner = (way: number) => [px + maths.cos(turn + way) * size, py + maths.sin(turn + way) * size * 0.7];
    g.poly([corner(0.6), corner(2.5), corner(3.74), corner(5.7)].flat()).fill({ color: mix(0xaab0bb, LIGHTS[k % LIGHTS.length], scatter(k, 11)), alpha: clamp((0.85 - age) * 3) });
  }
}
