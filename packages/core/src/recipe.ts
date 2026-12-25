import { z } from "zod";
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

/**
 * A stored recipe for the code of today, which gives the same video as long as the simulation still plays it that way.
 * A setting that was added since gets the value videos had before there was such a choice: `before` in its `meta`, or else
 * its default. Never one that the seed picks, as a new recipe would. Settings that are gone are left out.
 */
export function restoreRecipe(def: SimulationDefinition, { seed, params, hook }: Omit<Recipe, "sim">): Recipe {
  const { properties = {} } = z.toJSONSchema(def.params, { io: "input" }) as { properties?: Record<string, { default?: unknown; before?: unknown }> };
  const all = Object.entries(properties).map(([key, setting]) => [key, key in params ? params[key] : "before" in setting ? setting.before : setting.default]);
  return { sim: def.id, seed, params: resolveParams(def, seed, Object.fromEntries(all)), hook };
}

/** When each kind of event happened, in seconds, to line up with where viewers leave. */
export function timelineOf(events: SimEvent[]): Record<string, number[]> {
  const timeline: Record<string, number[]> = {};
  for (const { type, time } of events) (timeline[type] ??= []).push(Math.round(time * 1000) / 1000);
  return timeline;
}
