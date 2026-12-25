/** The "Music" setting, and sound rules that follow it. */
import { z } from "zod";
import { createRng, track, type Rng, type SimEvent, type SoundCue, type SoundRule } from "@reels/core";
import type { Band } from "./band";
import { COMPUTER } from "./computer";
import { ORCHESTRAS } from "./orchestra";
import { SILLY } from "./silly";
import { getTune, REST } from "./tunes";

const BANDS = { computer: COMPUTER, ...SILLY, ...ORCHESTRAS };
type BandId = keyof typeof BANDS;
const IDS = Object.keys(BANDS) as BandId[];

/** Calm stays the default, because videos made before this setting existed had that. */
export const music = z.enum(["calm", ...IDS]).default("calm").meta({
  title: "Music",
  labels: { calm: "Calm", ...Object.fromEntries(IDS.map((id) => [id, BANDS[id].title])) },
});
export type Music = z.infer<typeof music>;

/** For automatic videos: made-up instruments are funnier than recorded ones, and singing computers are eerie. */
const AUTOMATIC: BandId[] = ["computer", "cats", "kazoo", "recorder"];
export const pickBand = (rng: Rng): BandId => rng.pick(AUTOMATIC);

/** Uses `calm` when the music setting says so, and the band that it names otherwise. */
export const either =
  (calm: SoundRule, played: (ev: SimEvent, band: Band, index: number, params: Record<string, unknown>) => SoundCue[]): SoundRule =>
  (ev, index, params) => {
    const band = BANDS[params.music as BandId];
    if (band) return played(ev, band, index, params);
    return typeof calm === "function" ? calm(ev, index, params) : calm;
  };

const num = (ev: SimEvent, key: string) => Number(ev.data?.[key] ?? 0);
/** Semitones from C that the band plays the song of this event in. */
export const keyOf = (ev: SimEvent, band: Band) => band.key(num(ev, "song"));

/** One sixteenth note of the band, for `beat` events with { pulse, intensity, song } as in `track`. */
export const beat = either(track.beat, (ev, band) =>
  band.play(num(ev, "song"), num(ev, "pulse"), num(ev, "intensity")).map((cue) => ("hush" in cue ? cue : { ...cue, music: true })));

export const count = either(track.count, (ev, band) => band.count(keyOf(ev, band), num(ev, "n")));
export const go = either(track.go, (ev, band) => band.go(keyOf(ev, band)));
export const resolve = either(track.resolve, (ev, band) => band.finish(keyOf(ev, band)));

/** Which note of a famous tune the `i`th bounce plays. */
export function bounceTune(band: Band, song: number, i: number): number {
  const rng = createRng(song, "bounce");
  const notes = getTune(rng.pick(band.tunes), rng.int(-3, 1), rng).notes.filter((n) => n.pitch !== REST);
  return notes[i % notes.length].pitch;
}
