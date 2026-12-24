import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, resolveParams, SimRun } from "@reels/core";
import def from "../../../simulations/marble-knockout/index";
import { scatterPosts } from "../../../simulations/marble-knockout/course";
import { GRAVITY, move } from "../../../simulations/marble-knockout/physics";
import type { State } from "../../../simulations/marble-knockout/logic";

/** Number and size of posts: the usual field, and the corners of what is possible. */
const FIELDS = [[70, 100], [50, 60], [50, 175], [95, 60]];

test("marble-knockout: nothing but gravity ever gives a marble energy, and it never gets stuck", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = createRng(seed);
    const [count, size] = FIELDS[seed % FIELDS.length];
    const posts = scatterPosts(1080, 200, 16000, count, size / 100, rng);
    const m = { x: rng.range(100, 980), y: 0, vx: 0, vy: 0 };
    const energy = () => (m.vx ** 2 + m.vy ** 2) / 2 - GRAVITY * m.y;
    let before = energy();
    let checkpoint = m.y;
    for (let i = 1; i <= 240 * 15; i++) {
      const slack = GRAVITY * 8; // moving a marble out of a post lifts it by a few pixels at most
      move(m, posts, 1080, 1 / 240, () => {});
      const now = energy();
      assert.ok(now <= before + slack, `seed ${seed}: a bounce added energy`);
      before = now;
      if (i % 960 === 0) {
        assert.ok(m.y > checkpoint + 100, `seed ${seed}: stuck at ${m.y}`);
        checkpoint = m.y;
      }
    }
  }
});

test("marble-knockout: big posts and many posts make way for each other", () => {
  assert.ok((resolveParams(def, 1, { postSize: 175 }).posts as number) < 70);
  assert.ok((resolveParams(def, 1, { posts: 95 }).postSize as number) < 100);
  assert.throws(() => resolveParams(def, 1, { posts: 95, postSize: 175 }));
});

test("marble-knockout: the number of posts is what was asked for, and the tune never stalls", () => {
  for (const [posts, postSize] of FIELDS) {
    let total = 0;
    for (let seed = 1; seed <= 8; seed++) {
      // Floors with seats clear some posts away, so count without them.
      const field = new SimRun(def, { seed, params: { posts, postSize, rules: "chase" } }).state as State;
      total += (field.posts.length / 39350) * 1520;
      const run = new SimRun(def, { seed, params: { posts, postSize } }).runToEnd();
      const notes = run.events.filter((e) => (e.type === "note" && e.data?.lead) || e.type === "beat").map((e) => e.time);
      notes.slice(1).forEach((t, i) => assert.ok(t - notes[i] < 3, `${posts} posts of ${postSize}%, seed ${seed}: silent at ${notes[i]} s`));
    }
    assert.ok(Math.abs(total / 8 / posts - 1) < 0.15, `asked for ${posts} posts of ${postSize}%, got ${total / 8}`);
  }
});

test("marble-knockout: one marble is left, and it plays the end of the tune", () => {
  for (const tune of ["frere", "row", "canon", "original"]) {
    for (let seed = 1; seed <= 4; seed++) {
      const run = new SimRun(def, { seed, params: { tune } }).runToEnd();
      if (run.finishTime === null) continue;
      const state = run.state as State;
      assert.equal(run.events.filter((e) => e.type === "out").length, state.marbles.length - 1);
      assert.equal(state.marbles.findIndex((m) => !m.out), state.winner);
      const last = run.events.filter((e) => e.type === "note" && e.data?.lead).at(-1)!;
      assert.equal(last.data?.marble, state.winner);
      assert.equal(last.data?.pitch, state.tune.notes.at(-1)!.pitch);
    }
  }
});

test("marble-knockout: every floor takes exactly one marble, never one that has a seat, and nobody gets stuck", () => {
  for (const marbles of [2, 3, 4]) {
    for (let seed = 1; seed <= 25; seed++) {
      const run = new SimRun(def, { seed, params: { marbles } });
      const state = run.state as State;
      let floor = 0;
      while (run.finishTime === null && !run.done) {
        const seated = state.marbles.map((m) => m.seated);
        for (const ev of run.advanceFrame().events) {
          if (ev.type === "out") assert.ok(!seated[Number(ev.data?.marble)], `${marbles} marbles, seed ${seed}: eaten in a seat`);
          if (ev.type !== "open") continue;
          floor++;
          assert.equal(state.marbles.filter((m) => m.out).length, floor, `${marbles} marbles, seed ${seed}, floor ${floor}`);
        }
      }
      assert.ok(run.finishTime !== null, `${marbles} marbles, seed ${seed}: never finishes`);
      assert.equal(floor, marbles - 1);
    }
  }
});

test("marble-knockout: being in front halfway does not decide who wins", () => {
  let [races, kept] = [0, 0];
  for (let seed = 1; seed <= 120; seed++) {
    const run = new SimRun(def, { seed });
    const state = run.state as State;
    const leaders: number[] = [];
    while (state.winner < 0 && !run.done) {
      run.advanceFrame();
      const left = state.marbles.filter((m) => !m.out);
      leaders.push(state.marbles.indexOf(left.reduce((a, b) => (b.y > a.y ? b : a))));
    }
    if (state.winner < 0) continue;
    races++;
    if (leaders[Math.floor(leaders.length / 2)] === state.winner) kept++;
  }
  // Chance alone gives a third to a half, as two or three are left by then. Without seats it was 61%.
  assert.ok(kept / races < 0.52, `the leader at halfway won ${kept} of ${races}`);
});
