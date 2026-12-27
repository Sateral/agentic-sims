import type { SimEvent, SoundCue, SoundRule } from "@reels/core";
import { resolve } from "@reels/tunes";
import { BOTS } from "./bots";
import { SURPRISES } from "./surprises";

const pan = (ev: SimEvent) => (Number(ev.data?.x ?? 540) - 540) / 900;

/** Places every sound where it happens. */
const placed = (cues: (ev: SimEvent) => SoundCue[]): SoundRule => (ev) => cues(ev).map((cue) => ("hush" in cue ? cue : { pan: pan(ev), ...cue }));

export const hit = placed(({ data }) => {
  if (data?.force === "light") return [{ preset: "wood", note: 60, gain: 0.2 }];
  const huge = data?.force === "huge";
  return [{ preset: "snap", gain: huge ? 0.9 : 0.7 }, { preset: "kick", gain: huge ? 0.9 : 0.65 }, { preset: "shatter", gain: huge ? 0.3 : 0.16 }];
});

export const clash = placed(() => [{ preset: "chime", note: 91, gain: 0.4, reverb: 0.3 }, { preset: "snap", gain: 0.8 }]);

export const bump = placed(({ data }) => [{ preset: "wood", note: 48, gain: Math.min(0.55, Number(data?.speed) / 1600) }]);

/** The music holds its breath for a knockout. */
export const out = placed(() => [{ hush: 0.6 }, { preset: "boom", gain: 0.9, reverb: 0.3 }, { preset: "shatter", gain: 0.4 }]);

/** Bolted back together. */
export const mend = placed(() => [0, 1, 2].map((i) => ({ preset: "chime", note: 74 + 5 * i, gain: 0.35, delay: 0.35 + i * 0.09 })));

/** The winner's chord waits until the last explosion is over. */
export const win: SoundRule = (ev, index, params) => {
  const cues = typeof resolve === "function" ? resolve(ev, index, params) : resolve;
  return [cues ?? []].flat().map((cue) => ("hush" in cue ? cue : { ...cue, delay: (cue.delay ?? 0) + 0.5 }));
};

/** What each kind of bot and each surprise says for itself. */
export const own = Object.fromEntries(
  [...Object.values(BOTS), ...Object.values(SURPRISES)].flatMap(({ id, sounds }) => Object.entries(sounds).map(([what, rule]) => [`${id}:${what}`, rule])),
);
