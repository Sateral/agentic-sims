import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveParams, restoreRecipe, SimRun } from "@reels/core";
import def from "../../../simulations/battle-bots/index";
import { ARENA, RADIUS } from "../../../simulations/battle-bots/arena";
import { BOT_IDS, BOTS } from "../../../simulations/battle-bots/bots";
import { VISITS, type State } from "../../../simulations/battle-bots/logic";
import { SURPRISE_IDS, SURPRISES } from "../../../simulations/battle-bots/surprises";

const PLACES = ["first", "second", "third", "fourth"] as const;

test("battle-bots: every pair of bots, with any health, has a winner before the video is full", () => {
  for (const first of BOT_IDS) {
    for (const second of BOT_IDS.filter((id) => id !== first)) {
      for (const health of [60, 250]) {
        const { finishTime } = new SimRun(def, { seed: 1, params: { bots: 2, first, second, health, late: 38 } }).runToEnd();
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

test("battle-bots: nobody leaves the arena, whatever comes in", () => {
  for (const id of SURPRISE_IDS) {
    const run = new SimRun(def, { seed: 4, params: { surprise1: id, surprise2: "none", surprise3: "none" } });
    while (!run.done) {
      run.advanceFrame();
      for (const { x, y } of (run.state as State).fight.bots) {
        assert.ok(x >= ARENA.left + RADIUS && x <= ARENA.right - RADIUS && y >= ARENA.top + RADIUS && y <= ARENA.bottom - RADIUS, `${id}: ${x}, ${y}`);
      }
    }
  }
});

test("battle-bots: every surprise comes, hurts somebody and leaves, and the fight goes on without it", () => {
  for (const id of SURPRISE_IDS) {
    let [came, hurt] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const run = new SimRun(def, { seed, params: { surprise1: id, surprise2: "none", surprise3: "none" } });
      const { fight } = run.state as State;
      let before = 0;
      while (!run.done) {
        const was = fight.visit;
        run.advanceFrame();
        const health = fight.bots.reduce((sum, bot) => sum + bot.health, 0);
        if (fight.visit && !was) {
          came++;
          before = health;
        }
        if (was && !fight.visit) {
          if (health < before) hurt++;
          assert.equal(fight.truce, false, `${id} leaves without ending the truce`);
        }
      }
      assert.ok(fight.winner);
    }
    assert.ok(came >= 6 && hurt >= came / 2, `${SURPRISES[id].name} came ${came} times and hurt ${hurt} times`);
  }
});

test("battle-bots: automatic videos usually have one or two surprises, never the same one twice", () => {
  const counts = [0, 0, 0, 0];
  for (let seed = 1; seed <= 200; seed++) {
    const p = resolveParams(def, seed);
    const picked = VISITS.map((key) => p[key]).filter((id) => id !== "none");
    assert.equal(new Set(picked).size, picked.length);
    counts[picked.length]++;
  }
  assert.ok(counts[1] + counts[2] > 120 && counts[0] > 0 && counts[3] > 0, counts.join(", "));
});

// Recorded before there were surprises, repairs and a later sudden death.
test("battle-bots: the first fights can be made again", () => {
  const fights = [
    { seed: 623114, params: { bots: 4, first: "axe", second: "laser", third: "gun", fourth: "sword", health: 110, music: "recorder" }, finishTime: 17.041666666666668, hits: 89 },
    { seed: 11, params: { bots: 3, first: "sword", second: "axe", third: "gun", fourth: "laser", health: 200, music: "recorder" }, finishTime: 23.5875, hits: 115 },
  ];
  for (const { seed, params, finishTime, hits } of fights) {
    const run = new SimRun(def, restoreRecipe(def, { seed, params, hook: "" })).runToEnd();
    assert.equal(run.finishTime, finishTime);
    assert.equal(run.events.filter(({ type }) => type === "hit").length, hits);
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
