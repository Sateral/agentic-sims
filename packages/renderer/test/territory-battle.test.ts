import { test } from "node:test";
import assert from "node:assert/strict";
import { SimRun } from "@reels/core";
import { discoverSimulations } from "../src/discover";

const { def } = (await discoverSimulations()).get("territory-battle")!;

test("territory-battle: only the fighter with the least land goes out, and the winner ends with everything", () => {
  for (let seed = 1; seed <= 15; seed++) {
    const { state } = new SimRun(def, { seed });
    const tiles = state.board.tiles.length;
    const owner = new Map<number, number>();
    const land = state.fighters.map(() => 0);
    const out = new Set<number>();
    for (const { fighter, tile } of state.moves) {
      if (tile >= 0) {
        assert.ok(!out.has(fighter), `seed ${seed}: a fighter painted after going out`);
        const before = owner.get(tile);
        assert.notEqual(before, fighter, `seed ${seed}: a fighter painted its own tile`);
        if (before !== undefined) land[before]--;
        owner.set(tile, fighter);
        land[fighter]++;
        continue;
      }
      const alive = land.filter((_: number, i: number) => !out.has(i));
      assert.equal(land[fighter], Math.min(...alive), `seed ${seed}: the wrong fighter went out`);
      out.add(fighter);
      for (const [t, i] of owner) if (i === fighter) owner.delete(t);
      land[fighter] = 0;
    }
    assert.equal(out.size, state.fighters.length - 1);
    assert.equal(Math.max(...land), tiles);
  }
});

test("territory-battle: videos have a good length", () => {
  const [min, max] = def.finishWindow!;
  for (let seed = 1; seed <= 15; seed++) {
    const { finishTime } = new SimRun(def, { seed }).runToEnd();
    assert.ok(finishTime !== null && finishTime >= min && finishTime <= max, `seed ${seed} ends at ${finishTime}`);
  }
});

test("territory-battle: a tie at exactly half the circle still ends", () => {
  // Only boards with an even number of squares can be split in half, and those have an even width.
  for (let seed = 1; seed <= 25; seed++) {
    const { state } = new SimRun(def, { seed, params: { fighters: 2, size: 18 } });
    assert.equal(state.board.tiles.length % 2, 0);
    assert.equal(state.moves.filter((m: { tile: number }) => m.tile < 0).length, 1);
  }
});
