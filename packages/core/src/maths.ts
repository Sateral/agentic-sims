/**
 * Sine, arctangent and friends that give the same answer everywhere.
 *
 * JavaScript only promises exact results for + - * / and Math.sqrt. The last digit of Math.sin differs between
 * Node and Chrome, and between versions of Chrome. In a simulation that digit can decide who wins, so the seed
 * the dashboard chose would play out differently in the video. Simulations use these instead, never Math's own, and write
 * powers other than a square as multiplications wherever the outcome depends on them.
 *
 * The formulas are those of fdlibm (Sun Microsystems, 1993, freely usable), accurate to about the last digit.
 */

/** Pi / 2 in three parts, so that taking many quarter turns off an angle loses nothing. */
const QUARTER = [1.5707963267341256, 6.077100506303966e-11, 2.0222662487959506e-21];
const PI_LOW = 1.2246467991473532e-16;

const SIN = [-1.66666666666666324348e-1, 8.33333333332248946124e-3, -1.98412698298579493134e-4, 2.75573137070700676789e-6, -2.50507602534068634195e-8, 1.58969099521155010221e-10];
const COS = [4.16666666666666019037e-2, -1.38888888888741095749e-3, 2.48015872894767294178e-5, -2.75573143513906633035e-7, 2.08757232129817482790e-9, -1.13596475577881948265e-11];
const ATAN = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2,
];
/** Arctangent of 0.5, 1, 1.5 and infinity, each with what is lost by rounding it. */
const ATAN_AT = [
  [4.63647609000806093515e-1, 2.26987774529616870924e-17],
  [7.85398163397448278999e-1, 3.06161699786838301793e-17],
  [9.82793723247329054082e-1, 1.39033110312309984516e-17],
  [1.57079632679489655800, 6.12323399573676603587e-17],
];
const EXP = [1.66666666666666019037e-1, -2.77777777770155933842e-3, 6.61375632143793436117e-5, -1.65339022054652515390e-6, 4.13813679705723846039e-8];
const LN2 = [6.93147180369123816490e-1, 1.90821492927058770002e-10];

/** Sine between -45 and 45 degrees, of x plus the tiny `rest`. */
function sinNear(x: number, rest: number): number {
  const z = x * x;
  const r = SIN[1] + z * (SIN[2] + z * (SIN[3] + z * (SIN[4] + z * SIN[5])));
  return x - (z * (0.5 * rest - z * x * r) - rest - z * x * SIN[0]);
}

function cosNear(x: number, rest: number): number {
  const z = x * x;
  const r = z * (COS[0] + z * (COS[1] + z * (COS[2] + z * (COS[3] + z * (COS[4] + z * COS[5])))));
  const w = 1 - 0.5 * z;
  return w + (1 - w - 0.5 * z + (z * r - x * rest));
}

/** Sine of an angle `turned` quarter turns further on. */
function wave(angle: number, turned: number): number {
  const quarters = Math.round(angle / (Math.PI / 2));
  const far = angle - quarters * QUARTER[0];
  const near = far - quarters * QUARTER[1];
  const lost = far - near - quarters * QUARTER[1] - quarters * QUARTER[2];
  const x = near + lost;
  const rest = near - x + lost;
  const side = (((quarters + turned) % 4) + 4) % 4;
  const size = side % 2 === 0 ? sinNear(x, rest) : cosNear(x, rest);
  return side < 2 ? size : -size;
}

export const sin = (angle: number): number => wave(angle, 0);
export const cos = (angle: number): number => wave(angle, 1);

/** Arctangent of a number that is not negative. */
function atan(x: number): number {
  if (x >= 2 ** 66) return ATAN_AT[3][0];
  const at = x < 0.4375 ? -1 : x < 0.6875 ? 0 : x < 1.1875 ? 1 : x < 2.4375 ? 2 : 3;
  const t = at < 0 ? x : at === 0 ? (2 * x - 1) / (2 + x) : at === 1 ? (x - 1) / (x + 1) : at === 2 ? (x - 1.5) / (1 + 1.5 * x) : -1 / x;
  const z = t * t;
  const w = z * z;
  const odd = z * (ATAN[0] + w * (ATAN[2] + w * (ATAN[4] + w * (ATAN[6] + w * (ATAN[8] + w * ATAN[10])))));
  const even = w * (ATAN[1] + w * (ATAN[3] + w * (ATAN[5] + w * (ATAN[7] + w * ATAN[9]))));
  if (at < 0) return t - t * (odd + even);
  return ATAN_AT[at][0] - (t * (odd + even) - ATAN_AT[at][1] - t);
}

/** Direction of the point (x, y), from -pi to pi. */
export function atan2(y: number, x: number): number {
  const down = y < 0 || Object.is(y, -0);
  if (y === 0) return x > 0 || Object.is(x, 0) ? y : down ? -Math.PI : Math.PI;
  if (x === 0) return down ? -Math.PI / 2 : Math.PI / 2;
  const angle = atan(Math.abs(y / x));
  const size = x > 0 ? angle : Math.PI - (angle - PI_LOW);
  return down ? -size : size;
}

export const asin = (x: number): number => atan2(x, Math.sqrt((1 - x) * (1 + x)));
export const acos = (x: number): number => atan2(Math.sqrt((1 - x) * (1 + x)), x);

/** Length of the line from (0, 0) to (x, y). Worked out as Chrome does, which posted videos were made with. */
export function hypot(x: number, y: number): number {
  const [a, b] = [Math.abs(x), Math.abs(y)];
  const longest = Math.max(a, b);
  if (longest === 0) return 0;
  const [m, n] = [a / longest, b / longest];
  return Math.sqrt(m * m + n * n) * longest;
}

/** e to the power x. */
export function exp(x: number): number {
  if (x > 709) return Infinity;
  if (x < -708) return 0;
  const doublings = Math.round(x / Math.LN2);
  const high = x - doublings * LN2[0];
  const low = doublings * LN2[1];
  const r = high - low;
  const z = r * r;
  const c = r - z * (EXP[0] + z * (EXP[1] + z * (EXP[2] + z * (EXP[3] + z * EXP[4]))));
  return (1 - (low - (r * c) / (2 - c) - high)) * powerOfTwo(doublings);
}

export const tanh = (x: number): number => 1 - 2 / (exp(2 * x) + 1);

/** Exact, by writing the exponent into the number itself. */
const bits = new DataView(new ArrayBuffer(8));
function powerOfTwo(n: number): number {
  bits.setInt32(0, (n + 1023) << 20);
  return bits.getFloat64(0);
}
