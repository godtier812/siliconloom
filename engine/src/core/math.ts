/**
 * exp, log, sin and cos that do not depend on how a browser rounds its own versions of them.
 *
 * JavaScript lets each browser round its own Math.exp and friends differently. The functions here
 * use only + - * / and exact bit operations, which the standard defines to the last bit.
 *
 * The method and constants come from fdlibm, Sun's "Freely Distributable LIBM"
 * (https://netlib.org/fdlibm, files e_exp.c, e_log.c, e_rem_pio2.c, k_sin.c and k_cos.c). The last
 * line of `cosNearZero` follows FreeBSD's simpler version of k_cos.c. Translated to TypeScript, with
 * some speed shortcuts removed, a smaller range for angles, and errors instead of NaN and infinity.
 *
 * @license
 * ====================================================
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 *
 * Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this
 * software is freely granted, provided that this notice
 * is preserved.
 * ====================================================
 * Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved.
 *
 * Permission to use, copy, modify, and distribute this
 * software is freely granted, provided that this notice
 * is preserved.
 * ====================================================
 */

// --- bits -----------------------------------------------------------------------------------------
// A number is 64 bits: 1 for the sign, 11 for the power of two, 52 for the digits. The "high word" is
// the first 32 of them, so it holds the sign, the power of two and the first 20 digits.

const view = new DataView(new ArrayBuffer(8));
const BIG_ENDIAN = false; // the highest byte first (DataView asks "little-endian?")

function fromWords(high: number, low: number): number {
  view.setUint32(0, high, BIG_ENDIAN);
  view.setUint32(4, low, BIG_ENDIAN);
  return view.getFloat64(0, BIG_ENDIAN);
}

function highWord(x: number): number {
  view.setFloat64(0, x, BIG_ENDIAN);
  return view.getInt32(0, BIG_ENDIAN);
}

function withHighWord(x: number, high: number): number {
  view.setFloat64(0, x, BIG_ENDIAN);
  view.setInt32(0, high, BIG_ENDIAN);
  return view.getFloat64(0, BIG_ENDIAN);
}

function requireFinite(name: string, x: number): void {
  if (!Number.isFinite(x)) {
    throw new RangeError(`${name} needs an ordinary number, but it got ${x}.`);
  }
}

// --- exp and log ----------------------------------------------------------------------------------

// ln 2 in two parts. The first ends in zeros, so multiplying it by a whole number is exact.
const LN2_HIGH = fromWords(0x3fe62e42, 0xfee00000);
const LN2_LOW = fromWords(0x3dea39ef, 0x35793c76);
const ONE_OVER_LN2 = fromWords(0x3ff71547, 0x652b82fe);

const EXP_LARGEST = fromWords(0x40862e42, 0xfefa39ef); // about 709.78: above it, no number is big enough
const EXP_SMALLEST = fromWords(0xc0874910, 0xd52d3051); // about -745.13: below it, the result rounds to 0
const EXP_TINY = fromWords(0x3e300000, 0); // 2^-28
const EXP_REDUCE = fromWords(0x3fd62e43, 0); // about half of ln 2
const TWO_TO_MINUS_1000 = fromWords(0x01700000, 0);

const P1 = fromWords(0x3fc55555, 0x5555553e);
const P2 = fromWords(0xbf66c16c, 0x16bebd93);
const P3 = fromWords(0x3f11566a, 0xaf25de2c);
const P4 = fromWords(0xbebbbd41, 0xc5d26bf1);
const P5 = fromWords(0x3e663769, 0x72bea4d0);

