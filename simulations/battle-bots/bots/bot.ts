import type { Rng, SoundRule } from "@reels/core";
import type { Layer, Lights, Pixi, Shape } from "@reels/drawing";
import type { Blade, Bot, Fight } from "../fight";

export interface Turn<Own> {
  fight: Fight;
  me: Bot<Own>;
  /** The nearest rival, or null once the fight is over. */
  target: Bot | null;
  dt: number;
}

/** What a bot may draw with. All of it is relative to the arena, not to the bot. */
export interface Scene {
  pixi: Pixi;
  /** Behind the bot's body. */
  layer: Layer;
  /** Lines and shapes that shine. Empty at the start of every picture. */
  shine: Shape;
  lights: Lights;
  /** A picture painted once, that can then be moved and turned. Its middle is at `[0, 0]` for the painter. */
  picture(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void): InstanceType<Pixi["Sprite"]>;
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
