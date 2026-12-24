import { parseArgs } from "node:util";
import { makeRecipe, resolveParams, searchSeed } from "@reels/core";
import { engineVersions } from "@reels/core/version";
import { getSimulation, REPO_ROOT } from "@reels/renderer";
import { closeQueue, queueRender } from "@reels/services";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { seed: { type: "string" }, param: { type: "string", multiple: true }, clip: { type: "string" } },
});
const chosen = Object.fromEntries(
  (values.param ?? []).map((kv) => {
    const [k, v] = kv.split("=");
    return [k, Number.isFinite(Number(v)) && v !== "" ? Number(v) : v];
  }),
);
const { def } = await getSimulation(positionals[0] ?? "");

resolveParams(def, 1, chosen); // stops here if a setting is wrong

let seed = Number(values.seed);
let overrides: Record<string, unknown> = chosen;
if (!values.seed || values.seed === "auto") {
  // The same search as the dashboard's form.
  const search = searchSeed(def, Math.floor(Math.random() * 1e6), chosen);
  let next = search.next();
  while (!next.done) next = search.next();
  const { ending, tuned } = next.value;
  if (!ending) throw new Error(`${def.name} never finishes in time with these settings`);
  seed = ending.seed;
  overrides = { ...chosen, ...tuned };
}

const row = await queueRender({
  recipe: makeRecipe(def, seed, overrides),
  overrides,
  engineVersion: engineVersions(REPO_ROOT)[def.id],
  clip: values.clip,
});
console.log(`Queued render ${row.id} (${row.sim}, seed ${row.seed}). Run "npm run worker" to process it.`);
await closeQueue();
process.exit(0);
