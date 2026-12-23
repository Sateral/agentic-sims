import { driftingColor, track, type SimView, type ViewContext } from "@reels/core";
import { FREE, type AlgorithmId } from "./battle";
import { bar, HOLD, INTRO, isFinished, standing, type Params, type State } from "./logic";

/** Each algorithm keeps its colour and character across videos; BFS, DFS and Random match the maze race. */
const LOOKS: Record<AlgorithmId, { color: number; style: string }> = {
  bfs: { color: 0x8fc1ff, style: "Spreads evenly" },
  dfs: { color: 0xff8468, style: "Snakes around" },
  random: { color: 0xf3ead9, style: "Just guesses" },
  hunter: { color: 0xffd54a, style: "Invades leaders" },
  spiral: { color: 0xffa9cf, style: "Keeps turning" },
  rim: { color: 0x5fe3a1, style: "Loves the edge" },
};
const INK = 0x14110f;
const WHITE = 0xffffff;
const FONT = "Bricolage Grotesque, Arial, sans-serif";
const MARGIN = 36;
/** The circle ends above y = 1590; Shorts and TikTok cover the area below with their own buttons. */
const CENTER_Y = 1076;
const RADIUS = 504;
/** Seconds a freshly painted tile takes to cool from white to its colour. */
const COOL = 0.3;
/** How close to the bar, as a share of the circle, a fighter counts as in danger. */
const DANGER = 0.03;

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - (1 - clamp(t)) ** 3;

