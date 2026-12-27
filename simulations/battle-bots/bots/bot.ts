import type { Rng, SoundRule } from "@reels/core";
import type { Blade, Bot, Fight } from "../fight";
import type { Scene } from "../scene";

export interface Turn<Own> {
  fight: Fight;
  me: Bot<Own>;
  /** The nearest rival, or null once the fight is over. */
  target: Bot | null;
  dt: number;
}

/**
 * Everything there is to say about one kind of bot: what it does, how it looks and how it sounds.
 * `Own` is what it has to remember during a fight.
 */
export interface BotKind<Own = unknown> {
  /** Also the start of the names of its events. */
  id: string;
  name: string;
  color: number;
  /** Pixels per second at the start. */
  speed: number;
  /**
   * How much harder it hits in a fight of only two. Some weapons live off a crowd: an axe that just turns finds
   * somebody among three rivals, but a gun keeps a single one away from it. 1 when left out.
   */
  duel?: number;
  start(rng: Rng): Own;
  /** Called at every step. Turns the weapon, fires it, and says how fast the bot wants to go. A strong `grip` gets it there sooner. */
  act(turn: Turn<Own>): { speed: number; grip?: number };
  /** Steel that cuts whoever it touches. The rules take care of the cutting. */
  blades?(me: Bot<Own>): Blade[];
  /** It ran into a wall. */
  bounced?(me: Bot<Own>, fight: Fight): void;
  /** 0 to 1: how much everything else goes dark for it. */
  spotlight?(me: Bot<Own>): number;
  /** Draws the weapon for one picture. */
  view(scene: Scene): (me: Bot<Own>, fight: Fight) => void;
  /** Sounds for what it says with `announce`. */
  sounds: Record<string, SoundRule>;
}

/** Keeps the type of what a bot remembers inside its own file. */
export const defineBot = <Own>(kind: BotKind<Own>): BotKind => kind as unknown as BotKind;
