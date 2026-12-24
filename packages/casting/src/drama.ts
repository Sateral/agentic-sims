import type { Standing } from "@reels/core";
import { longestWait, readContest, SAMPLES, type Contest } from "./contest";

/** How much a run would make a viewer want to see the end. Only used to skip dull runs, never to
 * look for the best. Everything is from 0 to 1; compare only within one simulation. */
export interface Drama {
  score: number;
  /** Something that matters keeps happening. */
  pace: number;
  /** With rivals, how far behind the winner once was. Alone, the biggest step forward within a second. */
  swing: number;
  /** With rivals, how late it is decided. Alone, whether the last step takes long enough to be tense. */
  finale: number;
}

const NONE: Drama = { score: 0, pace: 0, swing: 0, finale: 0 };

/** 0 at `from`, 1 at `to`, straight in between. */
const ramp = (value: number, from: number, to: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));

/** Judges the standings of a run, sampled `SAMPLES` times a second until it finished at `end` seconds. */
export function dramaOf(standings: Standing[][], end: number): Drama {
  if (standings.length === 0) return NONE;
  const contest = readContest(standings);
  const { pace, swing, finale } = standings[0].length > 1 ? withRivals(standings, contest, end) : alone(standings, contest, end);
  return { score: 0.4 * pace + 0.35 * swing + 0.25 * finale, pace, swing, finale };
}

/** A wait of 4 s is fine and one of 12 s loses people. */
const paceOf = (wait: number) => ramp(wait, 12, 4);

function withRivals(standings: Standing[][], contest: Contest, end: number): Omit<Drama, "score"> {
  let behind = 0;
  for (const now of standings) {
    const winner = now.find((s) => s.name === contest.winner);
    if (!winner) continue;
    behind = Math.max(behind, ...now.filter((s) => !s.out).map((s) => s.score - winner.score));
  }
  return {
    pace: paceOf(longestWait(contest.turns, end).seconds),
    swing: ramp(behind, 0, 0.4),
    finale: ramp((contest.settledAt ?? 0) / end, 0.3, 0.9),
  };
}

function alone(standings: Standing[][], { turns }: Contest, end: number): Omit<Drama, "score"> {
  // The wait for the last step is the climax, so it does not count as a dull stretch.
  const last = turns.at(-2)?.time ?? 0;
  const jump = Math.max(...standings.map(([now], i) => now.score - standings[Math.max(0, i - SAMPLES)][0].score));
  return {
    pace: paceOf(longestWait(turns, last).seconds),
    swing: ramp(jump, 0.05, 0.25),
    finale: Math.min(ramp(end - last, 0.5, 2.5), ramp(end - last, 10, 5)),
  };
}
