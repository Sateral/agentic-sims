import type { SimView, ViewContext } from "@reels/core";
import { CHALK, clamp, easeOut, fitted, label, makeLights } from "@reels/drawing";
import { ARENA } from "./arena";
import { makeBody } from "./body";
import { makeEffects } from "./effects";
import type { Params, State } from "./logic";
import type { Scene } from "./scene";
import type { Surprise } from "./surprises/surprise";

const BACK = 0x08090a;
const FLOOR = 0x0e0f11;
const WALL = 0x34373e;
/** How dark the rest gets while one bot has the spotlight. */
const DARKEST = 0.42;
/** Painted pictures are made this much larger than shown, so that they stay sharp when turned. */
const SHARP = 2;
/** Size of the hook, and of the headline for a surprise and for the winner. */
const HOOK = 66;
const NEWS = 104;
const WINS = 124;
/** The health bars share this width, however many there are. */
const BARS = { y: 338, height: 20, width: 960, gap: 24 };

export function view({ pixi, stage, width, height, rng, hook }: ViewContext<Params>): SimView<State> {
  const world = new pixi.Container();
  const middle = { x: width / 2, y: (ARENA.top + ARENA.bottom) / 2 };
  world.pivot.set(middle.x, middle.y);
  const back = new pixi.Graphics().rect(0, 0, width, height).fill(BACK);
  const floor = new pixi.Graphics()
    .roundRect(ARENA.left - 6, ARENA.top - 6, ARENA.right - ARENA.left + 12, ARENA.bottom - ARENA.top + 12, 34)
    .fill(FLOOR)
    .stroke({ color: WALL, width: 6 });
  const [ground, scrap, crowd, front, sky, above] = Array.from({ length: 6 }, () => new pixi.Container());
  const dark = new pixi.Graphics().rect(-width, -height, 3 * width, 3 * height).fill(0x040506);
  const shine = new pixi.Graphics();
  shine.blendMode = "add";
  world.addChild(floor, ground, scrap, crowd, dark, front, sky, shine, above);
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
    const texture = pixi.Texture.from(new pixi.CanvasSource({ resource: canvas, resolution: SHARP }));
    const sprite = new pixi.Sprite(texture);
    sprite.anchor.set(0.5);
    return sprite;
  };

  const title = label(pixi, hook, HOOK, CHALK);
  title.anchor.set(0.5);
  title.position.set(width / 2, 200);
  const bars = new pixi.Graphics();
  stage.addChild(title, bars);

  let bots: ReturnType<typeof makeBots> | null = null;
  /** Health as the bars show it, trailing behind the real one. */
  let shown: number[] = [];
  let fought = 0;

  /** Width of one health bar. */
  const bar = ({ bots }: State["fight"]) => (BARS.width + BARS.gap) / bots.length - BARS.gap;

  function makeBots({ fight }: State) {
    return fight.bots.map((bot, i) => {
      const layer = new pixi.Container();
      crowd.addChild(layer);
      const name = label(pixi, bot.kind.name, 42, bot.kind.color);
      name.anchor.set(0, 0.5);
      name.position.set((width - BARS.width) / 2 + i * (bar(fight) + BARS.gap), 306);
      stage.addChild(name);
      const weapon = bot.kind.view({ pixi, layer, shine, lights, picture });
      return { bot, layer, name, weapon, body: makeBody({ pixi, picture }, layer, bot) };
    });
  }

  /** Pictures of the surprises that have come so far. */
  const drawn = new Map<Surprise, ReturnType<typeof makeSurprise>>();

  function makeSurprise(kind: Surprise) {
    const layers = { ground: new pixi.Container(), layer: new pixi.Container() };
    ground.addChild(layers.ground);
    sky.addChild(layers.layer);
    return { ...layers, draw: kind.view({ pixi, ...layers, shine, lights, picture }) };
  }

  function drawVisit({ fight }: State): void {
    const { visit } = fight;
    for (const [kind, { ground, layer }] of drawn) ground.visible = layer.visible = kind === visit?.kind;
    if (!visit) return;
    if (!drawn.has(visit.kind)) drawn.set(visit.kind, makeSurprise(visit.kind));
    drawn.get(visit.kind)!.draw(visit, fight);
  }

  /** The headline pops up when its words change. */
  let saidAt = 0;
  function say(words: string, size: number, color: number, time: number): void {
    if (title.text !== words) {
      Object.assign(title.style, { fontSize: size, fill: color });
      title.text = words;
      saidAt = time;
    }
    const t = clamp((time - saidAt) / 0.25);
    title.alpha = saidAt ? t : 1;
    title.scale.set((saidAt ? 1.5 - 0.5 * easeOut(t) : 1) * fitted(title, 960));
  }

  return {
    update(state, { events, time, finishTime }) {
      const { fight } = state;
      bots ??= makeBots(state);
      lights.clear();
      shine.clear();

      let darkness = fight.visit?.kind.spotlight?.(fight.visit) ?? 0;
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
      drawVisit(state);
      for (const { x, y, vx, vy, by } of fight.bullets) {
        const color = by.kind.color;
        shine.moveTo(x - vx * 0.045, y - vy * 0.045).lineTo(x, y).stroke({ color, width: 15, alpha: 0.55, cap: "round" });
        shine.moveTo(x - vx * 0.02, y - vy * 0.02).lineTo(x, y).stroke({ color: CHALK, width: 6, cap: "round" });
      }

      for (const event of events) effects.react(event);
      const shake = effects.draw(fight.time - fought, lights);
      fought = fight.time;
      world.position.set(middle.x + Math.sin(time * 126) * shake, middle.y + Math.cos(time * 162) * shake);

      bars.clear();
      bots.forEach(({ bot, name }, i) => {
        const alive = bot.health > 0;
        shown[i] = (shown[i] ?? fight.health) + (bot.health - (shown[i] ?? fight.health)) * 0.12;
        name.alpha = alive ? 1 : 0.28;
        const line = (share: number, color: number, alpha: number) => {
          if (share > 0.01) bars.roundRect(name.x, BARS.y, bar(fight) * share, BARS.height, 6).fill({ color, alpha });
        };
        line(1, CHALK, alive ? 0.12 : 0.05);
        line(shown[i] / fight.health, CHALK, 1);
        line(bot.health / fight.health, bot.kind.color, 1);
      });

      const { winner, visit } = fight;
      if (winner && finishTime !== null) say(`${winner.kind.name} wins!`, WINS, winner.kind.color, time);
      else if (visit) say(visit.kind.news, NEWS, visit.kind.color, time);
      else say(hook, HOOK, CHALK, time);
    },
  };
}
