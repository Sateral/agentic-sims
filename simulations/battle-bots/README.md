# Battle bots

Steel bots fight in a closed arena, and the last one standing wins. Each kind of bot has its own weapon. Nothing is
decided beforehand: where the bots start, which way they go and when they attack all come from the seed.

Now and then something stupid comes in from outside and gets in the way: a train, somebody's mouse cursor, a giant magnet, a
disco break. Automatic videos have usually one or two of these, sometimes none or three. When, and whom it hits, is luck.
Whoever knocks another bot out repairs itself with the scrap, so the leader can change late.

| File | Job |
| --- | --- |
| `logic.ts` | The settings, what a seed chooses, and the beat of the music |
| `fight.ts` | The rules: health, hits, blades that clash, bullets, and the short stop when something big happens |
| `arena.ts` | The walls, how bots bounce, and small helpers for angles and distances |
| `bots/bot.ts` | What a bot has to say about itself |
| `bots/index.ts` | The list of bots |
| `bots/axe.ts`, `sword.ts`, `gun.ts`, `laser.ts` | One file for each bot: what it does, how its weapon looks, how it sounds |
| `surprises/surprise.ts` | What a surprise has to say about itself |
| `surprises/index.ts`, `schedule.ts` | The list of surprises, and when they come |
| `surprises/train.ts`, `cursor.ts`, `magnet.ts`, `disco.ts` | One file for each surprise |
| `scene.ts` | What bots and surprises may draw with |
| `steel.ts`, `sweep.ts` | Painting metal, and the light behind a turning blade |
| `body.ts` | The round body all bots share, with the health ring and the eyes |
| `effects.ts` | Sparks, waves, scrap metal and damage numbers |
| `view.ts` | Puts the picture together |

## Adding a bot

Write `bots/hammer.ts` and add it at the end of the list in `bots/index.ts`. The settings in the dashboard, automatic
videos, health bars, sounds and tests follow from the list.

```ts
export const hammer = defineBot<{ rest: number }>({
  id: "hammer",
  name: "Hammer",
  color: 0xff8ad8,
  speed: 470,
  start: (rng) => ({ rest: rng.range(2, 3) }),       // what it remembers

  act({ fight, me, target, dt }) {                   // called at every step
    me.angle += me.spin * 4 * dt;
    me.own.rest -= dt;
    if (target && me.own.rest <= 0) {
      me.own.rest = 3;
      announce(fight, me, "slam", true);             // a sound of its own, and a ring of light
      for (const bot of rivals(fight, me)) {
        if (distance(me, bot) < 300) strike(fight, me, bot, { x: bot.x, y: bot.y, damage: 15, push: 900 });
      }
    }
    return { speed: 470 };                           // how fast it wants to go
  },

  view: ({ layer, picture }) => {                    // paint once, then move it
    const head = picture(120, 80, (pen) => bar(pen, -50, -30, 100, 60, gunmetal(pen, -30, 30)));
    layer.addChild(head);
    return (me) => head.position.copyFrom(along(me, me.angle, 150));
  },
  sounds: { slam: { preset: "boom", gain: 0.6 } },
});
```

- Steel that cuts whoever it touches goes in `blades`. The rules then take care of hits, and of blades that knock each other away.
- For bullets, push them onto `fight.bullets`; see `gun.ts`. Anything else calls `strike`, as in `laser.ts`.
- `spotlight` dims the rest of the picture, for a big attack that people should see coming.
- Take all luck from the `rng` it is given (`fight.rng` during the fight), and sines and angles from `maths`.
- `npm test` fails when a kind of bot hardly ever wins. The hammer above is one of those: give it more damage or a blade.

## Adding a surprise

Write `surprises/anvil.ts` and add it at the end of the list in `surprises/index.ts`. Settings, automatic videos, sounds
and tests follow from the list.

```ts
export const anvil = defineSurprise<{ victim: Bot }>({
  id: "anvil",
  name: "An anvil",
  news: "Anvil???",                                  // the headline while it is there
  color: 0xc3c8d1,
  seconds: 2,                                        // how long it stays
  start: (fight) => ({ victim: fight.rng.pick(standing(fight)) }),

  act({ fight, visit, dt }) {                        // called at every step, after the bots
    const { victim } = visit.own;
    if (due(visit.time, dt, 0)) tell(fight, visit, "fall", victim);
    if (!due(visit.time, dt, 1.2)) return;
    tell(fight, visit, "land", victim, { ring: 300, sparks: 60, shake: 22 });
    strike(fight, visit, victim, { x: victim.x, y: victim.y, damage: fight.health * 0.25, push: 600, angle: 0 });
  },
  spotlight: ({ time }) => (time < 1.2 ? 1 : 0),     // the rest goes dark while it is on its way

  view: ({ layer, picture }) => {
    const block = picture(260, 160, (pen) => bar(pen, -120, -70, 240, 140, polished(pen, -70, 70)));
    layer.addChild(block);
    return ({ time, own }) => block.position.set(own.victim.x, own.victim.y - 1400 * Math.max(0, 1 - time / 1.2));
  },
  sounds: { fall: { preset: "slide", note: 90, seconds: -1.2 }, land: { preset: "boom" } },
});
```

- Give it an entrance from outside the picture and a moment to see it coming, then let it hit.
- Give damage as a share of `fight.health`, so that it matters the same in every fight.
- It may move bots around by setting their place and speed in `act`. With `fight.truce` nobody fights; it ends with the visit.
- Everything goes on after a win: do not grab or push the winner.
- Layers of a surprise are hidden while it is away. `ground` lies below the bots, `layer` above them.
