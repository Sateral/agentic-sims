import type { Area, Frames } from "./media";

/** Smallest colour step (0..255, any channel) that counts as a visible change. */
const VISIBLE = 14;
/** WCAG: a flash is a pair of opposing changes of at least a tenth of full brightness. */
const FLASH_STEP = 0.1;
/** Slower swings than this are fades, not flashes. */
const FLASH_SECONDS = 0.6;
/** Brightness changes below this are noise. */
const STILL = 0.004;

/** A spot is stuck when a colour goes at least this far (0..255) one way and back, this often a second, for so many seconds on end. */
const SWAP_STEP = 30;
const SWAPS = 5;
const STUCK_SECONDS = 5;
/** Around a stuck spot, at most this share may move. Where everything moves, the same colours simply come by again. */
const CALM = 0.3;
const AROUND = 8;

/** How far back `fresh` compares, in seconds. */
export const LOOKBACK = 5;

export interface Stuck {
  /** In seconds. */
  from: number;
  seconds: number;
  /** Where, in shares of the screen. */
  x: number;
  y: number;
}

export interface PictureStats {
  /** For every second, the average share of the screen that changes from one frame to the next. */
  motion: number[];
  /** For every second, the share of the screen where something changes at some point. */
  touched: number[];
  /** For every second, the share of the screen that looks different from `LOOKBACK` seconds before, leaving out what only passes by. */
  fresh: number[];
  /** For every second, the share of the screen that flashes at least once, and more than three times. */
  flash: number[];
  strobe: number[];
  /** Up to three spots that keep switching colours for seconds while little moves around them, longest first. */
  stuck: Stuck[];
  /** Share of the screen where anything ever moves. */
  stage: number;
  /** Average brightness, 0..1. */
  brightness: number;
  /** How different the last picture is from the first: matters for looping. */
  loopGap: number;
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

export function measurePicture(frames: Frames): PictureStats {
  const { data, count, width, height, fps } = frames;
  const pixels = width * height;
  const size = pixels * 3;
  const seconds = Math.max(1, Math.round(count / fps));
  const secondOf = (frame: number) => Math.min(seconds - 1, Math.floor(frame / fps));

  const differs = (a: Buffer | Uint8Array, ao: number, b: Buffer | Uint8Array, bo: number) =>
    Math.abs(a[ao] - b[bo]) > VISIBLE || Math.abs(a[ao + 1] - b[bo + 1]) > VISIBLE || Math.abs(a[ao + 2] - b[bo + 2]) > VISIBLE;
  const share = (a: Buffer | Uint8Array, ao: number, b: Buffer | Uint8Array, bo: number) => {
    let n = 0;
    for (let i = 0; i < size; i += 3) if (differs(a, ao + i, b, bo + i)) n++;
    return n / pixels;
  };

  const motion = new Array<number>(seconds).fill(0);
  const steps = new Array<number>(seconds).fill(0);
  /** For each second, which pixels change in it. */
  const changed = new Uint8Array(pixels * seconds);
  const touched = new Array<number>(seconds).fill(0);
  for (let f = 1; f < count; f++) {
    let n = 0;
    const second = secondOf(f);
    for (let i = 0; i < size; i += 3) {
      if (!differs(data, f * size + i, data, (f - 1) * size + i)) continue;
      n++;
      if (changed[second * pixels + i / 3]) continue;
      changed[second * pixels + i / 3] = 1;
      touched[second] += 1 / pixels;
    }
    motion[second] += n / pixels;
    steps[second]++;
  }

  // The median picture of each second leaves out whatever only passes through.
  const settled = Array.from({ length: seconds }, (_, s) => medianPicture(frames, s * fps, Math.min(count, (s + 1) * fps)));
  const fresh = settled.map((now, s) => (s < LOOKBACK ? NaN : share(now, 0, settled[s - LOOKBACK], 0)));

  const { flash, strobe } = countFlashes(frames, seconds);
  let stage = 0;
  for (let p = 0; p < pixels; p++) for (let s = 0; s < seconds; s++) if (changed[s * pixels + p]) {
    stage++;
    break;
  }
  let light = 0;
  for (let i = 0; i < count * size; i += 97) light += data[i];

  return {
    motion: motion.map((m, s) => m / Math.max(1, steps[s])),
    touched,
    fresh,
    flash,
    strobe,
    stuck: findStuck(frames, seconds, changed),
    stage: stage / pixels,
    brightness: light / Math.ceil((count * size) / 97) / 255,
    loopGap: count > 1 ? share(data, 0, data, (count - 1) * size) : 0,
  };
}

/** Finds spots that switch back and forth for seconds, such as two rivals trading one square. Things that pass by do not stay that long. */
function findStuck({ data, count, width, height, fps }: Frames, seconds: number, changed: Uint8Array): Stuck[] {
  const pixels = width * height;
  const calm = (p: number, second: number) => {
    const [x, y] = [p % width, Math.floor(p / width)];
    let moving = 0;
    let all = 0;
    for (let ny = Math.max(0, y - AROUND); ny <= Math.min(height - 1, y + AROUND); ny++) {
      for (let nx = Math.max(0, x - AROUND); nx <= Math.min(width - 1, x + AROUND); nx++, all++) moving += changed[second * pixels + ny * width + nx];
    }
    return moving <= CALM * all;
  };
  const size = pixels * 3;
  const found: Stuck[] = [];
  const turns = new Uint16Array(seconds);
  for (let p = 0; p < pixels; p++) {
    turns.fill(0);
    for (let channel = 0; channel < 3; channel++) {
      const at = p * 3 + channel;
      const own = new Uint16Array(seconds);
      let direction = 0;
      let extreme = data[at];
      for (let f = 1; f < count; f++) {
        const change = data[f * size + at] - extreme;
        if (change * direction > 0) extreme += change;
        else if (Math.abs(change) >= SWAP_STEP) {
          if (direction) own[Math.min(seconds - 1, Math.floor(f / fps))]++;
          direction = Math.sign(change);
          extreme += change;
        }
      }
      for (let s = 0; s < seconds; s++) turns[s] = Math.max(turns[s], own[s]);
    }
    for (let s = 0, since = 0; s <= seconds; s++) {
      if (s < seconds && turns[s] >= SWAPS && calm(p, s)) continue;
      if (s - since >= STUCK_SECONDS) {
        found.push({ from: since, seconds: s - since, x: ((p % width) + 0.5) / width, y: (Math.floor(p / width) + 0.5) / height });
      }
      since = s + 1;
    }
  }
  // Pixels close together are the same spot.
  const spots: Stuck[] = [];
  for (const one of found.sort((a, b) => b.seconds - a.seconds)) {
    if (spots.length < 3 && spots.every((other) => Math.hypot((one.x - other.x) * width, (one.y - other.y) * height) > 2 * AROUND)) spots.push(one);
  }
  return spots;
}

/** The square, a third of the screen wide, in which the most changes between two times. */
export function busiestArea({ data, count, width, height, fps }: Frames, from: number, to: number): Area {
  const side = Math.round(width / 3);
  const size = width * height * 3;
  // Changes above and to the left of each pixel, so that any square can be added up at once.
  const sums = new Float64Array((width + 1) * (height + 1));
  const first = Math.max(1, Math.round(from * fps));
  const last = Math.min(count - 1, Math.round(to * fps));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3;
      let change = 0;
      for (let f = first; f <= last; f++) if (Math.abs(data[f * size + at] - data[(f - 1) * size + at]) > VISIBLE) change++;
      sums[(y + 1) * (width + 1) + x + 1] = change + sums[y * (width + 1) + x + 1] + sums[(y + 1) * (width + 1) + x] - sums[y * (width + 1) + x];
    }
  }
  let best = { x: 0, y: 0, change: -1 };
  for (let y = 0; y + side <= height; y += 3) {
    for (let x = 0; x + side <= width; x += 3) {
      const at = (cx: number, cy: number) => sums[cy * (width + 1) + cx];
      const change = at(x + side, y + side) - at(x, y + side) - at(x + side, y) + at(x, y);
      if (change > best.change) best = { x, y, change };
    }
  }
  return { x: best.x / width, y: best.y / height, width: side / width, height: side / height };
}

