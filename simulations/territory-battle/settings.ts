/** What can be chosen for a video, and what a seed chooses. */
import { z } from "zod";
import type { Rng } from "@reels/core";
import { music, pickBand } from "@reels/tunes";
import { FIGHTER_IDS, fighterOf, FIGHTERS, type FighterId } from "./fighters";
import { WEAPON_IDS, WEAPONS, type WeaponId } from "./weapons";

export const SLOTS = ["first", "second", "third", "fourth"] as const;
/** The settings that say which weapons strike, in this order. */
export const ATTACKS = ["attack1", "attack2", "attack3", "attack4"] as const;
/** How many weapons an automatic video gets, each as likely as the others: usually one or two. */
const WEAPON_COUNTS = [0, 1, 1, 1, 2, 2, 2, 3];
/** One in so many automatic videos has a circle that breaks open. */
const BREAKS = 3;
const PAINT_STYLES = ["grow", "fade", "instant"] as const;
const CAST = FIGHTER_IDS.filter((id) => fighterOf(id).automatic);
export const THEMES = ["embers", "graphite", "bright", "dark"] as const;
const fighter = (value: FighterId, title: string) =>
  z.enum(FIGHTER_IDS).default(value).meta({ title, labels: Object.fromEntries(FIGHTER_IDS.map((id) => [id, FIGHTERS[id].name])) });

const attack = (title: string, description?: string) =>
  z.enum(["none", ...WEAPON_IDS]).default("none").meta({
    title,
    description,
    labels: { none: "Nothing", ...Object.fromEntries(WEAPON_IDS.map((id) => [id, WEAPONS[id].name])) },
  });

export const params = z.object({
  fighters: z.number().int().min(2).max(4).default(4).meta({ title: "Fighters" }),
  first: fighter("lightning", "Fighter 1"),
  second: fighter("bubbles", "Fighter 2"),
  third: fighter("rays", "Fighter 3"),
  fourth: fighter("rocket", "Fighter 4"),
  /** Only the starting spots are chosen; the battle always runs for real. */
  winner: z.enum(["any", ...SLOTS]).default("any").meta({
    title: "Winner",
    description: "Looks for starting spots this fighter wins from. The battle itself is never faked, so in rare matchups someone else wins.",
    labels: { any: "Anyone", first: "Fighter 1", second: "Fighter 2", third: "Fighter 3", fourth: "Fighter 4" },
  }),
  size: z.number().int().min(17).max(241).default(181).meta({ title: "Board size", description: "Squares across the circle." }),
  /** Seconds from GO until only one fighter is left, without the pauses at knockouts. */
  battleSeconds: z.number().min(10).max(48).default(36).meta({ title: "Battle length", unit: "s" }),
  attack1: attack("Attack 1", "Weapons strike in this order. When, and who gets hit, is luck."),
  attack2: attack("Attack 2"),
  attack3: attack("Attack 3"),
  attack4: attack("Attack 4"),
  /** Only for videos from before there were weapons, which had a cat that always came at the same times. */
  cats: z.number().int().min(0).max(2).default(0).meta({ title: "Cat attacks", hidden: true }),
  walls: z.enum(["solid", "break"]).default("solid").meta({
    title: "Circle",
    description: "It can break open in the middle of the battle, and then everyone fights over the whole screen. When is luck.",
    labels: { solid: "Holds", break: "Breaks open" },
    before: "solid",
  }),
  ending: z.enum(["cat", "plain", "flood"]).default("plain").meta({
    title: "Ending",
    description: "Once the winner owns the circle, a giant paw can come down on it, or the winner breaks out and covers the whole screen, unless the circle broke open long before.",
    labels: { cat: "The cat wins", plain: "The winner celebrates", flood: "The winner breaks out" },
  }),
  duel: z.enum(["surges", "even"]).default("surges").meta({
    title: "Final duel",
    description: "With surges, the last two take turns painting faster, so land swings back and forth.",
    labels: { surges: "Surges", even: "Even" },
    before: "even",
  }),
  rampages: z.enum(["on", "off"]).default("on").meta({
    title: "Rampages",
    description: "Now and then a fighter goes wild and paints four times as fast. Who and when is luck.",
    labels: { on: "Now and then", off: "Never" },
    before: "off",
  }),
  taken: z.enum(["safe", "open"]).default("safe").meta({
    title: "Taken squares",
    description: "Without a safe time, two fighters can get stuck swapping the same square.",
    labels: { safe: "Safe for a moment", open: "Can be taken back at once" },
    before: "open",
  }),
  lines: z.enum(["thin", "thick"]).default("thin").meta({
    title: "Lines",
    description: "Thin lines are erratic and cut everything to pieces. Thick ones swell after they strike, and are easier to follow.",
    labels: { thin: "Thin and erratic", thick: "Thick and clear" },
  }),
  paint: z.enum(PAINT_STYLES).default("grow").meta({
    title: "Square style",
    description: "How a square takes on a new colour.",
    labels: { grow: "Grow", fade: "Fade", instant: "Instant" },
  }),
  paintSeconds: z.number().min(0.1).max(1.5).default(0.4).meta({
    title: "Square speed",
    unit: "s",
    description: "How long growing or fading takes. Instant ignores it.",
  }),
  music,
  /** Picks the key, chords and pattern of the soundtrack. */
  song: z.number().int().min(0).max(999).default(0).meta({ title: "Song number" }),
  look: z.enum(THEMES).default("embers").meta({
    title: "Look",
    description: "In Embers, land that nobody fights over goes dim and only the borders stay lit.",
    labels: { embers: "Embers", graphite: "Graphite", bright: "Bright", dark: "First dark look" },
    before: "bright",
  }),
});
export type Params = z.infer<typeof params>;

