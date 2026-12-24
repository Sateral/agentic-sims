import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { SimRun } from "@reels/core";
import { discoverSimulations } from "../src/discover";

const { def } = (await discoverSimulations()).get("territory-battle")!;
/** The rules are the same on every board, and a small one is much quicker. */
const size = 37;

test("territory-battle: only the fighter with the least land goes out, and the winner ends with everything", () => {
  for (let seed = 1; seed <= 15; seed++) {
    const { state } = new SimRun(def, { seed, params: { size, cats: 0 } });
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
  for (let seed = 1; seed <= 18; seed++) {
    const { finishTime } = new SimRun(def, { seed, params: seed > 3 ? { size } : {} }).runToEnd();
    assert.ok(finishTime !== null && finishTime >= min && finishTime <= max, `seed ${seed} ends at ${finishTime}`);
  }
});

test("territory-battle: a tie at exactly half the circle still ends", () => {
  // Only boards with an even number of squares can be split in half, and those have an even width.
  for (let seed = 1; seed <= 25; seed++) {
    const { state } = new SimRun(def, { seed, params: { fighters: 2, size: 18, cats: 0 } });
    assert.equal(state.board.tiles.length % 2, 0);
    assert.equal(state.moves.filter((m: { tile: number }) => m.tile < 0).length, 1);
  }
});

test("territory-battle: the cat takes land from the leader, and nobody goes out by it alone", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const run = new SimRun(def, { seed, params: { size, cats: 2, ending: "plain" } });
    const { state } = run;
    const lead: number[] = [];
    let land: number[] = [];
    while (!run.done) {
      const before = state.visits.length;
      land = state.fighters.map((f: { land: number }) => f.land);
      run.advanceFrame();
      if (state.visits.length > before) lead.push(Math.max(...land));
      const now = state.visits.at(-1);
      if (now && now.gone === now.hits.length) {
        // The land counted while playing is the land the battle was decided on.
        const counted = state.fighters.map((_: unknown, i: number) => state.board.tiles.filter((t: number) => state.owner[t] === i).length);
        assert.deepEqual(state.fighters.map((f: { land: number }) => f.land), counted, `seed ${seed}`);
      }
    }
    assert.equal(state.visits.length, 2, `seed ${seed}: the cat did not come twice`);
    state.visits.forEach(({ visit, hits, at }: { visit: { target: number; lost: number }; hits: { owner: number }[]; at: number }, k: number) => {
      const lost = hits.filter((h) => h.owner === visit.target).length;
      assert.equal(lost, visit.lost);
      assert.ok(lost > 0.15 * lead[k], `seed ${seed}: the leader lost only ${lost} of ${lead[k]}`);
      assert.ok(state.fighters.every((f: { outAt: number }) => f.outAt < at || f.outAt > at + 1), `seed ${seed}: someone went out during a visit`);
    });
    const [min, max] = def.finishWindow!;
    assert.ok(run.finishTime! >= min && run.finishTime! <= max, `seed ${seed} ends at ${run.finishTime}`);
    assert.equal(Math.max(...state.fighters.map((f: { land: number }) => f.land)), state.board.tiles.length);
  }
});

test("territory-battle: the cat's last word comes after the winner has everything, and empties the board", () => {
  for (let seed = 1; seed <= 3; seed++) {
    const run = new SimRun(def, { seed, params: { size, cats: 2, ending: "cat" } });
    const { state } = run;
    const tiles = state.board.tiles.length;
    while (run.finishTime === null) run.advanceFrame();
    assert.equal(Math.max(...state.fighters.map((f: { land: number }) => f.land)), tiles);
    run.runToEnd();
    assert.ok(state.board.tiles.every((t: number) => state.owner[t] < 0));
    assert.ok(state.fighters.every((f: { land: number }) => f.land === 0));
  }
  assert.equal(new SimRun(def, { seed: 1, params: { size, cats: 0 } }).params.ending, "plain");
});

test("territory-battle: nobody gets stuck swapping the same square", () => {
  // The first is a video where two fighters did, with and without the cat.
  for (const [seed, cats] of [[821366, 0], [821366, 2], ...Array.from({ length: 12 }, (_, i) => [i + 1, 2 * (i % 2)])]) {
    const { state } = new SimRun(def, { seed, params: { size, cats } });
    const paints = new Map<number, number>();
    for (const { tile } of state.moves) if (tile >= 0) paints.set(tile, (paints.get(tile) ?? 0) + 1);
    const most = Math.max(...paints.values());
    assert.ok(most <= 25, `seed ${seed}: one square was painted ${most} times`);
  }
});

test("territory-battle: no two fighters wear the same colour", () => {
  const ids = (z.toJSONSchema(def.params, { io: "input" }) as unknown as { properties: { first: { enum: string[] } } }).properties.first.enum;
  for (const first of ids) {
    for (const second of ids.filter((id) => id !== first)) {
      const params = { size: 17, fighters: 3, first, second, cats: 0 };
      const { state } = new SimRun(def, { seed: 1, params });
      const colors = def.standings!(state).map((s) => s.color);
      assert.equal(new Set(colors).size, 3, `${state.fighters.map((f: { id: string }) => f.id)}: ${colors}`);
    }
  }
});

test("territory-battle: thick lines leave land in pieces that a viewer can follow", () => {
  // The four that cut through each other the most, halfway through battles on the full board.
  const params = { fighters: 4, first: "lightning", second: "rays", third: "snake", fourth: "swirl", cats: 0, lines: "thick" };
  const shares = [1, 2, 3, 4].map((seed) => {
    const { state } = new SimRun(def, { seed, params });
    const { next, tiles } = state.board;
    const end = state.moves.findLast((m: { tile: number }) => m.tile < 0).turn;
    const owner = new Map<number, number>();
    for (const { turn, fighter, tile } of state.moves) {
      if (turn > end / 2) break;
      if (tile >= 0) owner.set(tile, fighter);
      else for (const [t, i] of owner) if (i === fighter) owner.delete(t);
    }
    const borders = tiles.filter((t: number) => owner.has(t) && next[t].some((n: number) => n >= 0 && owner.get(n) !== owner.get(t)));
    return borders.length / owner.size;
  });
  const average = shares.reduce((a, b) => a + b) / shares.length;
  assert.ok(average < 0.35, `${Math.round(average * 100)}% of the land is a border`);
});
