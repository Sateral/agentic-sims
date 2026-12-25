import { bfs } from "./bfs";
import { bubbles } from "./bubbles";
import { dfs } from "./dfs";
import type { Fighter } from "./fighter";
import { hunter } from "./hunter";
import { lightning } from "./lightning";
import { random } from "./random";
import { rays } from "./rays";
import { rim } from "./rim";
import { rocket } from "./rocket";
import { snake } from "./snake";
import { spiral } from "./spiral";
import { swirl } from "./swirl";

/**
 * Every fighter there is. The settings, automatic videos and pictures all follow from this list. Seeds pick from it
 * by position, so new ones go at the end.
 */
export const FIGHTERS = { lightning, bubbles, rays, snake, swirl, rocket, bfs, random, dfs, hunter, spiral, rim } satisfies Record<string, Fighter>;

export type FighterId = keyof typeof FIGHTERS;
export const FIGHTER_IDS = Object.keys(FIGHTERS) as [FighterId, ...FighterId[]];

export const fighterOf = (id: FighterId): Fighter => FIGHTERS[id];

/** Whose colour each fighter wears: its own, unless its twin fights too. */
export function wears(ids: FighterId[]): FighterId[] {
  const twinOf = (id: FighterId) => fighterOf(id).twin as FighterId | undefined;
  const taken = new Set(ids.map((id) => twinOf(id) ?? id));
  return ids.map((id) => {
    const twin = twinOf(id);
    if (!twin || !ids.includes(twin)) return id;
    const spare = FIGHTER_IDS.find((other) => !twinOf(other) && !taken.has(other))!;
    taken.add(spare);
    return spare;
  });
}
