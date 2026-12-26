# Territory battle

Fighters paint a circle square by square and over each other. Whoever holds too little of it is out, until one owns it all.
Now and then a weapon strikes: automatic videos have usually one or two, sometimes none or three. And now and then a fighter
goes on a rampage and paints four times as fast, so that somebody is ahead early on. In one of three automatic videos the circle does not hold: it cracks, bursts, and everyone
fights on over the whole screen.

## How a video comes about

1. **The battle is played in one go, before anything is drawn.** `fight()` in `battle.ts` goes turn by turn: every fighter
   paints one square, weapons strike when they are due, and whoever is below the bar goes out. The result is a list of moves.
2. **The clock plays that list back.** `logic.ts` spreads the moves over the length of the video, holds the picture when
   something big happens, and says when each sound plays.
3. **The picture follows.** `view.ts` draws whatever the clock has reached. It decides nothing.

All luck comes from the seed, so the same seed and settings always give the same video.

| File | Job |
| --- | --- |
| `settings.ts` | What can be chosen, and what a seed chooses |
| `search.ts` | Finds the battle for the settings: where everyone starts |
| `battle.ts` | The rules: whose turn it is, when weapons strike and who is out |
| `ground.ts`, `board.ts` | Who holds which square and what can be painted, on the circle or the whole screen |
| `fighters/fighter.ts` | What a fighter has to say about itself |
| `fighters/index.ts` | The list of fighters |
| `fighters/strokes.ts`, `walk.ts`, `nearest.ts` | Three ways to move that fighters share: drawing shapes, going on from a tile, taking the nearest |
| `fighters/border.ts` | A fast way to find the nearest tile |
| `rampage.ts` | Who goes on a rampage, and when: luck |
| `breakout.ts` | When the circle breaks open: luck. How fast everyone paints after that, and what it sounds like |
| `logic.ts` | The clock |
| `view.ts`, `fire.ts`, `glow.ts` | The picture, ground that burns, and light on new land |
| `wall.ts` | The wall around a circle that breaks: cracks, light, and pieces that fly off |
| `flood.ts` | The ending of a battle without the cat: the winner breaks out of the circle and covers the screen |
| `weapons/weapon.ts` | What a weapon has to say about itself |
| `weapons/index.ts` | The list of weapons |
| `weapons/cat.ts`, `nuke.ts`, ... | One file for each weapon (the cat's paw is drawn in `paw.ts`) |
| `weapons/effects.ts` | Glow, sparks and smoke from `@reels/drawing`, and target marks for weapons to share |
| `weapons/schedule.ts` | When weapons strike |

## When the circle breaks open

- There are two boards, the circle and the screen, on one grid, so a square has the same number on both. `battle.ts` goes over
  from one to the other between two turns, and `logic.ts` does so when the clock gets there. Always ask the board what is on it.
- `board.width` is the width of the circle on both, and lengths follow from it. `board.area` is the number of squares in the
  circle, and times are counted in it. Only shares of the land use `board.tiles.length`.
- Every fighter `enter`s once more, with the land it has, and draws on the bigger board as if it were new. So a fighter does not
  need to know about any of this.
- The land needed to stay in goes on from the same number of squares, so nobody goes out because the circle broke.

## Adding a fighter

Write `fighters/comet.ts` and add it at the end of the list in `fighters/index.ts`. That is all: the settings in the
dashboard, automatic videos, colours, names, captions and tests follow from the list.

```ts
export const comet: Fighter = {
  name: "Comet",
  style: "Falls from above",       // two words below its name
  colors: { embers: 0x7ff0e0, graphite: 0x74d6ca, bright: 0x1b8f86, dark: 0x1b8f86 },
  automatic: true,                 // fights in automatic videos
  ...draws({
    pens: 3,                       // strokes it draws at the same time
    reach: 0.07,                   // how far they get into a rival's land
    plan: ({ width, xOf, yOf, line }) => ({ to }) => {
      const path: number[] = [];
      line(path, xOf(to), 0, xOf(to), yOf(to));   // the squares it goes over, in order
      return path;
    },
  }),
};
```

- A fighter only says which square it would like next. The rules decide when it is its turn, what it may paint and when it
  is out, so no fighter can cheat. Everyone paints one square per turn, and rampages come to everyone alike; fast or strong
  fighters do not exist.
- One that does not draw shapes gives `enter` instead: see `bfs.ts` and `spiral.ts` for short ones.
- The "Lines" setting can ask for thick lines. A fighter that draws thin ones says how with `thick: { pens, reach }` and calls
  `swell` on its path; see `lightning.ts`. Leave thin lines as they are, because videos already made use them.
- Take all luck from the `rng` it is given, and sines and angles from `maths`.
- Viewers know a fighter by its colour and the way it moves, so keep both once it has been in a video.
- A new fighter in automatic videos changes which fighters a seed picks. Videos already made name theirs in their settings
  and stay as they are.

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
