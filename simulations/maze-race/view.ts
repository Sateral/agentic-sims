import type { SimView, ViewContext } from "@reels/core";
import { INTRO, type Params, type State } from "./logic";

const COLORS: Record<string, number> = { bfs: 0x38bdf8, dfs: 0xf472b6, astar: 0xfacc15, greedy: 0x4ade80 };
const MEDALS = [0xffd54a, 0xdfe4ee, 0xe39a5b, 0x8a90a6];
const PLACES = ["1ST", "2ND", "3RD", "4TH"];

const PANEL = 500;
const GAP = 28;
const HEADER = 56;
const ROW_Y = [400, 986];
const BARS_Y = 1592;
const BAR_H = 54;
const BAR_GAP = 12;

/** Mix a colour towards white (t > 0) or black (t < 0). */
function shade(color: number, t: number): number {
  const target = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  const ch = (s: number) => Math.round(((color >> s) & 255) * (1 - k) + target * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height } = ctx;
  const { Graphics, Text, Container } = pixi;
  const bold = "Arial Black, Arial, sans-serif";

  const bg = new Graphics();
  bg.rect(0, 0, width, height).fill({ color: 0x07070f });
  for (let i = 10; i > 0; i--) bg.circle(width / 2, height * 0.5, 80 + i * 60).fill({ color: 0x1b1540, alpha: 0.05 });
  stage.addChild(bg);

  const x0 = (width - 2 * PANEL - GAP) / 2;
  interface Panel {
    root: InstanceType<typeof Container>;
    visited: InstanceType<typeof Graphics>;
    live: InstanceType<typeof Graphics>;
    frame: InstanceType<typeof Graphics>;
    count: InstanceType<typeof Text>;
    badge: InstanceType<typeof Text>;
    drawn: number;
    shownCount: number;
  }
  const panels: Panel[] = [];
  const bars: { fill: InstanceType<typeof Graphics>; info: InstanceType<typeof Text>; shown: string }[] = [];
  let built = false;
  let tile = 0;

  const countdown = new Text({
    text: "",
    style: { fontFamily: bold, fontWeight: "900", fontSize: 220, fill: 0xffffff, stroke: { color: 0x000000, width: 16 } },
  });
  countdown.anchor.set(0.5);
  countdown.position.set(width / 2, (ROW_Y[1] + HEADER / 2 + ROW_Y[0] + PANEL) / 2 + 10);

  const banner = new Text({
    text: "",
    style: {
      fontFamily: bold,
      fontWeight: "900",
      fontSize: 130,
      fill: 0xffffff,
      stroke: { color: 0x000000, width: 16 },
      dropShadow: { color: 0x000000, blur: 14, distance: 0, alpha: 0.9 },
    },
  });
  banner.anchor.set(0.5);
  banner.position.set(width / 2, ROW_Y[1] - 4);
  banner.visible = false;

  function build(s: State) {
    const size = s.maze.size;
    tile = PANEL / size;
    s.racers.forEach((r, i) => {
      const color = COLORS[r.id];
      const px = x0 + (i % 2) * (PANEL + GAP);
      const py = ROW_Y[Math.floor(i / 2)];

      const name = new Text({ text: r.name, style: { fontFamily: bold, fontWeight: "900", fontSize: 44, fill: color } });
      name.position.set(px + 4, py);
      const count = new Text({ text: "0", style: { fontFamily: "Arial, sans-serif", fontWeight: "700", fontSize: 32, fill: 0xc9cde0 } });
      count.anchor.set(1, 0);
      count.position.set(px + PANEL - 4, py + 10);
      stage.addChild(name, count);

      const root = new Container();
      root.position.set(px, py + HEADER);
      const maze = new Graphics();
      maze.rect(0, 0, PANEL, PANEL).fill({ color: 0x151a2c });
      for (let t = 0; t < size * size; t++) {
        if (s.maze.open[t]) continue;
        maze.rect((t % size) * tile, Math.floor(t / size) * tile, tile + 0.5, tile + 0.5).fill({ color: 0x2c3352 });
      }
      const visited = new Graphics();
      const live = new Graphics();
      const frame = new Graphics();
      const badge = new Text({
        text: "",
        style: { fontFamily: bold, fontWeight: "900", fontSize: 120, fill: 0xffffff, stroke: { color: 0x000000, width: 14 } },
      });
      badge.anchor.set(0.5);
      badge.position.set(PANEL / 2, PANEL / 2);
      badge.visible = false;
      root.addChild(maze, visited, live, frame, badge);
      stage.addChild(root);
      panels.push({ root, visited, live, frame, count, badge, drawn: 0, shownCount: -1 });

      // Closeness bar: how near each racer has got to the exit so far.
      const by = BARS_Y + i * (BAR_H + BAR_GAP);
      const track = new Graphics();
      track.roundRect(x0, by, 2 * PANEL + GAP, BAR_H, 14).fill({ color: 0x151a2c });
      // White with an outline so the name stays readable on any bar colour.
      const label = new Text({ text: r.name, style: { fontFamily: bold, fontWeight: "900", fontSize: 30, fill: 0xffffff, stroke: { color: 0x000000, width: 6 } } });
      label.anchor.set(0, 0.5);
      label.position.set(x0 + 18, by + BAR_H / 2);
      const fill = new Graphics();
      const info = new Text({ text: "", style: { fontFamily: bold, fontWeight: "900", fontSize: 28, fill: 0xffffff, stroke: { color: 0x000000, width: 6 } } });
      info.anchor.set(1, 0.5);
      info.position.set(x0 + 2 * PANEL + GAP - 18, by + BAR_H / 2);
      stage.addChild(track, fill, label, info);
      bars.push({ fill, info, shown: "" });
    });
    stage.addChild(countdown, banner);
    built = true;
  }

  const center = (t: number, size: number) => [((t % size) + 0.5) * tile, (Math.floor(t / size) + 0.5) * tile] as const;

  return {
    update(s, f) {
      if (!built) build(s);
      const size = s.maze.size;
      const time = f.time;
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);

      s.racers.forEach((r, i) => {
        const p = panels[i];
        const color = COLORS[r.id];

        // Explored tiles only ever grow, so draw just the new ones.
        for (; p.drawn < r.progress; p.drawn++) {
          const t = r.order[p.drawn];
          const k = p.drawn / Math.max(1, r.order.length - 1);
          p.visited
            .rect((t % size) * tile, Math.floor(t / size) * tile, tile + 0.5, tile + 0.5)
            .fill({ color: shade(color, -0.55 + 0.45 * k), alpha: 0.95 });
        }

        p.live.clear();
        const [sx, sy] = center(s.start, size);
        const [gx, gy] = center(s.goal, size);
        p.live.circle(gx, gy, tile * (1.1 + 0.35 * pulse)).fill({ color: 0xffd54a, alpha: 0.25 });
        p.live.rect(gx - tile * 0.5, gy - tile * 0.5, tile, tile).fill({ color: 0xffd54a });
        p.live.circle(sx, sy, tile * 0.45).fill({ color: 0xffffff });

        if (!r.place && r.progress > 0) {
          const [hx, hy] = center(r.order[r.progress - 1], size);
          p.live.circle(hx, hy, tile * 1.3).fill({ color, alpha: 0.35 });
          p.live.circle(hx, hy, tile * 0.55).fill({ color: 0xffffff });
        }

        p.frame.clear();
        if (r.place) {
          // Trace the route it found, start to exit, then hold it.
          const t = Math.min(1, (s.time - r.foundAt) / 0.9);
          const n = Math.max(1, Math.round(t * r.path.length));
          const [ax, ay] = center(r.path[0], size);
          p.live.moveTo(ax, ay);
          for (let k = 1; k < n; k++) {
            const [cx, cy] = center(r.path[k], size);
            p.live.lineTo(cx, cy);
          }
          p.live.stroke({ width: tile * 0.55, color: 0xffffff, cap: "round", join: "round" });
          const medal = MEDALS[r.place - 1];
          p.frame.rect(-3, -3, PANEL + 6, PANEL + 6).stroke({ width: 6, color: medal });
          p.badge.visible = true;
          p.badge.text = PLACES[r.place - 1];
          p.badge.style.fill = medal;
          const pop = Math.min(1, (s.time - r.foundAt) / 0.2);
          p.badge.scale.set(0.5 + 0.5 * pop);
          p.badge.alpha = 0.92 * pop;
        } else {
          p.frame.rect(-2, -2, PANEL + 4, PANEL + 4).stroke({ width: 3, color, alpha: 0.5 });
        }

        if (p.shownCount !== r.progress) {
          p.shownCount = r.progress;
          p.count.text = `${r.progress} checked`;
        }

        const bar = bars[i];
        const by = BARS_Y + i * (BAR_H + BAR_GAP);
        const close = r.place ? 1 : 1 - r.best / s.startDist;
        const full = 2 * PANEL + GAP;
        bar.fill.clear();
        bar.fill.roundRect(x0, by, Math.max(28, full * close), BAR_H, 14).fill({ color: r.place ? MEDALS[r.place - 1] : color, alpha: r.place ? 0.9 : 0.45 });
        const info = r.place ? `${PLACES[r.place - 1]} · route ${r.path.length}` : `${r.best} away`;
        if (bar.shown !== info) {
          bar.shown = info;
          bar.info.text = info;
        }
      });

      if (time < INTRO + 0.5) {
        const beat = Math.floor((time / INTRO) * 3);
        const local = time < INTRO ? (time / INTRO) * 3 - beat : (time - INTRO) / 0.5;
        countdown.text = time < INTRO ? String(3 - beat) : "GO!";
        countdown.scale.set(1.25 - 0.3 * Math.min(1, local * 2));
        countdown.alpha = time < INTRO ? 1 : 1 - local;
        countdown.visible = true;
      } else countdown.visible = false;

      if (f.finished && f.finishTime !== null) {
        const winners = s.racers.filter((r) => r.place === 1);
        const t = time - f.finishTime;
        banner.visible = true;
        banner.text = winners.length === 1 ? `${winners[0].name} WINS!` : "TIE!";
        banner.style.stroke = { color: winners.length === 1 ? shade(COLORS[winners[0].id], -0.35) : 0x000000, width: 16 };
        const pop = Math.min(1, t / 0.25);
        banner.scale.set(0.6 + 0.4 * pop + 0.03 * Math.sin(t * 8));
        banner.alpha = pop;
      }
    },
  };
}
