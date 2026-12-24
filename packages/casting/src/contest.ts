import type { Standing } from "@reels/core";

/** Standings are sampled this often, per second. */
export const SAMPLES = 10;
/** A lead must last this long to count, or two racers side by side would swap it all the time. */
const LEAD_HOLDS = 0.5;

/** Something a viewer would notice as a change in the contest. */
export interface Turn {
  time: number;
  text: string;
}

export interface Contest {
  turns: Turn[];
  leadChanges: number;
  /** Name of the winner, and the moment after which nobody else led again. */
  winner: string | null;
  settledAt: number | null;
}

/** Finds the turns in a contest: changes of the lead, knockouts and, without rivals, every step forward. */
export function readContest(standings: Standing[][]): Contest {
  const none: Contest = { turns: [], leadChanges: 0, winner: null, settledAt: null };
  if (standings.length === 0) return none;
  const turns: Turn[] = [];
  const timeOf = (i: number) => i / SAMPLES;

  if (standings[0].length === 1) {
    for (let i = 1; i < standings.length; i++) {
      const [now] = standings[i];
      if (now.score > standings[i - 1][0].score) turns.push({ time: timeOf(i), text: `${now.name}: ${Math.round(now.score * 100)}%` });
    }
    return { ...none, turns };
  }

  let leader: string | null = null;
  let settledAt: number | null = null;
  let leadChanges = 0;
  /** Who is in front now without having the lead yet, and since when. */
  let challenger = { name: "", since: 0 };
  for (let i = 0; i < standings.length; i++) {
    const now = standings[i];
    now.forEach((s, k) => {
      if (s.out && !standings[i - 1]?.[k].out) turns.push({ time: timeOf(i), text: `${s.name} is out` });
    });
    const still = now.filter((s) => !s.out);
    const best = Math.max(...still.map((s) => s.score));
    const first = still.filter((s) => s.score === best);
    // A tie leaves the lead where it is.
    if (first.length !== 1 || first[0].name === leader) {
      challenger.name = "";
      continue;
    }
    const { name } = first[0];
    if (challenger.name !== name) challenger = { name, since: i };
    const leaderIsOut = !still.some((s) => s.name === leader);
    if (timeOf(i - challenger.since) < LEAD_HOLDS && still.length > 1 && i < standings.length - 1) continue;
    if (leader !== null) {
      leadChanges++;
      if (!leaderIsOut) turns.push({ time: timeOf(challenger.since), text: `${name} takes the lead` });
    }
    leader = name;
    settledAt = timeOf(challenger.since);
    challenger.name = "";
  }
  turns.sort((a, b) => a.time - b.time);
  return { turns, leadChanges, winner: leader, settledAt };
}

export interface Wait {
  from: number;
  seconds: number;
}

/** Longest stretch without a turn, from the start until `end`. */
export function longestWait(turns: Turn[], end: number): Wait {
  const marks = [0, ...turns.map((t) => t.time).filter((t) => t < end), end];
  const waits = marks.slice(1).map((t, i) => ({ from: marks[i], seconds: t - marks[i] }));
  return waits.reduce((a, b) => (b.seconds > a.seconds ? b : a));
}
