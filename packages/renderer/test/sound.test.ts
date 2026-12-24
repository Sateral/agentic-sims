import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun, type SimEvent, type SoundCue } from "@reels/core";
import { mixEvents, SAMPLE_RATE, SYLLABLES } from "@reels/audio";
import { beat, music, resolve } from "@reels/tunes";
import { discoverSimulations } from "../src/discover";

const STYLES = music.unwrap().options;
type Rule = (ev: SimEvent, index: number, params: Record<string, unknown>) => SoundCue[];

const rms = (mix: Float32Array, from: number, to: number) => {
  const part = mix.subarray(Math.round(from * SAMPLE_RATE) * 2, Math.round(to * SAMPLE_RATE) * 2);
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

for (const { def } of (await discoverSimulations()).values()) {
  test(`${def.id}: every kind of music plays, clean and without changing what happens`, () => {
    const runs = STYLES.map((style) => new SimRun(def, { seed: 3, params: { music: style } }).runToEnd());
    for (const run of runs) {
      assert.deepEqual(run.events, runs[0].events);
      const seconds = (run.frame + 1) / run.video.fps;
      const mix = mixEvents({ events: run.events, sounds: def.sounds!, params: run.params, durationSeconds: seconds });
      assert.ok(mix.every((v) => Math.abs(v) <= 1), `${run.params.music} is not a clean sound`);
      assert.ok(rms(mix, 1, seconds - 1) > 0.05, `${run.params.music} is almost silent`);
    }
  });
}

test("bands only sing words that exist, and stay in the range of their instruments", () => {
  for (const style of STYLES) {
    for (let song = 0; song < 40; song++) {
      for (const intensity of [0, 1, 2, 3]) {
        for (let pulse = 0; pulse < 128; pulse++) {
          for (const cue of (beat as Rule)({ type: "beat", time: 0, data: { pulse, intensity, song } }, pulse, { music: style })) {
            assert.ok("preset" in cue);
            if (cue.say) assert.ok(cue.say in SYLLABLES, cue.say);
            assert.ok(cue.note === undefined || (cue.note >= 28 && cue.note <= 110), `${style} ${song}: ${cue.preset} ${cue.note}`);
          }
        }
      }
    }
  }
});

test("a hush turns the backing music down, and nothing else", () => {
  const events = Array.from({ length: 16 }, (_, i) => ({ type: "tick", time: i / 4 }));
  const sound = (isMusic: boolean) => mixEvents({
    events: [...events, { type: "stop", time: 1 }],
    sounds: { tick: { preset: "tuba", note: 60, seconds: 0.3, music: isMusic }, stop: { hush: 1 } },
    durationSeconds: 4,
  });
  const [hushed, loud] = [sound(true), sound(false)];
  assert.ok(rms(hushed, 1.3, 1.9) < 0.15 * rms(hushed, 0.2, 0.9));
  assert.ok(rms(hushed, 2.3, 3) > 0.8 * rms(hushed, 0.2, 0.9));
  assert.ok(rms(loud, 1.3, 1.9) > 0.8 * rms(loud, 0.2, 0.9));
});

test("a band ends on a honk, calm music does not", () => {
  const honks = (style: string) => (resolve as Rule)({ type: "resolve", time: 0, data: { song: 1 } }, 0, { music: style }).some((c) => "preset" in c && c.preset === "honk");
  assert.deepEqual(STYLES.map(honks), STYLES.map((s) => s !== "calm"));
});
