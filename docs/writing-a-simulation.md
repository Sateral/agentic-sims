# Writing a simulation

A simulation is a folder in `simulations/` with an `index.ts` that default-exports `defineSimulation`.
Nothing else needs registering. `simulations/ring-escape` is a complete example.
The territory battle takes fighters and weapons as plug-ins of its own; see `simulations/territory-battle/README.md`.

```ts
import { z } from "zod";
import { defineSimulation } from "@reels/core";

export default defineSimulation({
  id: "my-sim",                 // unique; used on the command line and in file names
  name: "My simulation",
  params: z.object({            // every field needs a default: params.parse({}) must work
    balls: z.number().int().min(1).max(8).default(3).meta({ title: "Balls" }),
  }),
  vary: (rng) => ({ balls: rng.int(2, 5) }),   // optional per-seed variation
  video: { maxSeconds: 60, tailSeconds: 2.5 },  // optional; defaults to 1080x1920 at 60 fps

  init(params, { rng, width, height }) { return { /* state */ }; },
  step(state, { dt, time, rng, emit }) {
    // advance by dt seconds (always 1/240); call emit("hit", { ... }) for things that make sound
  },
  isFinished(state) { return false; },

  view({ pixi, stage, width, height, params, rng }) {
    const g = new pixi.Graphics();
    stage.addChild(g);
    return {
      update(state, frame) {
        // redraw from state; frame.events holds this frame's events for effects
      },
    };
  },

  sounds: {
    hit: { preset: "pop", note: 72 },                         // fixed sound
    bounce: (event, i) => ({ preset: "marimba", note: 60 + (i % 12) }), // or computed per event
  },
  hooks: ["Who wins with {balls} balls?"],   // caption pool; {param} placeholders are filled in
});
```

## Rules

- **Deterministic only.** Use the `rng` you are given, never `Math.random`, `Date` or `performance.now`.
  For sines, angles and distances use `maths` from `@reels/core`: the last digit of `Math.sin` differs between Node and
  Chrome, and that can change who wins. Only `view.ts`, which just draws, may use `Math.sin` and the like.
  `npm test` runs every simulation twice per seed and fails if anything differs.
- **Logic and drawing stay apart.** `init`, `step` and `isFinished` must not touch PixiJS; only `view` draws.
  This lets `npm run scan` run thousands of seeds in seconds without a browser.
- **Use the `pixi` module passed to `view`**, not an import of `pixi.js`, so simulations load in plain Node.
- Physics can be anything: hand-written, a WebAssembly engine such as Rapier, or a grid algorithm.

## Parameters in the dashboard

The dashboard builds its form from `params`, and plays the simulation through before you can render it.

- Give every number `.min()` and `.max()` (they become the ends of a slider) and, after `.default()`, a label:
  `.meta({ title: "Ball size", unit: "px", step: 0.5, description: "..." })`.
- For a choice, name the options with `labels: { bfs: "BFS" }`. `hidden: true` keeps a technical value out of the form.
- Videos that are already posted must stay the way they are. When a new setting changes how a video plays out or looks, say what
  it was like before with `before: "none"` in its `meta`. Without that, old videos get the default.
- If some values only work together, add `fit(params, keep)`. It changes the parameters *not* in `keep` until
  everything works, and throws only when the kept ones contradict each other. See `ring-escape/logic.ts`.
- `finishWindow: [25, 55]` is the length to aim for. With `pace: { param: "gapDeg", values: [14, 20, ...] }`,
  other values of that parameter are tried when no seed ends inside it.

`npm test` moves every parameter to its extremes and through random combinations, and fails if any of them break.

## Skipping dull runs

Automatic videos are left to chance: the first run of a good length is taken. A knockout may come early or late, and that
is part of the game. With `standings` (see Reviewing) and `casting`, only really dull runs are skipped:

```ts
casting: { dull: 0.3, keep: ["first", "second"] },
```

`packages/casting/src/drama.ts` scores three things: pace (no long wait without a lead change, knockout or step forward),
swing (how far behind the winner once was) and finale (how late it is decided). Set `dull` so that about one run in ten
falls below it (`npm run scan -- my-sim --count 200` lists the scores), and check that knockouts and endings stay as spread
out as without it. `keep` lists parameters that a skip must not change; use it for anything that decides what kind of video
it is. After 6 dull runs in a row the least dull one is taken.