/** e to the power x, for x up to about 709.78. Results too small for a number are 0. */
export function exp(x: number): number {
  requireFinite("exp", x);
  if (x > EXP_LARGEST) {
    throw new RangeError(`exp works up to about 709.78, but it got ${x}. The result is too large.`);
  }
  if (x < EXP_SMALLEST) return 0;
  const size = x < 0 ? -x : x;
  if (size < EXP_TINY) return 1 + x;

  // Take out whole steps of ln 2: x = k ln 2 + r, with r between about -0.35 and 0.35.
  // Then exp(x) = 2^k exp(r). The small part r is kept as high - low, to save its last digits.
  let k = 0;
  let high = x;
  let low = 0;
  if (size >= EXP_REDUCE) {
    k = (ONE_OVER_LN2 * x + (x < 0 ? -0.5 : 0.5)) | 0;
    high = x - k * LN2_HIGH;
    low = k * LN2_LOW;
  }
  const r = high - low;

  // exp(r) from a short formula that is only accurate for small r.
  const z = r * r;
  const c = r - z * (P1 + z * (P2 + z * (P3 + z * (P4 + z * P5))));
  if (k === 0) return 1 - ((r * c) / (c - 2) - r);
  const y = 1 - (low - (r * c) / (2 - c) - high);

  // Multiply by 2^k by adding k to the power of two inside the bits. Results below 2^-1021 go
  // through a detour, because their bits are laid out differently.
  if (k >= -1021) return withHighWord(y, highWord(y) + (k << 20));
  return withHighWord(y, highWord(y) + ((k + 1000) << 20)) * TWO_TO_MINUS_1000;
}

const SMALLEST_NORMAL = fromWords(0x00100000, 0); // 2^-1022
const TWO_TO_54 = fromWords(0x43500000, 0);

const L1 = fromWords(0x3fe55555, 0x55555593);
const L2 = fromWords(0x3fd99999, 0x9997fa04);
const L3 = fromWords(0x3fd24924, 0x94229359);
const L4 = fromWords(0x3fcc71c5, 0x1d8e78af);
const L5 = fromWords(0x3fc74664, 0x96cb03de);
const L6 = fromWords(0x3fc39a09, 0xd078c69f);
const L7 = fromWords(0x3fc2f112, 0xdf3e5244);

/** The natural logarithm of x, for every x above 0. */
export function log(x: number): number {
  requireFinite("log", x);
  if (x <= 0) throw new RangeError(`log needs a number above 0, but it got ${x}.`);

  // Split x = 2^k (1 + f), with 1 + f between about 0.71 and 1.41. Then log(x) = k ln 2 + log(1 + f).
  let k = 0;
  if (x < SMALLEST_NORMAL) {
    x *= TWO_TO_54;
    k = -54;
  }
  const high = highWord(x);
  const digits = high & 0xfffff;
  const aboveRoot2 = (digits + 0x95f64) & 0x100000; // if set, use half of the number and one more k
  k += (high >> 20) - 1023 + (aboveRoot2 >> 20);
  const f = withHighWord(x, digits | (aboveRoot2 ^ 0x3ff00000)) - 1;

  if (((digits + 2) & 0xfffff) < 3) {
    // f is smaller than about 2^-20, so three terms of the series are enough.
    if (f === 0) return k * LN2_HIGH + k * LN2_LOW;
    const rest = f * f * (0.5 - 0.3333333333333333 * f);
    return k * LN2_HIGH - (rest - k * LN2_LOW - f);
  }

  const s = f / (2 + f);
  const z = s * s;
  const w = z * z;
  const even = w * (L2 + w * (L4 + w * L6));
  const odd = z * (L1 + w * (L3 + w * (L5 + w * L7)));
  const rest = odd + even;
  if (digits >= 0x6147a && digits <= 0x6b851) {
    // Close to the square root of 2, taking f*f/2 out separately loses fewer digits.
    const half = 0.5 * f * f;
    return k * LN2_HIGH - (half - (s * (half + rest) + k * LN2_LOW) - f);
  }
  return k * LN2_HIGH - (s * (f - rest) - k * LN2_LOW - f);
}

// --- sin and cos ----------------------------------------------------------------------------------

const MAX_ANGLE = 524288; // 2^19. Larger angles need a much longer method.
const ANGLE_REDUCE = fromWords(0x3fe921fc, 0); // about pi/4
const TWO_OVER_PI = fromWords(0x3fe45f30, 0x6dc9c883);

// pi/2 in pieces. Each PART ends in zeros, so multiplying it by a whole number up to 2^19 is exact.
// Each REST is what remains of pi/2 after the parts before it.
const HALF_PI_PART_1 = fromWords(0x3ff921fb, 0x54400000);
const HALF_PI_REST_1 = fromWords(0x3dd0b461, 0x1a626331);
const HALF_PI_PART_2 = fromWords(0x3dd0b461, 0x1a600000);
const HALF_PI_REST_2 = fromWords(0x3ba3198a, 0x2e037073);
const HALF_PI_PART_3 = fromWords(0x3ba3198a, 0x2e000000);
const HALF_PI_REST_3 = fromWords(0x397b839a, 0x252049c1);

