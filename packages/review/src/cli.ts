import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pickSeed } from "@reels/casting";
import { getSimulation, parseParam, renderVideo, REPO_ROOT } from "@reels/renderer";
import { compareVideos, reviewVideo, type Review } from "./index";

const HELP = `Turn videos into pictures and numbers that Claude can judge

  npm run review -- video.mp4 [more.mp4 ...]
  npm run review -- <sim> [--seed 5 --seed 9 | --seed auto] [--param key=value ...]

A simulation is first rendered as a half-size draft. Several videos are also put side by side.
Results land in out/review/<name>/. Read .claude/skills/review-video/SKILL.md for how to judge them.
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      seed: { type: "string", multiple: true, default: ["auto"] },
      param: { type: "string", multiple: true },
      out: { type: "string", default: join(REPO_ROOT, "out", "review") },
    },
  });
  if (positionals.length === 0) return console.log(HELP);

  const reviews: Review[] = [];
  const review = async (file: string, name: string) => {
    reviews.push(await reviewVideo(file, resolve(values.out, name), name));
    console.log(`Reviewed ${name}: ${resolve(values.out, name)}`);
  };
  for (const target of positionals) {
    if (existsSync(target)) {
      await review(resolve(target), basename(target).replace(/\.\w+$/, ""));
      continue;
    }
    for (const seed of values.seed) {
      const draft = await renderDraft(target, seed, parseParam(values.param), values.out);
      await review(draft.file, draft.name);
    }
  }
  if (reviews.length > 1) {
    await compareVideos(reviews, resolve(values.out));
    console.log(`Side by side: ${resolve(values.out, "compare.jpg")} and compare.md`);
  }
}

async function renderDraft(sim: string, wanted: string, params: Record<string, unknown>, out: string) {
  const { def } = await getSimulation(sim);
  const { ending, tuned } = wanted === "auto"
    ? pickSeed(def, Math.floor(Math.random() * 1e6), params)
    : { ending: { seed: Number(wanted) }, tuned: {} };
  if (!ending || !Number.isInteger(ending.seed)) throw new Error(`No usable seed for "${wanted}"`);
  const { seed } = ending;
  const name = `${def.id}-seed${seed}`;
  const { file } = await renderVideo({
    sim, seed, params: { ...params, ...tuned }, scale: 0.5, video: { fps: 30 }, preset: "ultrafast",
    outDir: resolve(out, name), fileName: "draft.mp4",
  });
  return { file, name };
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
