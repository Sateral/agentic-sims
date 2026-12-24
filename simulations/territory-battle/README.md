# Territory battle

Fighters paint a circle square by square and over each other. Whoever holds too little of it is out, until one owns it all.
Now and then a weapon strikes.

## How a video comes about

1. **The battle is played in one go, before anything is drawn.** `fight()` in `battle.ts` goes turn by turn: every fighter
   paints one square, weapons strike when they are due, and whoever is below the bar goes out. The result is a list of moves.
2. **The clock plays that list back.** `logic.ts` spreads the moves over the length of the video, holds the picture when
   something big happens, and says when each sound plays.
3. **The picture follows.** `view.ts` draws whatever the clock has reached. It decides nothing.

All luck comes from the seed, so the same seed and settings always give the same video.

| File | Job |
| --- | --- |
| `battle.ts`, `board.ts`, `border.ts` | The rules, the circle, and a fast way to find where a fighter can paint next |
| `strokes.ts` | The shapes that fighters draw: bolts, bubbles, beams |
| `logic.ts` | The settings and the clock |
| `view.ts`, `fire.ts` | The picture, and ground that burns |
| `weapons/weapon.ts` | What a weapon has to say about itself |
| `weapons/index.ts` | The list of weapons |
| `weapons/cat.ts`, `nuke.ts`, ... | One file for each weapon (the cat's paw is drawn in `paw.ts`) |
| `weapons/effects.ts` | Glow, sparks, smoke and target marks for weapons to share |
| `weapons/schedule.ts` | When weapons strike |

## Adding a weapon

Write `weapons/laser-pointer.ts` and add it to the list in `weapons/index.ts`. That is all: the settings in the dashboard,
automatic videos, sounds, headlines, captions and tests follow from the list.

```ts
export const laserPointer = defineWeapon<{ x: number; y: number }>({
  name: "Laser pointer",
  picks: "anyone",                 // or "leader"
  seconds: 1,                      // the battle waits this long
  warning: 1.5,                    // seen coming this long before
  news: (target) => `${target} chased the dot!`,
  hooks: ["Wait for the laser pointer"],

  aim: (sight, rng) => placeIn(sight, 0.3, rng),         // where it strikes: the plan
  hits: (board, plan) => collect(board, (spot) => ...),  // which squares go, when, and how long the ground burns
  moments: () => [{ at: 0, sound: "zap", shake: 10 }],   // what is heard and felt
  sounds: { zap: { preset: "laser", note: 60, seconds: 0.5 } },
  view: (scene) => (plan, time) => { ... },              // draws one moment
});
```

- `aim`, `hits` and `moments` decide the battle, so they must not draw anything or remember anything.
- `view` is called with a time that is negative until the weapon strikes. Draw everything from the plan and that time alone.
- Bright means saturated colour, glow and sparks around what happens. No white screens, and nothing that blinks.

To take a weapon out of automatic videos, or stop offering it, remember that videos already made name it in their settings:
they cannot be made again once it is gone from the list.
