import { parseArgs } from "node:util";
import { endingOf, pickSeed } from "@reels/casting";
import { DEFAULT_FINISH_WINDOW, type SimulationDefinition } from "@reels/core";
import { discoverSimulations, getSimulation } from "./discover";
import { parseParam } from "./params";
import { renderVideo } from "./render";

const HELP = `Simulation Reels

  npm run sims                                   list simulations
  npm run scan   -- <sim> [--from 1] [--count 200] [--min s] [--max s]
  npm run render -- <sim> [--seed 42 | --seed auto] [--param key=value ...]
                         [--fps 60] [--max-seconds 60] [--out dir] [--min s] [--max s]
                         [--preset medium]   (x264 preset; ultrafast..veryslow)
                         [--encoder x264|amf|nvenc]   (amf = AMD GPU, nvenc = NVIDIA GPU)
                         [--count 60]        (runs to compare for --seed auto)

--seed auto plays many seeds without drawing them and renders the most dramatic one that finishes between
--min and --max seconds. The dashboard chooses the same way.
`;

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
    return [Number(values.min ?? min), Number(values.max ?? max)] as [number, number];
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
      const [from, count] = [Number(values.from ?? 1), Number(values.count ?? 200)];
      const endings = Array.from({ length: count }, (_, i) => endingOf({ ...def, finishWindow: [min, max] }, from + i, params)).filter((e) => e !== null);
      const good = endings.filter((e) => e.fits).sort((a, b) => b.drama.score - a.drama.score);
      const percent = (n: number) => `${Math.round(n * 100)}%`.padStart(4);
      for (const { seed, finishTime, drama } of good.slice(0, 30)) {
        console.log(
          `seed ${String(seed).padStart(6)}  finishes at ${finishTime.toFixed(1)} s  drama ${percent(drama.score)}` +
            `  (pace ${percent(drama.pace)}, swing ${percent(drama.swing)}, finale ${percent(drama.finale)})`,
        );
      }
      const times = endings.map((e) => e.finishTime).sort((a, b) => a - b);
      const median = times.length ? times[Math.floor(times.length / 2)].toFixed(1) : "-";
      console.log(`\n${good.length}/${count} seeds finish within ${min}-${max} s; ${count - endings.length} never finish; median ${median} s`);
      return;
    }
    case "render": {
      const sim = positionals[0] ?? "";
      const { def } = await getSimulation(sim);
      let seed: number;
      let tuned = {};
      if (!values.seed || values.seed === "auto") {
        const [min, max] = windowFor(def);
        const casting = values.count ? { ...def.casting, runs: Number(values.count) } : def.casting;
        const result = pickSeed({ ...def, finishWindow: [min, max], casting }, Math.floor(Math.random() * 1e6), params);
        if (!result.ending?.fits) throw new Error(`No run finishes within ${min}-${max} s; widen --min/--max or compare more with --count`);
        ({ tuned } = result);
        seed = result.ending.seed;
        console.log(`Picked seed ${seed} (finishes at ${result.ending.finishTime.toFixed(1)} s, drama ${Math.round(result.ending.drama.score * 100)}%)`);
      } else {
        seed = Number(values.seed);
      }
      const out = await renderVideo({
        sim,
        seed,
        params: { ...params, ...tuned },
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