## Drawing

`@reels/drawing` has what views need again and again. Look there before writing a helper, and move one there rather than
copying it from another simulation:

- `label(pixi, text, size, color)` in the bundled font "Bricolage Grotesque" (weights 600 and 800), and `fitted(text, width)`
  for a headline that must not run off the screen.
- `clamp`, `ramp`, `easeOut`, `smooth` for motion, and `mix`, `heatColor`, `driftingColor` for colour.
- `makeLights` for glow, `drawSparks`, `drawCloud` for fire and smoke, and `makeConfetti` for the winner.

The hook caption is drawn for you; set `ownsHook: true` to draw `ctx.hook` yourself. `npm run test:draw` makes a small video of
every simulation, which is the only check that runs a view.

## Dark and bright

Most people scroll at night, so videos are dark unless asked otherwise. To offer both, add `look` from `@reels/core` to
`params` and read `params.look` in the view. Only the view: the same seed must play out the same in both looks.
A simulation with looks of its own, like the territory battle, lists them in its own `look` setting under the same rule.

- Dark is a neutral near-black with `CHALK` (from `@reels/drawing`) instead of white. No large white areas, and no flashes.
- Light up what is happening now and let the rest fade to `DIM`, like embers. It shows people where to look.
- Deep colours vanish on it, so give those a lighter stand-in and check that no two look alike.

## Music

Automatic videos have silly music, without singing: people find that eerie. Add `music` from `@reels/tunes` to `params` and `music: pickBand(rng)` as the last line of `vary`.

- With a clock: emit `beat` for every sixteenth note at 120 BPM with `{ pulse, intensity, song }` and use the rules `beat`, `count`,
  `go` and `resolve` from `@reels/tunes`. Raise `intensity` (0 to 3) as the video gets tenser; 3 doubles the speed of the tune.
- Without one: let events play the next note of a tune, with a different `band.member` for each contestant.
- `either(calm, (ev, band) => ...)` makes a rule that follows the setting. `Band` (`packages/tunes/src/band.ts`) lists what every band
  can do, such as `flop` when someone is out. To add a band, write one more of those and name it in `music.ts`. A cue with `{ hush: 1 }` stops the music for a second, which makes a
  knockout or a joke land. Mark cues that should stop with `music: true`.

Every video is brought to about -14 LUFS, so set `gain` for the balance between sounds, not for the volume.

## Reviewing

`npm run review -- my-sim --seed auto` renders a quick draft and lays it out as pictures and measurements
(see `.claude/skills/review-video/SKILL.md`). To let it find lead changes, dull stretches and the moment the
result is settled, tell it who is winning:

```ts
standings: (state) => state.racers.map((r) => ({ name: r.name, score: r.progress, out: r.out, color: 0xe8413c })),
```

`score` runs from 0 to 1 and must mean the same for everyone. With a goal but no rivals, return one entry with the progress so far.

## Sound presets

Effects: `pluck`, `marimba`, `pop`, `shatter`, `chime`, `kick`, `whoosh`. Music: `pad`, `bass`, `keys`, `hat`, `snap`.
Silly: `voice` (sings a syllable, `say: "doo"`), `meow`, `kazoo`, `tuba`, `trombone`, `recorder`, `accordion`, `honk`, `boing`,
`slide` (negative `seconds` go down), `wood`, `splash`, `beep`.
Weapons: `boom`, `bang`, `pump`, `laser`, `charge`, `siren`, `crackle`.
All are synthesized. `{ instrument: "tuba", note, seconds }` plays a recorded instrument instead; `Instrument` in
`packages/core/src/types.ts` lists them. Those are single notes under a free licence (`packages/audio/NOTICES.md`), so nobody can
claim a video for its music. Keep it that way: no meme clips, and tunes in `@reels/tunes` must be long out of copyright or our own. Add `reverb: 0.3` to a sound to place it in a room.
`note` is a MIDI number (60 = middle C). For your own samples use `{ file: "sounds/hit.wav" }`, relative to the
simulation folder; files must be 16-bit, 48 kHz WAV. Playing in the browser (dashboard, `npm run preview`) only
supports the built-in sounds so far.
