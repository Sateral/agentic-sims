import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { discoverSimulations } from "@reels/renderer";
import { grabStills, probe, readAudio, readFrames, readLoudness, type Frames, type VideoInfo } from "./media";
import { chartsPage, PITCH_COLUMNS, shoot, stillsPage, type Still } from "./pages";
import { busiestArea, measurePicture } from "./picture";
import { compareReports, writeReport, type Review } from "./report";
import { measureSound, pitchMap } from "./sound";
import { matches, tellStory, type Manifest, type Story } from "./story";

export type { Review } from "./report";

/** Turns a finished video into pictures and numbers that can be judged without playing it. */
export async function reviewVideo(file: string, outDir: string, name = basename(file).replace(/\.\w+$/, "")): Promise<Review> {
  mkdirSync(outDir, { recursive: true });
  const info = await probe(file);
  const manifest = readManifest(file);
  const [frames, samples, loudness, story] = await Promise.all([
    readFrames(file),
    info.hasAudio ? readAudio(file) : null,
    info.hasAudio ? readLoudness(file) : null,
    manifest ? replay(manifest) : null,
  ]);
  info.seconds = pictureSeconds(info, frames);
  const sound = samples && loudness ? { ...measureSound(samples), ...loudness } : null;
  const review: Review = { name, file, info, manifest, picture: measurePicture(frames), sound, story };

  await shoot([
    { file: join(outDir, "1-opening.jpg"), html: await openingPage(review) },
    { file: join(outDir, "2-timeline.jpg"), html: await timelinePage(review) },
    { file: join(outDir, "3-moments.jpg"), html: await momentsPage(review, frames) },
    { file: join(outDir, "4-charts.jpg"), html: chartsPage(name, info.seconds, review.picture, sound, samples && pitchMap(samples, PITCH_COLUMNS), story) },
  ]);
  writeFileSync(join(outDir, "report.md"), writeReport(review));
  return review;
}

/** Puts several videos side by side: how different would they look to someone who gets them one after another? */
export async function compareVideos(reviews: Review[], outDir: string): Promise<void> {
  const rows = await Promise.all(
    reviews.map(async ({ name, file, info }) => ({ name, width: 150, stills: await stills(file, info, evenly(info.seconds, 8), 150) })),
  );
  await shoot([{ file: join(outDir, "compare.jpg"), html: stillsPage("Side by side", "The same share of the way through each video.", rows) }]);
  writeFileSync(join(outDir, "compare.md"), compareReports(reviews));
}

function readManifest(file: string): Manifest | null {
  const path = file.replace(/\.\w+$/, ".json");
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Manifest) : null;
}

/** Plays the simulation of a video again, or returns null if it no longer gives the same result. */
async function replay(manifest: Manifest): Promise<Story | null> {
  const sim = (await discoverSimulations()).get(manifest.sim);
  if (!sim) return null;
  try {
    const story = tellStory(sim.def, { seed: manifest.seed, params: manifest.params, video: manifest.video });
    return matches(story, manifest) ? story : null;
  } catch {
    return null; // settings that this version no longer accepts
  }
}

/** Sound can run on after the last picture, and there is nothing to show from there on. */
export const pictureSeconds = (info: VideoInfo, frames: Frames) => Math.min(info.seconds, frames.count / frames.fps);

const evenly = (seconds: number, count: number) => Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * seconds);

async function stills(file: string, info: VideoInfo, times: number[], width: number, note?: (t: number) => string | undefined): Promise<Still[]> {
  // Seeking to the very end finds no frame.
  const inside = times.map((t) => Math.min(Math.max(0, t), info.seconds - 2 / info.fps));
  const images = await grabStills(file, inside, width);
  return images.map((image, i) => ({ image, time: inside[i], note: note?.(inside[i]) }));
}

