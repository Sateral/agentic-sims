import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun, timelineOf, type Standing } from "@reels/core";
import { getSimulation } from "@reels/renderer";
import { pictureSeconds } from "../src/index";
import { AUDIO_RATE, type Frames } from "../src/media";
import { busiestArea, measurePicture } from "../src/picture";
import { measureSound, PITCH, pitchMap, pitchRow } from "../src/sound";
import { readContest, SAMPLES } from "@reels/casting";
import { BodyPaths, matches, tellStory } from "../src/story";

/** Draws grey frames: `light` gives the brightness (0..255) of a pixel at a frame. */
function film(seconds: number, light: (x: number, y: number, frame: number) => number): Frames {
  const [width, height, fps] = [36, 64, 30];
  const count = seconds * fps;
  const data = Buffer.alloc(count * width * height * 3);
  let o = 0;
  for (let f = 0; f < count; f++) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.fill(light(x, y, f), o, (o += 3));
  }
  return { data, count, width, height, fps };
}

test("a video ends at its last picture, also when the sound runs on", () => {
  const info = { width: 36, height: 64, fps: 30, seconds: 2.4, hasAudio: true };
  assert.equal(pictureSeconds(info, film(2, () => 0)), 2);
  assert.equal(pictureSeconds({ ...info, seconds: 1.9 }, film(2, () => 0)), 1.9);
});

test("a still picture neither moves nor blinks", () => {
  const p = measurePicture(film(2, (x) => x * 5));
  assert.deepEqual(p.touched, [0, 0]);
  assert.deepEqual(p.flash, [0, 0]);
});

test("a screen that flashes five times a second is a strobe", () => {
  const p = measurePicture(film(2, (_x, _y, f) => (f % 6 < 3 ? 40 : 230)));
  assert.ok(p.flash[1] > 0.99);
  assert.ok(p.strobe[1] > 0.99);
});

test("a square that lights up once blinks, but is no strobe", () => {
  const p = measurePicture(film(2, (x, y, f) => (x < 12 && y < 16 && f >= 40 && f < 46 ? 240 : 60)));
  assert.ok(Math.abs(p.flash[1] - (12 * 16) / (36 * 64)) < 0.01);
  assert.equal(p.strobe[1], 0);
});

test("an object that moves past does not count as blinking", () => {
  const p = measurePicture(film(2, (x, y, f) => (Math.abs(x - (f % 36)) < 3 && y > 20 && y < 30 ? 240 : 60)));
  assert.ok(p.touched[1] > 0.1);
  assert.ok(Math.max(...p.flash) < 0.02, `flash ${p.flash}`);
});

test("finds a square that two rivals keep swapping, and no spot where everything moves", () => {
  const swap = measurePicture(film(8, (x, y, f) => (x < 3 && y < 3 && f > 60 && f % 6 < 3 ? 200 : 60))).stuck;
  assert.equal(swap.length, 1);
  assert.ok(swap[0].seconds >= 5 && swap[0].x < 0.1 && swap[0].y < 0.1);
  assert.deepEqual(measurePicture(film(8, (x, y, f) => ((y + f) % 12 < 6 ? 200 : 60))).stuck, []);
});

test("the busiest area is where things change", () => {
  const area = busiestArea(film(1, (x, y, f) => (x >= 24 && y >= 40 && y < 52 && f % 2 ? 200 : 50)), 0, 1);
  assert.ok(area.x >= 0.6 && area.y > 0.55 && area.y < 0.7, JSON.stringify(area));
});

const tone = (seconds: number, volume: (t: number) => number, hz = 440) =>
  Float32Array.from({ length: seconds * AUDIO_RATE }, (_, i) => volume(i / AUDIO_RATE) * Math.sin((2 * Math.PI * hz * i) / AUDIO_RATE));

test("counts hits and finds silence", () => {
  const s = measureSound(tone(4, (t) => (t < 2 ? 0.5 * Math.exp(-((t % 0.5) * 12)) : 0)));
  assert.ok(Math.abs(s.onsets.length - 4) <= 1, `${s.onsets}`);
  assert.ok(s.silence.from >= 1.9 && s.silence.seconds > 1.4, JSON.stringify(s.silence));
  assert.ok(s.sharp < 0.05);
  assert.ok(measureSound(tone(1, () => 0.5, 3000)).sharp > 0.9);
});

