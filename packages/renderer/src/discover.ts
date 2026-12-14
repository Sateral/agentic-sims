import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import type { SimulationDefinition } from "@reels/core";

export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
export const SIM_DIR = join(REPO_ROOT, "simulations");

export interface DiscoveredSim {
  def: SimulationDefinition;
  dir: string;
}

/** Loads every simulations/<folder>/index.ts. Adding a folder adds a simulation. */
export async function discoverSimulations(): Promise<Map<string, DiscoveredSim>> {
  const found = new Map<string, DiscoveredSim>();
  for (const entry of readdirSync(SIM_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(SIM_DIR, entry.name);
    const index = join(dir, "index.ts");
    if (!existsSync(index)) continue;
    const mod = await import(pathToFileURL(index).href);
    const def = mod.default as SimulationDefinition | undefined;
    if (!def?.id) throw new Error(`${index} must default-export defineSimulation({...})`);
    if (found.has(def.id)) throw new Error(`Two simulations share the id "${def.id}"`);
    found.set(def.id, { def, dir });
  }
  return found;
}

export async function getSimulation(id: string): Promise<DiscoveredSim> {
  const sims = await discoverSimulations();
  const sim = sims.get(id);
  if (!sim) throw new Error(`Unknown simulation "${id}". Known: ${[...sims.keys()].join(", ") || "none"}`);
  return sim;
}
