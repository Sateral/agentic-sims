import type { SoundRule } from "@reels/core";
import type { Layer } from "@reels/drawing";
import type { Fight } from "../fight";
import type { Scene } from "../scene";

/** A surprise while it is there. `Own` is what it has to remember. */
export interface Visit<Own = unknown> {
  kind: Surprise;
  /** Seconds since it came. */
  time: number;
  own: Own;
}

export interface Turn<Own> {
  fight: Fight;
  visit: Visit<Own>;
  dt: number;
}

export interface SurpriseScene extends Scene {
  /** Lies on the floor, below all bots. */
  ground: Layer;
}

/**
 * Something stupid that comes in from outside and gets in the way of the fight. Each one is a single file in this
 * folder that says what it does, how it looks and how it sounds. The rules, the settings and the picture only know
 * this contract, so adding a surprise means writing its file and naming it in `index.ts`. README.md shows how.
 *
 * Whom it hits is luck, never whoever is ahead.
 */
export interface Surprise<Own = unknown> {
  /** Also the start of the names of its events. */
  id: string;
  /** In the settings. */
  name: string;
  /** Headline while it is there. */
  news: string;
  /** Of the light where it hits. */
  color: number;
  /** How long it stays. */
  seconds: number;
  /** It comes. All luck comes from `fight.rng`. */
  start(fight: Fight): Own;
  /** Called at every step, once the bots have moved. */
  act(turn: Turn<Own>): void;
  /** 0 to 1: how much everything else goes dark for it. */
  spotlight?(visit: Visit<Own>): number;
  /** Called once. What it returns draws one picture. */
  view(scene: SurpriseScene): (visit: Visit<Own>, fight: Fight) => void;
  /** Sounds for what it says with `tell`. */
  sounds: Record<string, SoundRule>;
}

/** Keeps the type of what a surprise remembers inside its own file. */
export const defineSurprise = <Own>(surprise: Surprise<Own>): Surprise => surprise as unknown as Surprise;

/** What can be seen and felt where something happens: a wave this large, so many sparks, and how far the picture shakes, in pixels. */
export interface Impact {
  ring?: number;
  sparks?: number;
  shake?: number;
}

/** Something to hear, and perhaps to see and feel, at a place. */
export function tell(fight: Fight, { kind }: Visit<any>, what: string, { x, y }: { x: number; y: number }, impact: Impact = {}): void {
  fight.emit(`${kind.id}:${what}`, { x, y, color: kind.color, ...impact });
}

/** Whether something that happens at `from`, and then `every` so many seconds, falls into the step that just ended. */
export function due(time: number, dt: number, from: number, every = Infinity): boolean {
  if (time <= from) return false;
  const count = (at: number) => Math.ceil((at - from) / every);
  return time - dt <= from || count(time) > count(time - dt);
}
