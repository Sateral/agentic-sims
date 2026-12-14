import type { SimulationDefinition } from "@reels/core";

// Every folder in /simulations with an index.ts is picked up automatically.
const modules = import.meta.glob<{ default: SimulationDefinition }>("../../../simulations/*/index.ts", { eager: true });

export const simulations: Record<string, SimulationDefinition> = {};
for (const mod of Object.values(modules)) {
  const def = mod.default;
  if (!def?.id) continue;
  if (simulations[def.id]) throw new Error(`Two simulations share the id "${def.id}"`);
  simulations[def.id] = def;
}
