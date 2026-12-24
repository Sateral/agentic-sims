import { resolveParams } from "./runner";
import type { SimulationDefinition } from "./types";

/** Parameters someone chose, least recently changed first. Everything else follows the seed. */
export type Overrides = Record<string, unknown>;

/**
 * Applies one choice on top of earlier ones. The new value always wins: an earlier choice that
 * contradicts it is released and goes back to following the seed. Releases as few as it can,
 * preferring the oldest.
 */
export function chooseParam(
  def: SimulationDefinition,
  seed: number,
  overrides: Overrides,
  key: string,
  value: unknown,
): { overrides: Overrides; released: string[] } {
  const earlier = Object.entries(overrides).filter(([k]) => k !== key);
  const without = (released: string[]) => ({ ...Object.fromEntries(earlier.filter(([k]) => !released.includes(k))), [key]: value });
  const keys = earlier.map(([k]) => k);
  // Nothing, then any single one, then the oldest two, three, and so on.
  const options = [[], ...keys.map((k) => [k]), ...keys.map((_, i) => keys.slice(0, i + 1)).slice(1)];
  for (const released of options) {
    const next = without(released);
    try {
      resolveParams(def, seed, next);
      return { overrides: next, released };
    } catch {
      // still contradictory
    }
  }
  throw new Error(`${key} cannot be ${String(value)}`);
}
