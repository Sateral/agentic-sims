import type { VideoInfo } from "./media";
import type { PictureStats } from "./picture";
import type { SoundStats } from "./sound";
import type { Manifest, Story } from "./story";

export interface Review {
  name: string;
  file: string;
  info: VideoInfo;
  manifest: Manifest | null;
  picture: PictureStats;
  sound: (SoundStats & { lufs: number; peakDb: number }) | null;
  /** Null without a manifest, or when the simulation has changed since the render. */
  story: Story | null;
}

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const percent = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
const s = (t: number) => `${t.toFixed(1)} s`;

/** The numbers that are worth comparing between videos. */
export function keyNumbers({ info, picture, sound, story }: Review): [string, string][] {
  const end = story?.finishTime ?? info.seconds;
  const contest = story && story.standings.length > 0 ? story : null;
  const rows: [string, string][] = [
    ["Length", s(info.seconds)],
    ["Screen changing, per second (median)", percent(median(picture.touched))],
    ["Screen blinking, per second (median)", percent(median(picture.flash), 2)],
    ["Settled picture replaced within 5 s (median)", percent(median(picture.fresh.filter(Number.isFinite)), 0)],
  ];
  if (sound) {
    rows.push(
      ["Hits and notes per second", (sound.onsets.length / info.seconds).toFixed(1)],
      ["Sound between 2 and 6 kHz", percent(sound.sharp)],
      ["Loudness", `${sound.lufs} LUFS, peak ${sound.peakDb} dB`],
    );
  }
  if (contest) {
    rows.push(["Turns in the contest", String(contest.turns.length)]);
    rows.push(["Longest wait for a turn", `${s(contest.longestWait.seconds)}, from ${s(contest.longestWait.from)}`]);
  }
  if (contest?.winner) {
    rows.push(["Lead changes", String(contest.leadChanges)]);
    rows.push(["Winner ahead for good", `from ${s(contest.settledAt!)} (${percent(contest.settledAt! / end, 0)} of the way)`]);
  }
  if (story?.physics) rows.push(["Bounce spread (0 = one material)", story.physics.bounceSpread.toFixed(2)]);
  return rows;
}

/**
 * Things worth a closer look. The limits come from measuring our own videos, on both sides of what was
 * liked and disliked, so they point at places to look and do not decide whether a video is good.
 */
