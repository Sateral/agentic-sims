import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveParams, SimRun } from "@reels/core";
import def from "../../../simulations/battle-bots/index";
import { ARENA, RADIUS } from "../../../simulations/battle-bots/arena";
import { BOT_IDS, BOTS } from "../../../simulations/battle-bots/bots";
import type { State } from "../../../simulations/battle-bots/logic";

const PLACES = ["first", "second", "third", "fourth"] as const;

test("battle-bots: every pair of bots, with any health, has a winner before the video is full", () => {
  for (const first of BOT_IDS) {
    for (const second of BOT_IDS.filter((id) => id !== first)) {
      for (const health of [60, 250]) {
        const { finishTime } = new SimRun(def, { seed: 1, params: { bots: 2, first, second, health } }).runToEnd();
        assert.ok(finishTime !== null && finishTime < 57, `${first} against ${second} with ${health} health ends at ${finishTime}`);
      }
    }
  }
});

test("battle-bots: every kind of bot wins its share", () => {
  const wins = new Map<string, number>();
  const FIGHTS = 120;
  for (let seed = 1; seed <= FIGHTS; seed++) {
    const { winner } = (new SimRun(def, { seed }).runToEnd().state as State).fight;
    wins.set(winner!.kind.id, (wins.get(winner!.kind.id) ?? 0) + 1);
  }
  for (const id of BOT_IDS) assert.ok((wins.get(id) ?? 0) > FIGHTS / BOT_IDS.length / 3, `${BOTS[id].name} won ${wins.get(id) ?? 0} of ${FIGHTS}`);
});

test("battle-bots: nobody leaves the arena", () => {
  const run = new SimRun(def, { seed: 4 });
  while (!run.done) {
    run.advanceFrame();
    for (const { x, y } of (run.state as State).fight.bots) {
      assert.ok(x >= ARENA.left + RADIUS && x <= ARENA.right - RADIUS && y >= ARENA.top + RADIUS && y <= ARENA.bottom - RADIUS, `${x}, ${y}`);
    }
  }
});

test("battle-bots: no bot fights itself", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const p = resolveParams(def, seed, { third: "laser" });
    assert.equal(p.third, "laser");
    assert.equal(new Set(PLACES.map((place) => p[place])).size, PLACES.length);
  }
  assert.throws(() => resolveParams(def, 1, { first: "axe", second: "axe" }));
});
