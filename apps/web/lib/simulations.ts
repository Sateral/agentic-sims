import type { SimulationDefinition } from "@reels/core";

// Every folder in /simulations with an index.ts. Only the logic runs here (checking settings and
// predicting endings), in the browser as well as on the server; drawing stays with the worker.
const modules = import.meta.glob("../../../simulations/*/index.ts", { eager: true, import: "default" }) as Record<string, SimulationDefinition>;

/** By name; a simulation keeps its color by this order. */
export const simulationList = Object.values(modules).sort((a, b) => a.name.localeCompare(b.name));

export const simulationDefs = new Map(simulationList.map((def) => [def.id, def]));