function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, hook, rng } = ctx;
  const { Graphics, Text, Container } = pixi;
  type Label = InstanceType<typeof Text>;

  const label = (text: string, size: number, fill: number, weight: "600" | "800" = "800"): Label => {
    const t = new Text({ text, style: { fontFamily: FONT, fontWeight: weight, fontSize: size, fill } });
    t.anchor.set(0.5);
    return t;
  };

  const background = new Graphics().rect(0, 0, width, height).fill({ color: WHITE });
  const headline = label(hook, 82, WHITE);
  headline.position.set(width / 2, 170);
  const rule = label("", 44, WHITE);
  rule.position.set(width / 2, 500);
  const arena = new Container();
  arena.position.set(width / 2 - RADIUS, CENTER_Y - RADIUS);
  const land = new Graphics();
  const fresh = new Graphics();
  const falling = new Graphics();
  const marks = new Container();
  const confettiGfx = new Graphics();
  const digit = label("3", 150, INK);
  const countdown = new Container();
  countdown.position.set(width / 2, CENTER_Y);
  countdown.addChild(new Graphics().circle(0, 0, 120).fill({ color: WHITE }), digit);
  arena.addChild(new Graphics().circle(RADIUS, RADIUS, RADIUS + 14).fill({ color: INK }), land, fresh, falling, marks);
  stage.addChild(background, headline, rule, arena, confettiGfx, countdown);

  interface Card {
    box: InstanceType<typeof Container>;
    share: Label;
    mark: InstanceType<typeof Container>;
  }
  const cards: Card[] = [];
  let confetti: { x: number; y: number; vx: number; vy: number; size: number; color: number }[] = [];
  let tile = 0;
  let message = hook;
  let messageAt = -1;
  let celebrated = false;

  const say = (text: string, time: number) => {
    message = headline.text = text;
    messageAt = time;
  };
  const fitWidth = () => Math.min(1, (width - 2 * MARGIN) / (headline.width / headline.scale.x));

  function build(s: State) {
    tile = (2 * RADIUS) / s.board.width;
    const column = (width - 2 * MARGIN) / s.fighters.length;
    s.fighters.forEach((f, i) => {
      const look = LOOKS[f.id];
      const box = new Container();
      box.position.set(MARGIN + column * (i + 0.5), 350);
      const name = label(f.name, 52, INK);
      const plate = new Graphics().roundRect(-column / 2 + 8, -106, column - 16, 76, 16).fill({ color: look.color });
      name.position.set(0, -69);
      const share = label("0%", 76, WHITE);
      share.position.set(0, 16);
      const style = label(look.style, 32, WHITE, "600");
      style.position.set(0, 74);
      style.scale.set(Math.min(1, (column - 16) / style.width));
      box.addChild(plate, name, share, style);
      stage.addChildAt(box, 1);

      // The name on the starting spot shows who is who, and leaves once the fight is on.
      const mark = new Container();
      const tag = label(f.name, 44, INK);
      mark.addChild(new Graphics().roundRect(-tag.width / 2 - 18, -32, tag.width + 36, 64, 32).fill({ color: look.color }), tag);
      mark.position.set(((f.start % s.board.width) + 0.5) * tile, (Math.floor(f.start / s.board.width) + 0.5) * tile);
      marks.addChild(mark);
      cards.push({ box, share, mark });
    });
  }

  /** Draws land as solid shapes: a dark gap only shows where two owners meet. */
  function drawLand(s: State) {
    const w = s.board.width;
    const gap = tile * 0.08;
    land.clear();
    s.fighters.forEach((f, i) => {
      if (!f.land) return;
      for (const t of s.board.tiles) {
        if (s.owner[t] !== i) continue;
        const x = (t % w) * tile;
        const y = Math.floor(t / w) * tile;
        const [right, down] = s.board.next[t];
        const mine = (n: number) => n >= 0 && s.owner[n] === i;
        land.rect(x + gap, y + gap, tile - (mine(right) ? 0 : 2 * gap), tile - 2 * gap);
        if (mine(down)) land.rect(x + gap, y + tile - 2 * gap, tile - 2 * gap, 4 * gap);
        if (mine(right) && mine(down) && mine(s.board.next[right][1])) land.rect(x + tile - 2 * gap, y + tile - 2 * gap, 4 * gap, 4 * gap);
      }
      land.fill({ color: LOOKS[f.id].color });
    });
  }

  function drawFresh(s: State, time: number) {
    const w = s.board.width;
    fresh.clear();
    for (const t of s.board.tiles) {
      const heat = 1 - (time - s.since[t]) / COOL;
      if (s.owner[t] === FREE || heat <= 0 || time < INTRO) continue;
      fresh.rect((t % w) * tile + 1, Math.floor(t / w) * tile + 1, tile - 2, tile - 2).fill({ color: WHITE, alpha: clamp(heat) * 0.85 });
    }
  }

  /** Lost land shrinks away, starting where that fighter started. */
  function drawFalling(s: State, time: number) {
    const w = s.board.width;
    falling.clear();
    for (const { fighter, tiles, at } of s.fallen) {
      if (time > at + HOLD + 0.1) continue;
      const color = mix(LOOKS[s.fighters[fighter].id].color, WHITE, 0.45 * (1 - clamp((time - at) / 0.2)));
      tiles.forEach((t, k) => {
        const size = tile * (1 - clamp((time - at - 0.1 - (0.3 * k) / tiles.length) / 0.2));
        if (size > 0) falling.rect(((t % w) + 0.5) * tile - size / 2, (Math.floor(t / w) + 0.5) * tile - size / 2, size, size);
      });
      falling.fill({ color });
    }
  }

  function celebrate(color: number) {
    celebrated = true;
    for (let k = 0; k < 110; k++) {
      const angle = rng.range(0, Math.PI * 2);
      const speed = rng.range(300, 1300);
      confetti.push({
        x: width / 2, y: CENTER_Y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 500,
        size: rng.range(14, 30), color: rng.pick([WHITE, INK, color]),
      });
    }
  }

  let last = 0;
  let drawn = "";
  return {
    update(s, f) {
      if (!cards.length) build(s);
      const dt = f.time - last;
      last = f.time;
      const left = standing(s);
      const needed = bar(s);
      background.tint = driftingColor(params.color, f.time);

      const progress = `${s.shown}`;
      if (progress !== drawn) drawLand(s);
      drawn = progress;
      drawFresh(s, f.time);
      drawFalling(s, f.time);

      s.fighters.forEach((fighter, i) => {
        const { box, share, mark } = cards[i];
        const out = fighter.outAt >= 0;
        const part = fighter.land / s.board.tiles.length;
        const text = out ? "OUT" : `${Math.floor(part * 100)}%`;
        if (share.text !== text) share.text = text;
        box.alpha = out ? 1 - 0.6 * clamp((f.time - fighter.outAt) / 0.4) : 1;
        // Numbers close to the bar throb.
        const danger = !out && left.length > 1 && needed > 0 && part < needed + DANGER;
        share.scale.set(out ? 1 + 0.5 * (1 - easeOut((f.time - fighter.outAt) / 0.4)) : danger ? 1.12 + 0.12 * Math.sin(f.time * 4 * Math.PI) : 1);
        mark.alpha = 1 - clamp((f.time - INTRO - 0.6) / 0.4);
      });

      const latest = s.fallen[s.fallen.length - 1];
      if (left.length === 1) {
        const text = `${left[0].name} wins!`;
        if (message !== text && f.time > latest.at + HOLD) say(text, f.time);
      } else if (latest && latest.at > messageAt) say(`${s.fighters[latest.fighter].name} is out!`, latest.at);
      headline.scale.set(fitWidth() * (messageAt < 0 ? 1 : 1 + 0.12 * (1 - easeOut((f.time - messageAt) / 0.35))));

      const percent = Math.ceil(needed * 100);
      const words = left.length === 1 ? "" : percent > 0 ? `Below ${percent}% and you're out` : "Paint over each other to survive";
      if (rule.text !== words) rule.text = words;

      if (isFinished(s) && !celebrated) celebrate(LOOKS[left[0].id].color);
      confettiGfx.clear();
      for (const c of confetti) {
        c.vy += 1500 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        confettiGfx.rect(c.x, c.y, c.size, c.size).fill({ color: c.color });
      }
      confetti = confetti.filter((c) => c.y < height);

      const leave = clamp((f.time - INTRO) / 0.25);
      countdown.visible = leave < 1;
      countdown.scale.set(1 - leave);
      const n = String(Math.max(1, 3 - Math.floor(f.time / track.BEAT)));
      if (digit.text !== n) digit.text = n;
      digit.scale.set(1 + 0.25 * (1 - easeOut((f.time % track.BEAT) / 0.25)));
    },
  };
}
