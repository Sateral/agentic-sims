import { SAMPLE_RATE } from "./pitch";

const BLOCK = 0.4 * SAMPLE_RATE;
const HOP = BLOCK / 4;
const toLufs = (power: number) => -0.691 + 10 * Math.log10(power + 1e-12);

/** How loud a stereo track sounds, in LUFS (ITU-R BS.1770: filtered like an ear, quiet parts left out). */
export function loudness(left: Float32Array, right: Float32Array): number {
  const blocks = new Float64Array(Math.max(1, Math.ceil(left.length / HOP)));
  for (const side of [left, right]) {
    // Lifts the highs like a head does, then cuts the lows.
    const shelf = biquad(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585);
    const cut = biquad(1, -2, 1, -1.99004745483398, 0.99007225036621);
    for (let i = 0; i < side.length; i++) blocks[Math.floor(i / HOP)] += cut(shelf(side[i])) ** 2;
  }
  const powers: number[] = [];
  for (let i = 0; i + 4 <= blocks.length; i++) powers.push((blocks[i] + blocks[i + 1] + blocks[i + 2] + blocks[i + 3]) / BLOCK);
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
  const heard = powers.filter((p) => toLufs(p) > -70);
  const gate = toLufs(mean(heard)) - 10;
  return toLufs(mean(heard.filter((p) => toLufs(p) > gate)));
}

function biquad(b0: number, b1: number, b2: number, a1: number, a2: number): (x: number) => number {
  let z1 = 0;
  let z2 = 0;
  return (x) => {
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    return y;
  };
}
