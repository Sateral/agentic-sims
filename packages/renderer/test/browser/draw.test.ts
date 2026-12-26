import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test("territory-battle: a circle that breaks open can be drawn", async () => {
  await render({ sim: "territory-battle", seed: 1, params: { size: 121, walls: "break" } });
});

test("a render ends with the reason when ffmpeg quits, instead of waiting forever", { timeout: 60_000 }, async () => {
  await assert.rejects(render({ sim: "marble-round", seed: 1, preset: "no-such-preset" }), /ffmpeg exited/);
});

test("a render can be stopped", { timeout: 60_000 }, async () => {
  const stop = new AbortController();
  await assert.rejects(render({ sim: "marble-round", seed: 1, signal: stop.signal, onProgress: () => stop.abort(new Error("enough")) }), /enough/);
});