async function openingPage({ name, file, info }: Review): Promise<string> {
  const all = await stills(file, info, [0, 0.25, 0.5, 1, 1.5, 2, 2.5, 3], 340);
  return stillsPage(
    `${name}: the opening`,
    "Most people who leave do it here. The first picture also shows roughly what the apps cover.",
    [{ width: 340, stills: all.slice(0, 4) }, { width: 340, stills: all.slice(4) }],
    true,
  );
}

async function timelinePage({ name, file, info, story }: Review): Promise<string> {
  const PER_ROW = 8;
  const count = Math.min(24, Math.max(PER_ROW, Math.ceil(info.seconds / 2 / PER_ROW) * PER_ROW));
  const every = info.seconds / count;
  const all = await stills(file, info, evenly(info.seconds, count), 190, (t) => {
    const turns = story?.turns.filter((turn) => Math.abs(turn.time - t) <= every / 2) ?? [];
    return turns.length > 2 ? `${turns.length} turns` : turns.map((turn) => turn.text).join(", ");
  });
  const rows = Array.from({ length: count / PER_ROW }, (_, r) => ({ width: 190, stills: all.slice(r * PER_ROW, (r + 1) * PER_ROW) }));
  return stillsPage(`${name}: from start to end`, `One picture every ${every.toFixed(1)} s.`, rows);
}

const FRAMES = 8;
const APART = 0.1;

/** Bursts of pictures a tenth of a second apart show how things move, which single pictures cannot. */
async function momentsPage({ name, file, info, manifest, picture, story }: Review, frames: Frames): Promise<string> {
  const end = manifest?.finishTime ?? info.seconds;
  // The finale nearly always has the most of everything, and gets its own row.
  const peak = (values: number[], except = -Infinity) => {
    let best = 1;
    for (let s = 1; s < end * 0.85 - 1; s++) if (Math.abs(s - except) > 1 && values[s] > (Math.abs(best - except) > 1 ? values[best] : -1)) best = s;
    return best;
  };
  const busiest = peak(picture.touched);
  const wait = story && story.standings.length > 0 ? story.longestWait : null;
  const turn = story?.turns.filter((t) => t.time < end - 1).at(-1);
  const moments = [
    { what: "Most movement", at: busiest },
    { what: "Most blinking", at: peak(picture.flash, busiest) },
    wait ? { what: "Middle of the longest wait", at: wait.from + wait.seconds / 2 } : { what: "Halfway", at: info.seconds / 2 },
    turn ? { what: `Late turn: ${turn.text}`, at: turn.time - 0.3 } : { what: "The end", at: end - 0.4 },
  ];
  const rows = await Promise.all(
    moments.map(async ({ what, at }) => {
      const times = Array.from({ length: FRAMES }, (_, i) => Math.min(at + i * APART, info.seconds - 2 / info.fps));
      const area = busiestArea(frames, at, at + FRAMES * APART);
      const [whole, zoomed] = await Promise.all([stills(file, info, times, 150), grabStills(file, times, 150, area)]);
      return [
        { name: what, width: 150, stills: whole },
        { name: "Zoomed in on the busiest part", width: 150, stills: zoomed.map((image, i) => ({ image, time: times[i] })) },
      ];
    }),
  );
  if (picture.stuck) {
    const { from, seconds, x, y } = picture.stuck;
    const [across, down] = [0.16, 0.09];
    const place = (at: number, size: number) => Math.max(0, Math.min(1 - size, at - size / 2));
    const times = Array.from({ length: FRAMES }, (_, i) => from + seconds / 2 + i * APART);
    const area = { x: place(x, across), y: place(y, down), width: across, height: down };
    const images = await grabStills(file, times, 150, area);
    rows.push([{ name: `Same spot switching colours for ${seconds} s`, width: 150, stills: images.map((image, i) => ({ image, time: times[i] })) }]);
  }
  return stillsPage(`${name}: movement up close`, "Pictures a tenth of a second apart.", rows.flat());
}
