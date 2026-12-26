import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { createRng, resolveParams, SimRun } from "@reels/core";
import { mixEvents } from "@reels/audio";
import { discoverSimulations } from "../src/discover";
import { barAt } from "../../../simulations/territory-battle/battle";
import { makeBoard } from "../../../simulations/territory-battle/board";
import { CRACKS } from "../../../simulations/territory-battle/breakout";
import { FIGHTER_IDS, fighterOf, wears } from "../../../simulations/territory-battle/fighters";
import { WEAPON_IDS, weaponOf } from "../../../simulations/territory-battle/weapons";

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
      const before = state.strikes.length;
      land = state.fighters.map((f: { land: number }) => f.land);
      run.advanceFrame();
      if (state.strikes.length > before) lead.push(Math.max(...land));
      const now = state.strikes.at(-1);
      if (now && now.gone === now.hits.length) {
        // The land counted while playing is the land the battle was decided on.
        const counted = state.fighters.map((_: unknown, i: number) => state.board.tiles.filter((t: number) => state.owner[t] === i).length);
        assert.deepEqual(state.fighters.map((f: { land: number }) => f.land), counted, `seed ${seed}`);
      }
    }
    assert.equal(state.strikes.length, 2, `seed ${seed}: the cat did not come twice`);
    state.strikes.forEach(({ target, lost: counted, hits, at }: { target: number; lost: number; hits: { owner: number }[]; at: number }, k: number) => {
      const lost = hits.filter((h) => h.owner === target).length;
      assert.equal(lost, counted);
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
  assert.notEqual(new SimRun(def, { seed: 1, params: { size, cats: 0 } }).params.ending, "cat");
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

/** Every weapon is checked, also those that are added later. */
for (const id of WEAPON_IDS) {
  const weapon = weaponOf(id);

  test(`territory-battle: ${id} keeps to what a weapon promises`, () => {
    const board = makeBoard(size);
    // Two fighters with half the circle each.
    const owner = new Int8Array(board.next.length).fill(-1);
    for (const tile of board.tiles) owner[tile] = tile % size < size / 2 ? 0 : 1;
    const land = [0, 1].map((i) => board.tiles.filter((tile) => owner[tile] === i).length);
    for (let seed = 1; seed <= 30; seed++) {
      const sight = { board, owner, land, target: seed % 2, needed: 0 };
      const plan = weapon.aim(sight, createRng(seed));
      assert.deepEqual(weapon.aim(sight, createRng(seed)), plan, "luck from somewhere else");
      const hits = weapon.hits(board, plan);
      assert.ok(hits.some(({ tile }) => owner[tile] === sight.target), `seed ${seed}: missed its target`);
      assert.equal(new Set(hits.map((hit) => hit.tile)).size, hits.length, "a tile goes only once");
      for (const [k, { at, push, burn = 0 }] of hits.entries()) {
        assert.ok(at >= (hits[k - 1]?.at ?? 0) && at <= weapon.seconds, `seed ${seed}: a tile goes at ${at}`);
        assert.ok(Number.isFinite(push) && burn >= 0 && burn < 0.5);
      }
      for (const [k, { at, sound }] of weapon.moments(plan).entries()) {
        assert.ok(at >= (weapon.moments(plan)[k - 1]?.at ?? -weapon.warning) && at <= weapon.seconds, `a moment at ${at}`);
        assert.ok(!sound || sound in weapon.sounds, `no sound called ${sound}`);
      }
    }
    const events = Object.keys(weapon.sounds).map((type) => ({ type, time: 0, data: { pan: 0 } }));
    assert.ok(mixEvents({ events, sounds: weapon.sounds, durationSeconds: 3 }).every((v) => Math.abs(v) <= 1));
  });

  test(`territory-battle: ${id} strikes in a battle, and burning ground stays empty`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const run = new SimRun(def, { seed, params: { size, attack1: id, attack2: id, attack3: "none", attack4: "none" } });
      const { state } = run;
      while (!run.done) {
        run.advanceFrame();
        for (const tile of state.board.tiles) assert.ok(state.owner[tile] < 0 || state.burnsUntil[tile] <= state.turn, `seed ${seed}: someone painted fire`);
      }
      assert.ok(state.strikes.length > 0 && state.strikes.every((s: { weapon: string }) => s.weapon === id));
      assert.ok(run.finishTime !== null, `seed ${seed} never ends`);
    }
  });
}

