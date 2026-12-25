import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { makeRecipe, restoreRecipe, SimRun, timelineOf } from "@reels/core";
import { engineVersions, SHARED } from "@reels/core/version";
import { discoverSimulations } from "../src/discover";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

test("running a recipe gives the same video as the choices it was made from", async () => {
  for (const { def } of (await discoverSimulations()).values()) {
    const recipe = makeRecipe(def, 11);
    // Stored as JSON in the database.
    const { params, hook } = JSON.parse(JSON.stringify(recipe)) as typeof recipe;
    const [chosen, stored] = [new SimRun(def, { seed: 11 }), new SimRun(def, { seed: 11, params })].map((r) => r.runToEnd());
    assert.deepEqual(stored.params, chosen.params, def.id);
    assert.equal(stored.hook, hook, def.id);
    assert.deepEqual(timelineOf(stored.events), timelineOf(chosen.events), def.id);
  }
});

test("a stored recipe keeps its caption, and new settings do not change it", async () => {
  const { def } = (await discoverSimulations()).get("maze-race")!;
  const stored = { ...makeRecipe(def, 11), hook: "A caption that is no longer offered" };
  const later = {
    ...def,
    params: (def.params as z.ZodObject).extend({
      fog: z.enum(["none", "thick"]).default("thick").meta({ before: "none" }),
      rain: z.boolean().default(false),
    }),
    vary: (rng: Parameters<NonNullable<typeof def.vary>>[0]) => ({ ...def.vary!(rng), fog: "thick", rain: true }),
  };
  const recipe = restoreRecipe(later, { ...stored, params: { ...stored.params, removed: 1 } });
  assert.deepEqual(recipe, { ...stored, params: { ...stored.params, fog: "none", rain: false } });
  assert.equal(new SimRun(later, recipe).hook, stored.hook);
});

test("a setting that does not exist is an error, not ignored", async () => {
  for (const { def } of (await discoverSimulations()).values()) assert.throws(() => makeRecipe(def, 1, { nope: 1 }), /no setting called nope/);
});

test("every simulation has a version, under its own id", async () => {
  const sims = await discoverSimulations();
  assert.deepEqual(Object.keys(engineVersions(ROOT)).sort(), [...sims.keys()].sort());
  for (const [id, { dir }] of sims) assert.equal(basename(dir), id);
});

test("a version changes with its own code and shared code only, and not with Windows line endings", () => {
  const root = mkdtempSync(join(tmpdir(), "reels-version-"));
  const copied = (path: string) => !/node_modules/.test(path);
  for (const part of [...SHARED, "simulations"]) cpSync(join(ROOT, part), join(root, part), { recursive: true, filter: copied });
  try {
    const original = engineVersions(ROOT);
    assert.deepEqual(engineVersions(root), original);

    const text = globSync("**/*.{ts,html,json}", { cwd: root }).map((f) => join(root, f));
    for (const f of text) writeFileSync(f, readFileSync(f, "utf8").replace(/\r?\n/g, "\r\n"));
    assert.deepEqual(engineVersions(root), original);

    writeFileSync(join(root, "simulations/maze-race/README.md"), "What people read does not change a video.");
    assert.deepEqual(engineVersions(root), original);

    writeFileSync(join(root, "simulations/maze-race/index.ts"), "// changed");
    const changed = Object.entries(engineVersions(root)).filter(([id, v]) => v !== original[id]);
    assert.deepEqual(changed.map(([id]) => id), ["maze-race"]);

    writeFileSync(join(root, "packages/core/src/rng.ts"), "// changed");
    for (const [id, v] of Object.entries(engineVersions(root))) assert.notEqual(v, original[id]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