test("a tone shows up at its pitch", () => {
  const map = pitchMap(tone(1, () => 0.5, 1000), 10);
  const column = Array.from({ length: PITCH.rows }, (_, r) => map[r * 10 + 5]);
  assert.ok(Math.abs(column.indexOf(Math.max(...column)) - pitchRow(1000)) <= 2);
});

/** Standings from one list of scores per racer; a missing score means out. */
const race = (scores: Record<string, (number | null)[]>): Standing[][] =>
  Object.values(scores)[0].map((_, i) => Object.entries(scores).map(([name, s]) => ({ name, score: s[i] ?? 0, out: s[i] === null })));
const hold = (...parts: [number | null, number][]) => parts.flatMap(([score, seconds]) => new Array<number | null>(seconds * SAMPLES).fill(score));

test("finds lead changes, knockouts and the moment the race is settled", () => {
  const c = readContest(race({ A: hold([0.5, 2], [0.3, 2], [null, 2]), B: hold([0.2, 2], [0.6, 4]) }));
  assert.deepEqual(c.turns.map((t) => [t.time, t.text]), [[2, "B takes the lead"], [4, "A is out"]]);
  assert.equal(c.leadChanges, 1);
  assert.equal(c.winner, "B");
  assert.equal(c.settledAt, 2);
});

test("knows a video by the simulation, settings and events next to it", async () => {
  const { def } = await getSimulation("maze-race");
  const video = { width: 1080, height: 1920, fps: 30, maxSeconds: 59, tailSeconds: 2 };
  const run = new SimRun(def, { seed: 5, video }).runToEnd();
  const manifest = { sim: def.id, seed: 5, hook: "", params: run.params, video, frames: run.frame, finishTime: run.finishTime, timeline: timelineOf(run.events) };
  const story = tellStory(def, { seed: 5, params: run.params, video });
  assert.ok(matches(story, manifest));
  assert.ok(!matches(story, { ...manifest, timeline: { ...manifest.timeline, beat: [] } }));
});

test("a lead of a moment does not count", () => {
  const c = readContest(race({ A: hold([0.5, 5]), B: [...hold([0.2, 2]), 0.6, 0.6, ...hold([0.2, 3])].slice(0, 5 * SAMPLES) }));
  assert.equal(c.leadChanges, 0);
  assert.equal(c.winner, "A");
});

test("without rivals every step forward is a turn", () => {
  assert.equal(readContest(race({ Rings: hold([0, 1], [0.5, 1], [1, 1]) })).turns.length, 2);
});

/** Drops a ball on a floor and lets it bounce with the given springiness, one step per physics tick. */
function bounce(paths: BodyPaths, springiness: (bounce: number) => number, delay = 0) {
  const ball = () => ({ x: 0, y: 0, vx: 40, vy: 0, n: 0 });
  const move = (b: ReturnType<typeof ball>) => {
    b.vy += 1300 / 240;
    b.x += b.vx / 240;
    b.y += b.vy / 240;
    if (b.y > 600 && b.vy > 0) b.vy *= -springiness(b.n++);
  };
  const balls = delay ? [ball(), ball()] : [ball()];
  for (let i = 0; i < 240 * 8; i++) {
    move(balls[0]);
    if (balls[1] && i >= delay * 240) move(balls[1]);
    paths.add({ balls: balls.map((b) => ({ ...b })), posts: Array.from({ length: 50 }, () => ({ x: 1, y: 1 })) });
  }
  return paths.measure()!;
}

test("real bounces follow one rule, staged ones do not", () => {
  assert.ok(bounce(new BodyPaths(), () => 0.9).bounceSpread < 0.05);
  assert.ok(bounce(new BodyPaths(), (n) => [0.95, 0.5, 0.9, 0.4, 1.1][n % 5]).bounceSpread > 0.2);
});

test("notices an object that repeats the path of another", () => {
  const { copy, bodies } = bounce(new BodyPaths(), () => 0.9, 2);
  assert.equal(bodies, 2);
  assert.ok(copy!.distance < 0.001 && Math.abs(copy!.delay - 2) < 0.1, JSON.stringify(copy));
});
