import { parseArgs } from "node:util";
import { enqueueRender, queue } from "./queue";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { seed: { type: "string" }, param: { type: "string", multiple: true }, clip: { type: "string" } },
});
const params = Object.fromEntries(
  (values.param ?? []).map((kv) => {
    const [k, v] = kv.split("=");
    return [k, Number.isFinite(Number(v)) && v !== "" ? Number(v) : v];
  }),
);
const seed = values.seed && values.seed !== "auto" ? Number(values.seed) : null;
const row = await enqueueRender({ sim: positionals[0] ?? "", seed, params, clip: values.clip });
console.log(`Queued render ${row.id} (${row.sim}, seed ${row.seed ?? "auto"}). Run "npm run worker" to process it.`);
await (await queue()).stop({ graceful: false });
process.exit(0);