export function findProblems({ info, picture, sound, story }: Review): string[] {
  const found: string[] = [];
  const end = story?.finishTime ?? info.seconds;

  if (story && story.standings.length === 0) found.push("The simulation reports no contest: nobody can win or lose, so ask what a viewer is waiting for.");
  if (story && story.standings.length > 0) {
    const { from, seconds } = story.longestWait;
    if (seconds > 5) found.push(`Nothing changes in the contest for ${s(seconds)}, from ${s(from)} to ${s(from + seconds)}.`);
    if (story.settledAt !== null && story.settledAt < end * 0.5) {
      found.push(`${story.winner} is ahead for good from ${s(story.settledAt)}, so the last ${s(end - story.settledAt)} may feel decided.`);
    }
    const first = story.standings[0];
    const start = story.standings.findIndex((now) => now.some((one, i) => one.score !== first[i].score)) / 10;
    if (start > 1) found.push(`The contest only starts at ${s(start)}.`);
  }
  const physics = story?.physics;
  if (physics?.copy && physics.copy.distance < 0.02) {
    found.push(`Two moving objects follow the same path${physics.copy.delay ? `, ${s(physics.copy.delay)} apart` : ""}. A viewer sees the same thing again.`);
  }
  if (physics && physics.flights > 20 && (physics.bounceSpread > 0.2 || physics.pullSpread > 0.1)) {
    found.push(`Bounces do not follow one rule (spread ${physics.bounceSpread.toFixed(2)}, real physics stays under 0.1), which looks staged.`);
  }

  const touched = median(picture.touched);
  const blink = median(picture.flash);
  if (touched < 0.03) found.push(`Very little moves: in a typical second only ${percent(touched)} of the screen changes. That can work for a calm first part, but not without a big moment after it.`);
  if (blink > 0.01 && blink > touched * 0.1) found.push(`Blinking all the time: ${percent(blink)} of the screen flashes in a typical second, ${percent(blink / touched, 0)} of everything that changes.`);
  else if (blink > touched * 0.055) found.push(`Small blinks: ${percent(blink / touched, 0)} of what changes flashes brighter or darker first. Check the zoomed rows in 3-moments.jpg.`);
  if (picture.stuck) {
    const { from, seconds, x, y } = picture.stuck;
    found.push(`One spot keeps switching colours for ${s(seconds)} from ${s(from)}, ${percent(x, 0)} from the left and ${percent(y, 0)} from the top. Look at its row in 3-moments.jpg: a counter is fine, two rivals stuck swapping a square are not.`);
  }
  // Three flashes a second over a quarter of the central view is the WCAG limit; on a phone that is about 6% of the screen.
  const strobe = picture.strobe.findIndex((v) => v > 0.06);
  if (strobe >= 0) found.push(`Seizure risk: more than three flashes a second over ${percent(picture.strobe[strobe])} of the screen at ${strobe} s.`);

  if (!sound) found.push("There is no sound.");
  else {
    const rate = sound.onsets.length / info.seconds;
    if (rate > 8) found.push(`${rate.toFixed(0)} separate sounds a second, too many to hear as music. Likely tiring.`);
    if (sound.sharp > 0.06) found.push(`A lot of the sound is sharp: ${percent(sound.sharp)} of it lies between 2 and 6 kHz.`);
    if (sound.silence.seconds >= 0.5 && sound.silence.from + sound.silence.seconds < info.seconds - 0.2) {
      found.push(`Silence for ${s(sound.silence.seconds)} from ${s(sound.silence.from)}.`);
    }
    if (sound.lufs < -20) found.push(`Quiet: ${sound.lufs} LUFS, while the apps play at about -14.`);
    if (sound.lufs > -11) found.push(`Loud: ${sound.lufs} LUFS, while the apps play at about -14.`);
    if (sound.peakDb > -0.5) found.push(`The loudest moments may distort (peak ${sound.peakDb} dB).`);
  }
  if (story?.finishTime && info.seconds - story.finishTime > 3) found.push(`The video runs on for ${s(info.seconds - story.finishTime)} after the finish.`);
  return found;
}

export function writeReport(review: Review): string {
  const { manifest, story } = review;
  const facts = manifest
    ? `Simulation \`${manifest.sim}\`, seed ${manifest.seed}, caption "${manifest.hook}".`
    : "No render data next to this file, so only picture and sound were measured.";
  const stale = manifest && !story ? "\n\nThe simulation has changed since this video was made, so its contest and physics could not be replayed." : "";
  const problems = findProblems(review);
  const turns = story && story.standings.length > 0
    ? `\n## Turns in the contest\n\n${story.turns.map((t, i) => `${i + 1}. ${s(t.time)}: ${t.text}`).join("\n") || "None."}\n`
    : "";
  return `# ${review.name}

${facts}${stale}

Look at the pictures before you read on: 1-opening.jpg, 2-timeline.jpg, 3-moments.jpg, 4-charts.jpg.

## Worth a closer look

${problems.map((p) => `- ${p}`).join("\n") || "Nothing stood out in the measurements. That does not make the video good."}

## Measurements

| | |
|---|---|
${keyNumbers(review).map(([name, value]) => `| ${name} | ${value} |`).join("\n")}
${turns}`;
}

export function compareReports(reviews: Review[]): string {
  const columns = reviews.map((r) => new Map(keyNumbers(r)));
  const names = [...new Set(columns.flatMap((c) => [...c.keys()]))];
  return `# Side by side

| | ${reviews.map((r) => r.name).join(" | ")} |
|---|${reviews.map(() => "---|").join("")}
${names.map((n) => `| ${n} | ${columns.map((c) => c.get(n) ?? "-").join(" | ")} |`).join("\n")}
| Worth a closer look | ${reviews.map((r) => findProblems(r).length).join(" | ")} |
`;
}
