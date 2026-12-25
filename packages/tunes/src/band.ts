import type { SoundCue } from "@reels/core";
import type { TuneId } from "./tunes";

/** What every band can do. Simulations get one from `either` and never need to know which. */
export interface Band {
  /** Its name in the "Music" setting. */
  title: string;
  /** Famous tunes that suit it, for bounces that each play the next note. */
  tunes: readonly Exclude<TuneId, "original">[];
  /** Semitones from C that it plays a song in. */
  key(song: number): number;
  /** What starts on the `pulse`th sixteenth note of a song. Intensity runs from 0 (calm) to 3 (final sprint). */
  play(song: number, pulse: number, intensity: number): SoundCue[];
  /** One of four members plays a note. They differ in sound and octave, so that you can hear who it is. */
  member(who: number, note: number, seconds: number): Extract<SoundCue, { note?: number }>;
  /** A soft note to hold under a melody. */
  pad(note: number, seconds: number): Extract<SoundCue, { note?: number }>;
  /** The countdown: `n` is 3, 2 or 1. */
  count(key: number, n: number): SoundCue[];
  go(key: number): SoundCue[];
  /** Someone gets ahead. */
  lead(key: number, pan: number): SoundCue[];
  /** Someone is out: the band stops for them. `last` is when only the winner is left. */
  flop(key: number, last: boolean): SoundCue[];
  /** The end of a video: everyone lands on the home chord. */
  finish(key: number): SoundCue[];
  /** A last word after that, for simulations that end on a chord of their own. */
  tag(key: number, delay: number): SoundCue[];
}
