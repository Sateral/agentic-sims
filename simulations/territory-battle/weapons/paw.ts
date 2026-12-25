import { maths } from "@reels/core";
import type { Scene, Spot } from "./weapon";

/**
 * A giant cat paw that swats tiles off the board, aimed at the leader. It takes two swats, one across and one
 * back. The arm turns around a shoulder outside the screen, so the paw moves along arcs.
 */
export interface Visit {
  shoulder: Spot;
  swats: Swat[];
}

export interface Swat {
  /** How far the paw is from the shoulder. */
  reach: number;
  /** Angles around the shoulder where the paw lands and lets go. */
  from: number;
  to: number;
}

/** Width of the paw. */
export const PAW = 0.42;
export const SWAT_SECONDS = 0.42;
/** Between the two swats. */
export const PAUSE = 0.1;
/** Seconds the battle waits for both swats. */
export const VISIT_SECONDS = 1;
/** How far along a swat the paw is after a share `t` of its time. */
export const swatProgress = (t: number) => (1 - maths.cos(Math.PI * t)) / 2;

const FUR = 0x9a918b;
const STRIPE = 0x7d746e;
const INK = 0x2a2522;
const LOOKS = {
  bright: { sock: 0xfffaf0, shadow: 0.16 },
  dark: { sock: 0xded3c3, shadow: 0.4 },
};

/** Seconds before a visit at which the paw first shows, and at which it stops peeking and goes for it. */
export const PEEK = 1.6;
const LUNGE = 0.4;
const LEAVE = 0.5;
/** Seconds before the last blow at which the paw comes up, and the size it has then. */
const RAISE = 0.75;
const HUGE = 2.1;
/** Seconds it stays down. It leaves an empty circle, like the one the video starts with. */
const REST = 1.2;
/** How far the arm is pulled back when out of sight, and how much of the paw peeks over the edge of the screen, in circle radii. */
const AWAY = 2.6;
const PEEKING = 0.12;

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** The cat's arm, with the shoulder at its origin. */
export function makePaw(pixi: Scene["pixi"], sky: Scene["sky"], radius: number, edges: Scene["edge"], dark: boolean) {
  const look = dark ? "dark" : "bright";
  const { Container, Graphics } = pixi;
  const width = PAW * radius;
  const arm = 3 * radius;
  type Shape = InstanceType<typeof Graphics>;

  // Drawn with the middle of the paw at 0, 0 and the arm to the left.
  const toes = [-0.36, -0.13, 0.13, 0.36].map((at) => ({ x: width * (Math.abs(at) > 0.2 ? 0.3 : 0.42), y: at * width, r: width * 0.17 }));
  const outline = (g: Shape, grow: number) => {
    g.roundRect(-arm, -width * 0.36 - grow, arm, width * 0.72 + 2 * grow, 20).roundRect(-width * 0.75 - grow, -width * 0.47 - grow, width * 1.1 + 2 * grow, width * 0.94 + 2 * grow, width * 0.4);
    for (const t of toes) g.circle(t.x, t.y, t.r + grow);
    return g;
  };
  const shadow = outline(new Graphics(), 7).fill({ color: INK });
  shadow.alpha = LOOKS[look].shadow;
  const cat = new Container();
  const fur = new Graphics().roundRect(-arm, -width * 0.36, arm, width * 0.72, 20).fill({ color: FUR });
  for (let at = -width * 1.3; at > -arm; at -= width * 0.62) fur.roundRect(at, -width * 0.36, width * 0.2, width * 0.72, 8);
  fur.fill({ color: STRIPE });
  const sock = new Graphics().roundRect(-width * 0.75, -width * 0.47, width * 1.1, width * 0.94, width * 0.4);
  for (const t of toes) sock.circle(t.x, t.y, t.r);
  sock.fill({ color: LOOKS[look].sock });
  // The gaps between the toes.
  for (const at of [-0.25, 0, 0.25]) sock.moveTo(width * 0.24, at * width).lineTo(width * (at ? 0.44 : 0.5), at * width);
  sock.stroke({ width: 7, color: INK, cap: "round" });
  cat.addChild(outline(new Graphics(), 7).fill({ color: INK }), fur, sock);
  sky.addChild(shadow, cat);

  return {
    /** The last blow, in the middle of the circle, from below. `time` is in seconds since it landed, negative before. */
    slam(time: number) {
      cat.visible = shadow.visible = time > -RAISE;
      if (!cat.visible) return;
      const up = smooth((time + RAISE) / (RAISE - 0.2));
      const down = clamp(1 + time / 0.12) ** 2;
      const gone = smooth((time - REST) / 0.55);
      const lifted = Math.max(1 - down, gone);
      const angle = -Math.PI / 2 - 0.22;
      // Held up high it is closer to the viewer, and a little lower down.
      const away = (3.4 * (1 - up + gone) + 0.35 * lifted) * radius;
      cat.position.set(-away * maths.cos(angle), -away * maths.sin(angle));
      cat.rotation = shadow.rotation = angle;
      const squash = 0.06 * maths.exp(-Math.max(0, time) * 9) * maths.cos(Math.max(0, time) * 30) * down;
      cat.scale.set(HUGE * (1 + 0.22 * lifted - squash));
      shadow.scale.set(HUGE);
      shadow.position.set(cat.x + 16 + 60 * lifted, cat.y + 20 + 90 * lifted);
    },
    /** `time` is in seconds since the paw first touched the board, negative before. */
    show(visit: Visit | null, time: number) {
      cat.visible = shadow.visible = visit !== null && time > -PEEK && time < VISIT_SECONDS + LEAVE;
      if (!visit || !cat.visible) return;
      const [one, two] = visit.swats;
      let { reach, from: angle } = one;
      // Where the arm crosses the edge of the screen, seen from the middle of the circle.
      const side = maths.hypot(visit.shoulder.x, visit.shoulder.y);
      const edge = Math.min((edges.right / radius) * (side / Math.abs(visit.shoulder.x)), (edges.bottom / radius) * (side / Math.abs(visit.shoulder.y)));
      const peeking = reach - (side - edge) - PEEKING;
      let back = 0;
      let lifted = 0;
      if (time < 0) {
        const peek = smooth((time + PEEK) / 0.5);
        const lunge = smooth((time + LUNGE) / LUNGE);
        back = AWAY + (peeking - AWAY) * peek - peeking * lunge;
        // Wiggles before it strikes, as cats do.
        angle += 0.035 * maths.sin((time + PEEK) * 16) * peek * (1 - lunge);
        lifted = 1 - lunge ** 4;
      } else if (time < SWAT_SECONDS) angle += (one.to - one.from) * swatProgress(time / SWAT_SECONDS);
      else {
        const between = smooth((time - SWAT_SECONDS) / PAUSE);
        reach += (two.reach - one.reach) * between;
        const swat = swatProgress(clamp((time - SWAT_SECONDS - PAUSE) / SWAT_SECONDS));
        angle = one.to + (two.from - one.to) * between + (two.to - two.from) * swat;
        const leave = smooth((time - 2 * SWAT_SECONDS - PAUSE) / LEAVE);
        back = AWAY * leave;
        lifted = Math.max(leave, maths.sin(Math.PI * between));
      }
      const along = (reach - back) * radius;
      cat.position.set(visit.shoulder.x * radius + along * maths.cos(angle), visit.shoulder.y * radius + along * maths.sin(angle));
      cat.rotation = shadow.rotation = angle;
      cat.scale.set(1 + 0.08 * lifted);
      shadow.position.set(cat.x + 10 + 22 * lifted, cat.y + 14 + 34 * lifted);
    },
  };
}
