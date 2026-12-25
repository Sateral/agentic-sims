import type { SimView, ViewContext } from "@reels/core";
import { CHALK, clamp, easeOut, fitted, label, makeLights } from "@reels/drawing";
import { ARENA } from "./arena";
import type { Scene } from "./bots/bot";
import { makeBody } from "./body";
import { makeEffects } from "./effects";
import type { Params, State } from "./logic";

const BACK = 0x08090a;
const FLOOR = 0x0e0f11;
const WALL = 0x34373e;
/** How dark the rest gets while one bot has the spotlight. */
const DARKEST = 0.42;
/** Painted pictures are made this much larger than shown, so that they stay sharp when turned. */
const SHARP = 2;
const BAR = { y: 338, width: 222, height: 20, step: 246 };

export function view({ pixi, stage, width, height, rng, hook }: ViewContext<Params>): SimView<State> {
  const world = new pixi.Container();
  const middle = { x: width / 2, y: (ARENA.top + ARENA.bottom) / 2 };
  world.pivot.set(middle.x, middle.y);
  const back = new pixi.Graphics().rect(0, 0, width, height).fill(BACK);
  const floor = new pixi.Graphics()
    .roundRect(ARENA.left - 6, ARENA.top - 6, ARENA.right - ARENA.left + 12, ARENA.bottom - ARENA.top + 12, 34)
    .fill(FLOOR)
    .stroke({ color: WALL, width: 6 });
  const [scrap, crowd, front, above] = Array.from({ length: 4 }, () => new pixi.Container());
  const dark = new pixi.Graphics().rect(-width, -height, 3 * width, 3 * height).fill(0x040506);
  const shine = new pixi.Graphics();
  shine.blendMode = "add";
  world.addChild(floor, scrap, crowd, dark, front, shine, above);
  stage.addChild(back, world);
  const effects = makeEffects(pixi, scrap, above, rng);
  const lights = makeLights(pixi, above, true);

  const picture: Scene["picture"] = (w, h, paint) => {
    const canvas = document.createElement("canvas");
    canvas.width = w * SHARP;
    canvas.height = h * SHARP;
    const pen = canvas.getContext("2d")!;
    pen.scale(SHARP, SHARP);
    pen.translate(w / 2, h / 2);
    paint(pen);
    const sprite = new pixi.Sprite(pixi.Texture.from(canvas));
    sprite.anchor.set(0.5);
    // Scaled from outside, a sprite would lose this, so it goes into a texture of the right size.
    sprite.texture.source.resolution = SHARP;
    sprite.texture.source.update();
    return sprite;
  };

  const title = label(pixi, hook, 66, CHALK);
  title.anchor.set(0.5);
  title.position.set(width / 2, 200);
  title.scale.set(fitted(title, 960));
  const bars = new pixi.Graphics();
  stage.addChild(title, bars);

  let bots: ReturnType<typeof makeBots> | null = null;
  /** Health as the bars show it, trailing behind the real one. */
  let shown: number[] = [];
  let fought = 0;

  function makeBots({ fight }: State) {
    const left = (width - (fight.bots.length - 1) * BAR.step - BAR.width) / 2;
    return fight.bots.map((bot, i) => {
      const layer = new pixi.Container();
      crowd.addChild(layer);
      const name = label(pixi, bot.kind.name, 42, bot.kind.color);
      name.anchor.set(0, 0.5);
      name.position.set(left + i * BAR.step, 306);
      stage.addChild(name);
      const weapon = bot.kind.view({ pixi, layer, shine, lights, picture });
      return { bot, layer, name, weapon, body: makeBody({ pixi, picture }, layer, bot) };
    });
  }

  return {
    update(state, { events, time, finishTime }) {
      const { fight } = state;
      bots ??= makeBots(state);
      const colors = fight.bots.map(({ kind }) => kind.color);
      lights.clear();
      shine.clear();

      let darkness = 0;
      for (const { bot, layer, weapon, body } of bots) {
        layer.visible = bot.health > 0;
        if (!layer.visible) continue;
        const spotlight = bot.kind.spotlight?.(bot) ?? 0;
        darkness = Math.max(darkness, spotlight);
        const home = spotlight > 0 ? front : crowd;
        if (layer.parent !== home) home.addChild(layer);
        weapon(bot, fight);
        body(lights, fight.health);
      }
      dark.alpha = DARKEST * darkness;
      for (const { x, y, vx, vy, by } of fight.bullets) {
        const color = by.kind.color;
        shine.moveTo(x - vx * 0.045, y - vy * 0.045).lineTo(x, y).stroke({ color, width: 15, alpha: 0.55, cap: "round" });
        shine.moveTo(x - vx * 0.02, y - vy * 0.02).lineTo(x, y).stroke({ color: CHALK, width: 6, cap: "round" });
      }

      for (const event of events) effects.react(event, colors);
      const shake = effects.draw(fight.time - fought, lights);
      fought = fight.time;
      world.position.set(middle.x + Math.sin(time * 126) * shake, middle.y + Math.cos(time * 162) * shake);

      bars.clear();
      bots.forEach(({ bot, name }, i) => {
        const alive = bot.health > 0;
        shown[i] = (shown[i] ?? fight.health) + (bot.health - (shown[i] ?? fight.health)) * 0.12;
        name.alpha = alive ? 1 : 0.28;
        const line = (share: number, color: number, alpha: number) => {
          if (share > 0.01) bars.roundRect(name.x, BAR.y, BAR.width * share, BAR.height, 6).fill({ color, alpha });
        };
        line(1, CHALK, alive ? 0.12 : 0.05);
        line(shown[i] / fight.health, CHALK, 1);
        line(bot.health / fight.health, bot.kind.color, 1);
      });

      if (fight.winner && finishTime !== null) {
        const wins = `${fight.winner.kind.name} wins!`;
        if (title.text !== wins) {
          title.text = wins;
          title.style.fontSize = 124;
          title.style.fill = fight.winner.kind.color;
        }
        const t = clamp((time - finishTime) / 0.25);
        title.alpha = t;
        title.scale.set(1.5 - 0.5 * easeOut(t));
      }
    },
  };
}
