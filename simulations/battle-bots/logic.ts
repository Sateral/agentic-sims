import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";
import { music, pickBand } from "@reels/tunes";
import { BOT_IDS, BOTS, type BotId } from "./bots";
import { startFight, standing, stepFight, type Fight } from "./fight";

/** Seconds between two sixteenth notes at 120 BPM. */
const PULSE = 0.125;
/** Bots there is room for. */
const PLACES = ["first", "second", "third", "fourth"] as const;

const fighter = (id: BotId, title: string) =>
  z.enum(BOT_IDS).default(id).meta({ title, labels: Object.fromEntries(BOT_IDS.map((key) => [key, BOTS[key].name])) });

export const params = z.object({
  bots: z.number().int().min(2).max(PLACES.length).default(4).meta({ title: "Bots", description: "The last one standing wins." }),
  first: fighter("axe", "Bot 1"),
  second: fighter("sword", "Bot 2"),
  third: fighter("gun", "Bot 3"),
  fourth: fighter("laser", "Bot 4"),
  health: z.number().int().min(60).max(250).default(110).meta({ title: "Health", step: 10, description: "More health makes a longer fight." }),
  music,
});
export type Params = z.infer<typeof params>;

export function vary(rng: Rng): Partial<Params> {
  const left = [...BOT_IDS];
  const picked = PLACES.map(() => left.splice(rng.int(0, left.length - 1), 1)[0]);
  return { ...Object.fromEntries(PLACES.map((place, i) => [place, picked[i]])), music: pickBand(rng) };
}

/** No kind fights itself: a place that repeats another gets one that is still free. */
export function fit(p: Params, keep: ReadonlySet<string>): Params {
  const kept = PLACES.filter((place) => keep.has(place)).map((place) => p[place]);
  if (new Set(kept).size < kept.length) throw new Error("Each bot can only be in the fight once");
  const taken = new Set(kept);
  const fitted = { ...p };
  for (const place of PLACES) {
    if (keep.has(place)) continue;
    if (taken.has(p[place])) fitted[place] = BOT_IDS.find((id) => !taken.has(id))!;
    taken.add(fitted[place]);
  }
  return fitted;
}

export interface State {
  fight: Fight;
  song: number;
  pulse: number;
}

export function init(p: Params, { rng }: InitContext): State {
  const kinds = PLACES.slice(0, p.bots).map((place) => BOTS[p[place]]);
  return { fight: startFight(kinds, p.health, rng.fork("fight")), song: rng.int(0, 1e6), pulse: 0 };
}

export function step(state: State, { dt, time, emit }: StepContext): void {
  const { fight } = state;
  fight.emit = emit;
  const before = fight.winner;
  if (!before && time >= state.pulse * PULSE) {
    // The fewer are left, the wilder the music.
    const out = fight.bots.length - standing(fight).length;
    emit("beat", { pulse: state.pulse, intensity: Math.min(3, 1 + out), song: state.song });
    state.pulse++;
  }
  stepFight(fight, dt);
  if (fight.winner && !before) emit("win", { song: state.song, bot: fight.winner.index });
}

export const isFinished = (state: State) => state.fight.winner !== null;
