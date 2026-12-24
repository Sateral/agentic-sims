import { GROUPS, PLATFORMS, RANGES, type Filters } from "@reels/services";

type Params = Record<string, string | string[] | undefined>;
const pick = <T extends string>(value: unknown, allowed: readonly T[]) =>
  allowed.find((a) => a === value);

/** Reads filters from the URL, ignoring anything unexpected. */
export function parseFilters(p: Params): Filters {
  return {
    range: pick(p.range, Object.keys(RANGES) as (keyof typeof RANGES)[]) ?? "30",
    sim: typeof p.sim === "string" && p.sim ? p.sim : undefined,
    platform: pick(p.platform, PLATFORMS),
    clip: pick(p.clip, ["with", "without"] as const),
    group: pick(p.group, Object.keys(GROUPS) as (keyof typeof GROUPS)[]) ?? "sim",
  };
}