test("territory-battle: weapons do not share names of sounds", () => {
  const names = [...WEAPON_IDS.flatMap((id) => Object.keys(weaponOf(id).sounds)), "count", "go", "beat", "lead", "rampage", "flood", "crack", "breakout", "out", "clatter", "resolve"];
  assert.equal(new Set(names).size, names.length);
});

test("territory-battle: which weapon comes when is luck, and a video from before weapons gets none", () => {
  const first = new Set<string>();
  const times: number[] = [];
  const counts = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= 60; seed++) {
    const { state, params } = new SimRun(def, { seed, params: { size } });
    counts[state.schedule.length]++;
    if (!state.schedule.length) continue;
    first.add(params.attack1);
    times.push(state.schedule[0].turn / state.board.tiles.length);
  }
  assert.equal(first.size, WEAPON_IDS.length);
  assert.ok(counts[0] > 0 && counts[3] > 0 && counts[4] === 0 && counts[1] + counts[2] > 30, `videos with 0 to 4 weapons: ${counts}`);
  assert.ok(Math.max(...times) - Math.min(...times) > 0.15);
  assert.equal(new SimRun(def, { seed: 1, params: { size, cats: 2 } }).params.attack1, "none");
});

test("territory-battle: every fighter can fight and be told apart", () => {
  for (const id of FIGHTER_IDS) {
    const { name, twin } = fighterOf(id);
    if (twin) assert.ok((FIGHTER_IDS as string[]).includes(twin), `${name} has the colour of ${twin}, who does not exist`);
    const second = FIGHTER_IDS.find((other) => other !== id)!;
    const { state } = new SimRun(def, { seed: 3, params: { size, fighters: 2, first: id, second, attack1: "none", attack2: "none", attack3: "none", attack4: "none" } });
    const painted = state.moves.filter((m: { fighter: number; tile: number }) => m.fighter === 0 && m.tile >= 0).length;
    assert.ok(painted > state.board.tiles.length * 0.2, `${name} painted only ${painted} squares`);
  }
  for (const a of FIGHTER_IDS) for (const b of FIGHTER_IDS) {
    if (a === b) continue;
    const [one, other] = wears([a, b]).map((id) => fighterOf(id).colors);
    // In the first dark look, which no new video uses, Lightning and Rim always had the same colour.
    for (const look of ["embers", "graphite", "bright"] as const) assert.notEqual(one[look], other[look], `${a} and ${b} look the same in ${look}`);
  }
});