/** Writes x as n quarter turns plus a small angle, high + low, between about -pi/4 and pi/4. */
function takeOutQuarterTurns(name: string, x: number): { n: number; high: number; low: number } {
  requireFinite(name, x);
  const size = x < 0 ? -x : x;
  if (size > MAX_ANGLE) {
    throw new RangeError(`${name} works for angles from -524288 to 524288, but it got ${x}.`);
  }
  if (size < ANGLE_REDUCE) return { n: 0, high: x, low: 0 };

  const n = (size * TWO_OVER_PI + 0.5) | 0;
  let left = size - n * HALF_PI_PART_1;
  let rest = n * HALF_PI_REST_1;
  let high = left - rest;
  // Close to a multiple of pi/2, the subtraction cancels the leading digits. If too many are gone,
  // repeat it with more digits of pi.
  const lostBits = (): number => (highWord(size) >> 20) - ((highWord(high) >> 20) & 0x7ff);
  const subtractMore = (part: number, restOfPi: number): void => {
    const before = left;
    left = before - n * part;
    rest = n * restOfPi - (before - left - n * part);
    high = left - rest;
  };
  if (lostBits() > 16) {
    subtractMore(HALF_PI_PART_2, HALF_PI_REST_2);
    if (lostBits() > 49) subtractMore(HALF_PI_PART_3, HALF_PI_REST_3);
  }
  const low = left - high - rest;
  return x < 0 ? { n: -n, high: -high, low: -low } : { n, high, low };
}

const SIN_TINY = fromWords(0x3e400000, 0); // 2^-27
const S1 = fromWords(0xbfc55555, 0x55555549);
const S2 = fromWords(0x3f811111, 0x1110f8a6);
const S3 = fromWords(0xbf2a01a0, 0x19c161d5);
const S4 = fromWords(0x3ec71de3, 0x57b1fe7d);
const S5 = fromWords(0xbe5ae5e6, 0x8a2b9ceb);
const S6 = fromWords(0x3de5d93a, 0x5acfd57c);

/** sin(x + y) for x between about -pi/4 and pi/4. y holds digits that did not fit in x. */
function sinNearZero(x: number, y: number): number {
  if (x < SIN_TINY && x > -SIN_TINY) return x;
  const z = x * x;
  const v = z * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  if (y === 0) return x + v * (S1 + z * r);
  return x - (z * (0.5 * y - v * r) - y - v * S1);
}

const C1 = fromWords(0x3fa55555, 0x5555554c);
const C2 = fromWords(0xbf56c16c, 0x16c15177);
const C3 = fromWords(0x3efa01a0, 0x19cb1590);
const C4 = fromWords(0xbe927e4f, 0x809c52ad);
const C5 = fromWords(0x3e21ee9e, 0xbdb4b1c4);
const C6 = fromWords(0xbda8fae9, 0xbe8838d4);

/** cos(x + y) for x between about -pi/4 and pi/4. y holds digits that did not fit in x. */
function cosNearZero(x: number, y: number): number {
  const z = x * x;
  const w = z * z;
  const r = z * (C1 + z * (C2 + z * C3)) + w * w * (C4 + z * (C5 + z * C6));
  const half = 0.5 * z;
  const main = 1 - half;
  return main + (1 - main - half + (z * r - x * y));
}

/** The sine of x, in radians, for x from -524288 to 524288. */
export function sin(x: number): number {
  const { n, high, low } = takeOutQuarterTurns("sin", x);
  const quarter = n & 3;
  const result = quarter & 1 ? cosNearZero(high, low) : sinNearZero(high, low);
  return quarter & 2 ? -result : result;
}

/** The cosine of x, in radians, for x from -524288 to 524288. */
export function cos(x: number): number {
  const { n, high, low } = takeOutQuarterTurns("cos", x);
  const quarter = n & 3;
  const result = quarter & 1 ? sinNearZero(high, low) : cosNearZero(high, low);
  return quarter === 1 || quarter === 2 ? -result : result;
}
