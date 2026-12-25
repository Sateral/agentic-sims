import { maths, type Rng, type SimEvent, type SoundCue } from "@reels/core";
import { either } from "@reels/tunes";
import { FREE, type Board } from "../board";
import { makePaw, PAUSE, PAW, PEEK, SWAT_SECONDS, VISIT_SECONDS, type Swat, type Visit } from "./paw";
import { collect, defineWeapon, spotOf, type Hit, type Sight, type Spot } from "./weapon";

/** Outside the screen from every side the arm may come from. */
const SHOULDER = 2.6;
/** Half the length of a swat. */
const HALF = 0.62;
/** How far each swat is from the middle of the two; they overlap a little. */
const OFFSET = 0.18;

/** When a swat starts. */
const startOf = (swat: number) => swat * (SWAT_SECONDS + PAUSE);
/** The other way round of `swatProgress`: when the paw is that far. */
const swatTime = (progress: number) => maths.acos(1 - 2 * progress) / Math.PI;

/** Where a place is, seen from a shoulder. */
function from(shoulder: Spot, { x, y }: Spot): { reach: number; angle: number } {
  return { reach: maths.hypot(x - shoulder.x, y - shoulder.y), angle: maths.atan2(y - shoulder.y, x - shoulder.x) };
}

/** How far along its way (0 to 1) a swat passes over a place, or -1 if it does not. */
function passes(swat: Swat, reach: number, angle: number): number {
  if (Math.abs(reach - swat.reach) > PAW / 2) return -1;
  let turned = angle - swat.from;
  while (turned > Math.PI) turned -= 2 * Math.PI;
  while (turned < -Math.PI) turned += 2 * Math.PI;
  const progress = turned / (swat.to - swat.from);
  return progress <= 1 ? progress : -1;
}

/** Tiles fly off the way the paw moves. */
const hits = (board: Board, { shoulder, swats }: Visit): Hit[] =>
  collect(board, (spot) => {
    const { reach, angle } = from(shoulder, spot);
    for (let k = 0; k < swats.length; k++) {
      const progress = passes(swats[k], reach, angle);
      if (progress >= 0) return { at: startOf(k) + swatTime(progress) * SWAT_SECONDS, push: angle + (Math.sign(swats[k].to - swats[k].from) * Math.PI) / 2 };
    }
    return null;
  });

/** About how many tiles are looked at to compare swats. A fine board has far more than it takes to tell. */
const SAMPLE = 2000;

/** Aims for the leader's land, and prefers swats that leave everybody more than `needed` tiles. */
function aim({ board, owner, land, target, needed }: Sight, rng: Rng): Visit {
  const every = Math.ceil(board.tiles.length / SAMPLE);
  const looked = board.tiles.filter((tile, k) => k % every === 0 && owner[tile] !== FREE);
  let best: Visit | null = null;
  let most = -Infinity;
  // Any side but the top, where the arm would hide who has how much.
  const sides = Array.from({ length: 4 }, () => rng.range(-0.25, Math.PI + 0.25));
  const first = rng.pick([-1, 1]);
  for (const side of sides) {
    const shoulder = { x: SHOULDER * maths.cos(side), y: SHOULDER * maths.sin(side) };
    const taken = looked.map((tile) => ({ tile, ...from(shoulder, spotOf(board, tile)) }));
    for (let reach = SHOULDER - 0.75; reach <= SHOULDER + 0.75; reach += 0.15) {
      for (const shift of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const angle = side + Math.PI + shift / reach;
        const swat = (r: number, way: number): Swat => ({ reach: r, from: angle - (way * HALF) / r, to: angle + (way * HALF) / r });
        const swats = [swat(reach + OFFSET, first), swat(reach - OFFSET, -first)];
        const lost = land.map(() => 0);
        for (const at of taken) if (swats.some((one) => passes(one, at.reach, at.angle) >= 0)) lost[owner[at.tile]] += every;
        // Losing a whole piece of land is a shock; clearing free tiles is not. Nobody should go out by a paw alone.
        const doomed = land.filter((l, i) => l > needed && l - lost[i] <= needed * 1.1).length;
        const value = lost[target] - 0.3 * lost.reduce((a, b) => a + b, -lost[target]) - 1000 * doomed;
        if (value > most) [most, best] = [value, { shoulder, swats }];
      }
    }
  }
  return best!;
}

const panOf = (ev: SimEvent) => Number(ev.data?.pan ?? 0);

/** The paw hits the board. */
const swat = either(calmSwat, (ev, band) => [
  // The band stops dead when the paw comes down.
  { hush: 0.4 },
  { preset: "whoosh", gain: 0.16, pan: panOf(ev) },
  { preset: "kick", gain: 0.7, reverb: 0.2 },
  { preset: "boing", note: 45, gain: 0.5, pan: panOf(ev) },
  // Someone in the band has an opinion about it, and in a cat choir that is a cat.
  { ...band.member(1, 62, 0.35), gain: 0.4, pan: panOf(ev), delay: 0.12 },
]);

function calmSwat(ev: SimEvent): SoundCue[] {
  return [
    { preset: "whoosh", gain: 0.45, pan: panOf(ev) },
    { preset: "kick", gain: 0.7, reverb: 0.2 },
  ];
}

export const cat = defineWeapon<Visit>({
  name: "Cat",
  picks: "leader",
  seconds: VISIT_SECONDS,
  warning: PEEK,
  news: (target) => `The cat hates ${target}!`,
  hooks: ["Wait for the cat", "The cat picks on the leader", "Who survives the cat?"],
  aim,
  hits,
  moments: ({ shoulder, swats }) =>
    swats.map(({ reach, from }, k) => ({ at: startOf(k), sound: "swat", pan: Math.max(-0.6, Math.min(0.6, shoulder.x + reach * maths.cos(from))) })),
  sounds: { swat },
  view: ({ pixi, sky, radius, edge, dark }) => makePaw(pixi, sky, radius, edge, dark).show,
});