/** The weapons of a video, in order. */
export const attacksOf = (p: Params) => ATTACKS.map((key) => p[key]).filter((id): id is WeaponId => id !== "none");
/** The fighters of a video, in order. */
export const castOf = (p: Params) => SLOTS.slice(0, p.fighters).map((slot) => p[slot]);

export function vary(rng: Rng): Partial<Params> {
  const pool = [...CAST];
  const draw = () => pool.splice(rng.int(0, pool.length - 1), 1)[0];
  const fighters = rng.pick([4, 4, 4, 3]);
  return {
    fighters,
    first: draw(),
    second: draw(),
    third: draw(),
    fourth: draw(),
    // These two were picked here once. The draws stay, so that every seed keeps its other values.
    ...(rng.next(), rng.next(), {}),
    ending: "cat",
    battleSeconds: rng.range(33, 39),
    song: rng.int(0, 999),
    paint: rng.pick(PAINT_STYLES),
    music: pickBand(rng),
    ...varyAttacks(rng),
    walls: rng.int(1, BREAKS) === 1 ? "break" : "solid",
  };
}

/** A few weapons or none, all different while there are enough of them. */
function varyAttacks(rng: Rng): Partial<Params> {
  const count = rng.pick(WEAPON_COUNTS);
  let bag: WeaponId[] = [];
  return Object.fromEntries(ATTACKS.map((key, k) => {
    if (k >= count) return [key, "none"];
    if (!bag.length) bag = [...WEAPON_IDS];
    return [key, bag.splice(rng.int(0, bag.length - 1), 1)[0]];
  }));
}

export function fit(params: Params, keep: ReadonlySet<string>): Params {
  const p = { ...params };
  // A video from before there were weapons gets none when it is made again, and a circle that holds.
  if (keep.has("cats")) {
    for (const key of ATTACKS) if (!keep.has(key)) p[key] = "none";
    if (!keep.has("walls")) p.walls = "solid";
  }
  // Without a cat in the battle, one at the end would come from nowhere, so the winner gets the last word.
  if (!p.cats && !attacksOf(p).includes("cat") && p.ending === "cat" && !keep.has("ending")) p.ending = "flood";
  if (p.winner !== "any" && SLOTS.indexOf(p.winner) >= p.fighters) {
    if (!keep.has("winner")) p.winner = "any";
    else if (!keep.has("fighters")) p.fighters = SLOTS.indexOf(p.winner) + 1;
    else throw new Error("The winner has to be one of the fighters");
  }
  // Kept fighters claim their place first; the others make way.
  const slots = SLOTS.slice(0, p.fighters);
  const taken = new Set<FighterId>();
  for (const slot of [...slots.filter((s) => keep.has(s)), ...slots.filter((s) => !keep.has(s))]) {
    if (taken.has(p[slot])) {
      if (keep.has(slot)) throw new Error("Every fighter needs its own algorithm");
      p[slot] = FIGHTER_IDS.find((id) => !taken.has(id) && !slots.some((s) => keep.has(s) && p[s] === id))!;
    }
    taken.add(p[slot]);
  }
  return p;
}
