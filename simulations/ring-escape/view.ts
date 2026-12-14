import type { SimView, ViewContext } from "@reels/core";
import type { Params, State } from "./logic";

/** A piece of a broken ring: an arc of the original circle, drifting away from it. */
interface Shard {
  ox: number; oy: number; vx: number; vy: number;
  a0: number; a1: number; r: number; life: number; color: number;
}

function hsl(h: number, s: number, l: number): number {
  h = ((h % 360) + 360) % 360;
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}

export function view(ctx: ViewContext<Params>): SimView<State> {
  const { pixi, stage, width, height, params, rng } = ctx;
  const { Graphics, Text, Container } = pixi;

  const bg = new Graphics();
  bg.rect(0, 0, width, height).fill({ color: 0x05050c });
  // Soft radial glow behind the rings.
  for (let i = 12; i > 0; i--) {
    bg.circle(width / 2, height * 0.53, 60 + i * 55).fill({ color: hsl(params.hue + 40, 70, 12), alpha: 0.05 });
  }
  stage.addChild(bg);

  const glow = new Container();
  glow.blendMode = "add";
  stage.addChild(glow);
  const ringsGfx = new Graphics();
  const shardsGfx = new Graphics();
  const trailGfx = new Graphics();
  const ballGfx = new Graphics();
  glow.addChild(ringsGfx, shardsGfx, trailGfx, ballGfx);

  const counter = new Text({
    text: "",
    style: {
      fontFamily: "Arial Black, Arial, sans-serif",
      fontWeight: "900",
      fontSize: 92,
      fill: 0xffffff,
      stroke: { color: 0x000000, width: 10 },
    },
  });
  counter.anchor.set(0.5);
  counter.position.set(width / 2, height * 0.885);
  stage.addChild(counter);

  const label = new Text({
    text: "RINGS LEFT",
    style: { fontFamily: "Arial, sans-serif", fontWeight: "700", fontSize: 34, fill: 0xbfc6ff, letterSpacing: 6 },
  });
  label.anchor.set(0.5);
  label.position.set(width / 2, height * 0.835);
  stage.addChild(label);

  const outro = new Text({
    text: "ESCAPED!",
    style: {
      fontFamily: "Arial Black, Arial, sans-serif",
      fontWeight: "900",
      fontSize: 150,
      fill: 0xffffff,
      stroke: { color: hsl(params.hue, 90, 45), width: 14 },
      dropShadow: { color: 0x000000, blur: 12, distance: 0, alpha: 0.8 },
    },
  });
  outro.anchor.set(0.5);
  outro.position.set(width / 2, height * 0.53);
  outro.visible = false;
  stage.addChild(outro);

  const shards: Shard[] = [];
  const trails: { x: number; y: number }[][] = [];
  const flash = new Map<number, number>();
  const ringColor = (i: number, n: number) => hsl(params.hue + (i / Math.max(1, n - 1)) * 300, 95, 60);

  let lastTime = 0;
  return {
    update(s, f) {
      const dt = Math.max(0, f.time - lastTime);
      lastTime = f.time;
      const n = s.rings.length;

      for (const ev of f.events) {
        if (ev.type === "bounce") flash.set(Number(ev.data?.ring), 0.14);
        if (ev.type === "escape") {
          const i = Number(ev.data?.ring);
          const ring = s.rings[i];
          const color = ringColor(i, n);
          const pieces = 28;
          for (let k = 0; k < pieces; k++) {
            const a0 = ring.angle + ring.gap / 2 + ((Math.PI * 2 - ring.gap) * k) / pieces;
            const a1 = a0 + (Math.PI * 2 - ring.gap) / pieces - 0.02;
            const mid = (a0 + a1) / 2;
            const speed = rng.range(150, 520);
            shards.push({
              ox: 0, oy: 0,
              vx: Math.cos(mid) * speed + rng.range(-60, 60),
              vy: Math.sin(mid) * speed - rng.range(0, 200),
              a0, a1, r: ring.radius, life: 1, color,
            });
          }
        }
      }

      ringsGfx.clear();
      for (let i = 0; i < n; i++) {
        const ring = s.rings[i];
        if (ring.broken) continue;
        const color = ringColor(i, n);
        const start = ring.angle + ring.gap / 2;
        const end = ring.angle + Math.PI * 2 - ring.gap / 2;
        const fl = flash.get(i) ?? 0;
        const sx = s.cx + Math.cos(start) * ring.radius;
        const sy = s.cy + Math.sin(start) * ring.radius;
        // Glow passes, wide and faint to thin and bright.
        ringsGfx.moveTo(sx, sy).arc(s.cx, s.cy, ring.radius, start, end).stroke({ width: params.ringWidth * 3.2, color, alpha: 0.12 + fl });
        ringsGfx.moveTo(sx, sy).arc(s.cx, s.cy, ring.radius, start, end).stroke({ width: params.ringWidth * 1.6, color, alpha: 0.35 + fl });
        ringsGfx.moveTo(sx, sy).arc(s.cx, s.cy, ring.radius, start, end).stroke({ width: params.ringWidth * 0.7, color: fl > 0 ? 0xffffff : color, alpha: 1, cap: "round" });
      }
      for (const [k, v] of flash) {
        const left = v - dt;
        if (left <= 0) flash.delete(k); else flash.set(k, left);
      }

      shardsGfx.clear();
      for (let k = shards.length - 1; k >= 0; k--) {
        const sh = shards[k];
        sh.vy += 900 * dt;
        sh.ox += sh.vx * dt;
        sh.oy += sh.vy * dt;
        sh.life -= dt / 1.4;
        if (sh.life <= 0) { shards.splice(k, 1); continue; }
        const x = s.cx + sh.ox;
        const y = s.cy + sh.oy;
        shardsGfx
          .moveTo(x + Math.cos(sh.a0) * sh.r, y + Math.sin(sh.a0) * sh.r)
          .arc(x, y, sh.r, sh.a0, sh.a1)
          .stroke({ width: params.ringWidth * 1.2, color: sh.color, alpha: sh.life });
      }

      trailGfx.clear();
      ballGfx.clear();
      s.balls.forEach((b, i) => {
        const trail = (trails[i] ??= []);
        trail.push({ x: b.x, y: b.y });
        if (trail.length > 22) trail.shift();
        trail.forEach((pt, j) => {
          const t = (j + 1) / trail.length;
          trailGfx.circle(pt.x, pt.y, params.ballRadius * (0.35 + 0.65 * t)).fill({ color: hsl(params.hue + 180 + i * 60, 90, 65), alpha: 0.18 * t });
        });
        ballGfx.circle(b.x, b.y, params.ballRadius * 2.2).fill({ color: 0xffffff, alpha: 0.08 });
        ballGfx.circle(b.x, b.y, params.ballRadius * 1.4).fill({ color: 0xffffff, alpha: 0.18 });
        ballGfx.circle(b.x, b.y, params.ballRadius).fill({ color: 0xffffff });
      });

      counter.text = String(n - s.broken);
      if (f.finished && f.finishTime !== null) {
        const t = f.time - f.finishTime;
        outro.visible = true;
        const pop = Math.min(1, t / 0.25);
        outro.scale.set(0.6 + 0.4 * pop + 0.04 * Math.sin(t * 8));
        outro.alpha = pop;
      }
    },
  };
}
