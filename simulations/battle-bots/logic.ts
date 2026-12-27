import { z } from "zod";
import type { InitContext, Rng, StepContext } from "@reels/core";
import { music, pickBand } from "@reels/tunes";
import { BOT_IDS, BOTS, type BotId } from "./bots";
import { startFight, standing, stepFight, type Fight } from "./fight";
import { SURPRISE_IDS, SURPRISES, type SurpriseId } from "./surprises";

/** Seconds between two sixteenth notes at 120 BPM. */
const PULSE = 0.125;
/** Bots there is room for. */
const PLACES = ["first", "second", "third", "fourth"] as const;
/** The settings that say what comes in, in this order. */
export const VISITS = ["surprise1", "surprise2", "surprise3"] as const;
/** How many surprises an automatic video gets, each as likely as the others: usually one or two. */
const VISIT_COUNTS = [0, 1, 1, 1, 2, 2, 2, 3];
/** Health that gives a fight of so many bots a good length, unless somebody chooses it. The fewer there are, the more each can take. */
const HEALTH: Record<number, number> = { 2: 280, 3: 240, 4: 200 };

const fighter = (id: BotId, title: string) =>
  z.enum(BOT_IDS).default(id).meta({ title, labels: Object.fromEntries(BOT_IDS.map((key) => [key, BOTS[key].name])) });

const surprise = (title: string, description?: string) =>
  z.enum(["none", ...SURPRISE_IDS]).default("none").meta({
    title,
    description,
    labels: { none: "Nothing", ...Object.fromEntries(SURPRISE_IDS.map((id) => [id, SURPRISES[id].name])) },
  });

export const params = z.object({
  bots: z.number().int().min(2).max(PLACES.length).default(4).meta({ title: "Bots", description: "The last one standing wins." }),
  first: fighter("axe", "Bot 1"),
  second: fighter("sword", "Bot 2"),
  third: fighter("gun", "Bot 3"),
  fourth: fighter("laser", "Bot 4"),
  health: z.number().int().min(60).max(300).default(200).meta({ title: "Health", step: 10, description: "More health makes a longer fight." }),
  late: z.number().int().min(10).max(38).default(36).meta({
    title: "Sudden death",
    unit: "s",
    description: "From then on hits hurt more and more, so that every fight ends.",
    before: 24,
  }),
  repair: z.number().min(0).max(1).default(0.6).meta({
    title: "Repair",
    step: 0.1,
    description: "The share of its full health a bot gets back for knocking another one out.",
    before: 0,
  }),
  matched: z.boolean().default(true).meta({
    title: "Even duels",
    description: "In a fight of two, the weapon that is worse in a duel hits harder.",
    before: false,
  }),
  surprise1: surprise("Surprise 1", "Something stupid comes in and gets in the way. When, and whom it hits, is luck."),
  surprise2: surprise("Surprise 2"),
  surprise3: surprise("Surprise 3"),
  music,
});
export type Params = z.infer<typeof params>;

export function vary(rng: Rng): Partial<Params> {
  const left = [...BOT_IDS];
  const picked = PLACES.map(() => left.splice(rng.int(0, left.length - 1), 1)[0]);
  const bots = rng.int(2, PLACES.length);
  return { bots, ...Object.fromEntries(PLACES.map((place, i) => [place, picked[i]])), music: pickBand(rng), ...varySurprises(rng) };
}

/** A few surprises or none, all different. */
function varySurprises(rng: Rng): Partial<Params> {
  const count = rng.pick(VISIT_COUNTS);
  const bag = [...SURPRISE_IDS];
  return Object.fromEntries(VISITS.map((key, i) => [key, i < count ? bag.splice(rng.int(0, bag.length - 1), 1)[0] : "none"]));
}

/** Health goes with the number of bots. No kind fights itself: a place that repeats another gets one that is still free. */
export function fit(p: Params, keep: ReadonlySet<string>): Params {
  const kept = PLACES.filter((place) => keep.has(place)).map((place) => p[place]);
  if (new Set(kept).size < kept.length) throw new Error("Each bot can only be in the fight once");
  const taken = new Set(kept);
  const fitted = { ...p, health: keep.has("health") ? p.health : HEALTH[p.bots] };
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
  const surprises = VISITS.map((key) => p[key]).filter((id): id is SurpriseId => id !== "none").map((id) => SURPRISES[id]);
  return { fight: startFight(kinds, { health: p.health, late: p.late, repair: p.repair, matched: p.matched, surprises }, rng.fork("fight")), song: rng.int(0, 1e6), pulse: 0 };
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