test("territory-battle: thick lines leave land in pieces that a viewer can follow", () => {
  // The four that cut through each other the most, halfway through battles on the full board.
  const params = { fighters: 4, first: "lightning", second: "rays", third: "snake", fourth: "swirl", cats: 0, attack1: "none", attack2: "none", attack3: "none", attack4: "none", lines: "thick" };
  const shares = [1, 2, 3, 4].map((seed) => {
    const { state } = new SimRun(def, { seed, params });
    const { next, tiles } = state.board;
    const end = state.moves.findLast((m: { tile: number }) => m.tile === -1).turn;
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

test("territory-battle: rampages come to everyone by luck, and open up a gap early on", () => {
  const none = { size, walls: "solid", attack1: "none", attack2: "none", attack3: "none", attack4: "none" };
  const taken = [0, 0, 0, 0];
  /** The gap between first and last after a fifth of the battle, as a share of the circle, on average. */
  const gapOf = (rampages: string) => {
    let sum = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { state } = new SimRun(def, { seed, params: { ...none, fighters: 4, rampages } });
      const { tiles } = state.board;
      const out = state.moves.find((m: { tile: number }) => m.tile === -1).turn;
      for (const [k, { fighter, from, until }] of state.rampages.entries()) {
        taken[fighter]++;
        assert.ok(from >= (state.rampages[k - 1]?.until ?? 0) && until >= from, `seed ${seed}: two rampages at once`);
        if (k) assert.notEqual(fighter, state.rampages[k - 1].fighter, `seed ${seed}: twice in a row`);
      }
      const owner = new Map<number, number>();
      for (const { turn, fighter, tile } of state.moves) if (turn < Math.min(out, 0.2 * tiles.length)) owner.set(tile, fighter);
      const land = [0, 1, 2, 3].map((i) => [...owner.values()].filter((o) => o === i).length / tiles.length);
      sum += Math.max(...land) - Math.min(...land);
    }
    return sum / 30;
  };
  const [without, withThem] = [gapOf("off"), gapOf("on")];
  assert.ok(withThem > 1.5 * without, `gap of ${withThem} with rampages, ${without} without`);
  const total = taken.reduce((a, b) => a + b);
  assert.ok(taken.every((n) => n > 0.15 * total && n < 0.35 * total), `rampages of each fighter: ${taken}`);
});

test("territory-battle: without a cat in the battle the winner breaks out once it has everything", () => {
  const run = new SimRun(def, { seed: 2, params: { size, attack1: "nuke", attack2: "none", attack3: "none", attack4: "none" } }).runToEnd();
  assert.equal(run.params.ending, "flood");
  const floods = run.events.filter(({ type }) => type === "flood");
  assert.equal(floods.length, 1);
  assert.ok(floods[0].time > run.finishTime! && floods[0].time < run.time - 1, `breaks out at ${floods[0].time}`);
});

test("territory-battle: a circle that breaks open does so once, and then everyone fights over the whole screen", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const run = new SimRun(def, { seed, params: { size, walls: "break" } });
    const { state } = run;
    const circle = state.board;
    while (state.brokeAt < 0) {
      run.advanceFrame();
      assert.ok(!run.done, `seed ${seed}: the circle held`);
    }
    const screen = state.board;
    assert.ok(screen.tiles.length > 2 * circle.tiles.length);
    const inside = new Set<number>(circle.tiles);
    assert.ok(circle.tiles.every((t: number) => screen.tiles.includes(t)), "the circle is part of the screen");
    // The battle holds its breath, so nobody can have painted anything outside yet.
    assert.ok(screen.tiles.every((t: number) => inside.has(t) || state.owner[t] < 0), `seed ${seed}: someone got out early`);
    // Nobody is in more danger than before.
    const needed = (board: typeof circle, brokeOn: number) => barAt(state.breakout.turn, board, state.schedule, brokeOn) * board.tiles.length;
    assert.ok(Math.abs(needed(screen, state.breakout.turn) - needed(circle, -1)) < 1e-6);

    run.runToEnd();
    const times = (type: string) => run.events.filter((e) => e.type === type).map((e) => e.time);
    assert.equal(times("breakout").length, 1);
    assert.equal(times("crack").length, CRACKS.length);
    assert.ok(times("crack").every((time) => time < times("breakout")[0]));
    assert.equal(times("flood").length, 0, "the winner cannot break out of a circle that is gone");
    const [min, max] = def.finishWindow!;
    assert.ok(run.finishTime! >= min && run.finishTime! <= max, `seed ${seed} ends at ${run.finishTime}`);
    if (state.ending !== "cat") assert.equal(Math.max(...state.fighters.map((f: { land: number }) => f.land)), screen.tiles.length);
  }
});

test("territory-battle: the circle breaks open in some automatic videos, but not in most", () => {
  let breaks = 0;
  for (let seed = 1; seed <= 300; seed++) if (resolveParams(def, seed).walls === "break") breaks++;
  assert.ok(breaks > 60 && breaks < 150, `${breaks} of 300`);
});