function medianPicture({ data, width, height }: Frames, from: number, to: number): Uint8Array {
  const size = width * height * 3;
  const out = new Uint8Array(size);
  const picks = Array.from({ length: 9 }, (_, i) => Math.min(to - 1, from + Math.floor(((i + 0.5) / 9) * (to - from))));
  const values = new Uint8Array(picks.length);
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < picks.length; k++) values[k] = data[picks[k] * size + i];
    out[i] = values.sort()[4];
  }
  return out;
}

/**
 * Follows the brightness of every pixel from peak to valley. A flash is a swing one way and back again,
 * each at least `FLASH_STEP`, within `FLASH_SECONDS`. Things that move past also make a pixel brighter and
 * darker, so a swing only counts when its new brightness was nowhere near that pixel before.
 */
function countFlashes({ data, count, width, height, fps }: Frames, seconds: number): { flash: number[]; strobe: number[] } {
  const pixels = width * height;
  const lights = new Float32Array(count * pixels);
  for (let i = 0, o = 0; i < lights.length; i++, o += 3) {
    lights[i] = 0.2126 * LINEAR[data[o]] + 0.7152 * LINEAR[data[o + 1]] + 0.0722 * LINEAR[data[o + 2]];
  }
  /** Whether a brightness like `light` was close enough to have moved here since frame `f`. */
  const cameFromNearby = (p: number, f: number, light: number, frames: number) => {
    const reach = Math.min(8, 1 + 2 * frames);
    const x = p % width;
    const y = (p - x) / width;
    for (let ny = Math.max(0, y - reach); ny <= Math.min(height - 1, y + reach); ny++) {
      for (let nx = Math.max(0, x - reach); nx <= Math.min(width - 1, x + reach); nx++) {
        if (Math.abs(lights[f * pixels + ny * width + nx] - light) < FLASH_STEP / 2) return true;
      }
    }
    return false;
  };

  const flash = new Array<number>(seconds).fill(0);
  const strobe = new Array<number>(seconds).fill(0);
  const perSecond = new Uint16Array(seconds);
  for (let p = 0; p < pixels; p++) {
    perSecond.fill(0);
    let direction = 0;
    let extreme = lights[p];
    let extremeAt = 0;
    let swingStart = -Infinity;
    for (let f = 1; f < count; f++) {
      const light = lights[f * pixels + p];
      const change = light - extreme;
      const onward = direction === 0 ? Math.abs(change) < STILL : change * direction > -STILL;
      if (onward) {
        if (change * direction > 0) extreme = light;
        extremeAt = f;
      } else if (Math.abs(change) >= FLASH_STEP) {
        const back = f - swingStart <= FLASH_SECONDS * fps;
        if (back) perSecond[Math.min(seconds - 1, Math.floor(f / fps))]++;
        // The way back is used up by this flash, so the next one starts with a new swing.
        const isNew = !back && !cameFromNearby(p, extremeAt, light, f - extremeAt);
        swingStart = isNew ? extremeAt : -Infinity;
        direction = Math.sign(change);
        extreme = light;
        extremeAt = f;
      }
    }
    for (let s = 0; s < seconds; s++) {
      if (perSecond[s] > 0) flash[s]++;
      if (perSecond[s] > 3) strobe[s]++;
    }
  }
  return { flash: flash.map((n) => n / pixels), strobe: strobe.map((n) => n / pixels) };
}
