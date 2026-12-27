import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SURPRISE_IDS } from "../../../../simulations/battle-bots/surprises";
import { ATTACKS } from "../../../../simulations/territory-battle/settings";
import { WEAPON_IDS } from "../../../../simulations/territory-battle/weapons";
import { discoverSimulations } from "../../src/discover";
import { renderVideo, type RenderOptions } from "../../src/render";

// Small videos of every simulation, as nothing else runs the code that draws. They need a browser and take a while,
// so they are not part of `npm test`: run them with `npm run test:draw`.

async function render(options: RenderOptions) {
  const outDir = mkdtempSync(join(tmpdir(), "reels-draw-"));
  const lines: string[] = [];
  try {
    return { ...(await renderVideo({ scale: 0.25, preset: "ultrafast", video: { fps: 2 }, outDir, log: (line) => lines.push(line), ...options })), lines };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

for (const { def } of (await discoverSimulations()).values()) {
  test(`${def.id}: a whole video can be drawn`, async () => {
    const { frames, fileBytes, thumbnail, lines } = await render({ sim: def.id, seed: 1 });
    assert.ok(frames > 20 && fileBytes > 10_000 && thumbnail.length > 1000);
    assert.deepEqual(lines.filter((line) => line.includes("warning")), []);
  });
}

for (let from = 0; from < WEAPON_IDS.length; from += ATTACKS.length) {
  const weapons = WEAPON_IDS.slice(from, from + ATTACKS.length);
  test(`territory-battle: ${weapons.join(", ")} can be drawn`, async () => {
    await render({ sim: "territory-battle", seed: 1, params: { size: 121, ...Object.fromEntries(weapons.map((id, k) => [ATTACKS[k], id])) } });
  });
}

for (const id of SURPRISE_IDS) {
  test(`battle-bots: ${id} can be drawn`, async () => {
    const { timeline } = await render({ sim: "battle-bots", seed: 4, params: { surprise1: id, surprise2: "none", surprise3: "none" } });
    assert.ok(Object.keys(timeline).some((type) => type.startsWith(`${id}:`)), "it never came");
  });
}

test("a render ends with the reason when ffmpeg quits, instead of waiting forever", { timeout: 60_000 }, async () => {
  await assert.rejects(render({ sim: "marble-round", seed: 1, preset: "no-such-preset" }), /ffmpeg exited/);
});

test("a render can be stopped", { timeout: 60_000 }, async () => {
  const stop = new AbortController();
  await assert.rejects(render({ sim: "marble-round", seed: 1, signal: stop.signal, onProgress: () => stop.abort(new Error("enough")) }), /enough/);
});
