import { pickHook, resolveParams } from "./runner";
import type { SimEvent, SimulationDefinition } from "./types";

/** Everything that decides how a video looks and sounds. The same recipe always gives the same video. */
export interface Recipe {
  sim: string;
  seed: number;
  /** Every setting, not only the chosen ones, so later changes to defaults do not matter. */
  params: Record<string, unknown>;
  hook: string;
}

export function makeRecipe(def: SimulationDefinition, seed: number, overrides: Record<string, unknown> = {}): Recipe {
  const params = resolveParams(def, seed, overrides);
  return { sim: def.id, seed, params, hook: pickHook(def, params, seed) };
}

/** When each kind of event happened, in seconds, to line up with where viewers leave. */
export function timelineOf(events: SimEvent[]): Record<string, number[]> {
  const timeline: Record<string, number[]> = {};
  for (const { type, time } of events) (timeline[type] ??= []).push(Math.round(time * 1000) / 1000);
  return timeline;
}
