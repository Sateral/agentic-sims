import { parseArgs } from "node:util";
import { DEFAULT_FINISH_WINDOW, type SimulationDefinition } from "@reels/core";
import { discoverSimulations, getSimulation } from "./discover";
import { renderVideo } from "./render";
import { pickSeed, scanSeeds } from "./scan";

const HELP = `Simulation Reels

  npm run sims                                   list simulations
  npm run scan   -- <sim> [--from 1] [--count 200] [--min s] [--max s]
  npm run render -- <sim> [--seed 42 | --seed auto] [--param key=value ...]
                         [--fps 60] [--max-seconds 60] [--out dir] [--min s] [--max s]
                         [--preset medium]   (x264 preset; ultrafast..veryslow)
                         [--encoder x264|amf|nvenc]   (amf = AMD GPU, nvenc = NVIDIA GPU)

--seed auto scans seeds and renders the first one that finishes between --min and --max seconds.
`;

function parseParam(raw: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const item of raw) {
    const eq = item.indexOf("=");
    if (eq < 1) throw new Error(`--param expects key=value, got "${item}"`);
    const value = item.slice(eq + 1);
    const num = Number(value);
    out[item.slice(0, eq)] = value === "true" ? true : value === "false" ? false : Number.isFinite(num) && value !== "" ? num : value;
  }
  return out;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      seed: { type: "string" },
      param: { type: "string", multiple: true },
      fps: { type: "string" },
      "max-seconds": { type: "string" },
      out: { type: "string" },
      preset: { type: "string" },
      encoder: { type: "string" },
      from: { type: "string" },
      count: { type: "string" },
      min: { type: "string" },
      max: { type: "string" },
    },
  });
  const windowFor = (def: SimulationDefinition) => {
    const [min, max] = def.finishWindow ?? DEFAULT_FINISH_WINDOW;
    return [Number(values.min ?? min), Number(values.max ?? max)] as const;
  };
  const params = parseParam(values.param);

  switch (command) {
    case "list": {
      for (const { def } of (await discoverSimulations()).values()) {
        console.log(`${def.id.padEnd(20)} ${def.name}${def.description ? ` - ${def.description}` : ""}`);
      }
      return;
    }
    case "scan": {
      const { def } = await getSimulation(positionals[0] ?? "");
      const [min, max] = windowFor(def);
      const hits = scanSeeds(def, Number(values.from ?? 1), Number(values.count ?? 200), params);
      const good = hits.filter((h) => h.finishTime !== null && h.finishTime >= min && h.finishTime <= max);
      const unfinished = hits.filter((h) => h.finishTime === null).length;
      for (const h of good.slice(0, 30)) console.log(`seed ${String(h.seed).padStart(6)}  finishes at ${h.finishTime!.toFixed(1)} s`);
      const times = hits.flatMap((h) => (h.finishTime === null ? [] : [h.finishTime])).sort((a, b) => a - b);
      const median = times.length ? times[Math.floor(times.length / 2)].toFixed(1) : "-";
      console.log(`\n${good.length}/${hits.length} seeds finish within ${min}-${max} s; ${unfinished} never finish; median ${median} s`);
      return;
    }
    case "render": {
      const sim = positionals[0] ?? "";
      const { def } = await getSimulation(sim);
      let seed: number;
      if (!values.seed || values.seed === "auto") {
        const [min, max] = windowFor(def);
        const from = Math.floor(Math.random() * 1e6);
        const hit = pickSeed(scanSeeds(def, from, 500, params), min, max);
        if (!hit) throw new Error(`No seed in ${from}..${from + 500} finishes within ${min}-${max} s; widen --min/--max`);
        seed = hit.seed;
        console.log(`Picked seed ${seed} (finishes at ${hit.finishTime!.toFixed(1)} s)`);
      } else {
        seed = Number(values.seed);
      }
      const out = await renderVideo({
        sim,
        seed,
        params,
        outDir: values.out,
        preset: values.preset,
        encoder: values.encoder as "x264" | "amf" | "nvenc" | undefined,
        video: {
          ...(values.fps ? { fps: Number(values.fps) } : {}),
          ...(values["max-seconds"] ? { maxSeconds: Number(values["max-seconds"]) } : {}),
        },
      });
      console.log(`\nDone in ${out.renderSeconds.toFixed(0)} s: ${out.file}`);
      console.log(`${out.frames} frames, ${out.seconds.toFixed(1)} s, finished at ${out.finishTime?.toFixed(1) ?? "never"} s`);
      return;
    }
    default:
      console.log(HELP);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
