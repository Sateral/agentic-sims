import { makeRecipe, restoreRecipe, type Recipe, type SimulationDefinition } from "@reels/core";

// Every folder in /simulations with an index.ts. Only the logic runs here (checking settings and
// predicting endings), in the browser as well as on the server; drawing stays with the worker.
const modules = import.meta.glob("../../../simulations/*/index.ts", { eager: true, import: "default" }) as Record<string, SimulationDefinition>;

/** By name; a simulation keeps its color by this order. */
export const simulationList = Object.values(modules).sort((a, b) => a.name.localeCompare(b.name));

export const simulationDefs = new Map(simulationList.map((def) => [def.id, def]));

/**
 * What a render was made from, for today's code (see `restoreRecipe`). Null when its simulation is gone, or something it needs,
 * such as a weapon that no longer exists.
 */
export function storedRecipe(render: { sim: string; seed: number | null; params: Record<string, unknown> | null; hook: string | null; overrides: Record<string, unknown> }): Recipe | null {
  const { sim, seed, params, hook, overrides } = render;
  const def = simulationDefs.get(sim);
  if (!def || seed === null) return null;
  try {
    // The first renders did not record everything.
    return params && hook !== null ? restoreRecipe(def, { seed, params, hook }) : makeRecipe(def, seed, overrides);
  } catch {
    return null;
  }
}
