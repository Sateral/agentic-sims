# Battle bots

Steel bots fight in a closed arena, and the last one standing wins. Each kind of bot has its own weapon. Nothing is
decided beforehand: where the bots start, which way they go and when they attack all come from the seed.

| File | Job |
| --- | --- |
| `logic.ts` | The settings, what a seed chooses, and the beat of the music |
| `fight.ts` | The rules: health, hits, blades that clash, bullets, and the short stop when something big happens |
| `arena.ts` | The walls, how bots bounce, and small helpers for angles and distances |
| `bots/bot.ts` | What a bot has to say about itself |
| `bots/index.ts` | The list of bots |
| `bots/axe.ts`, `sword.ts`, `gun.ts`, `laser.ts` | One file for each bot: what it does, how its weapon looks, how it sounds |
| `bots/steel.ts`, `sweep.ts` | Painting metal, and the light behind a turning blade |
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
