/**
 * Seeded random numbers. The same seed and stream name always give the same numbers.
 *
 * The generator is Philox4x32-10, from J. K. Salmon, M. A. Moraes, R. O. Dror and D. E. Shaw,
 * "Parallel Random Numbers: As Easy as 1, 2, 3" (SC11, 2011). This is our own code, using the
 * constants from the authors' Random123 library.
 *
 * It scrambles a counter with a key. For one key the scramble is one-to-one, so two different
 * counters never give the same block of output.
 */

const TWO_32 = 4294967296;
const ROUNDS = 10;
const MULTIPLIER_A = 0xd2511f53;
const MULTIPLIER_C = 0xcd9e8d57;
const KEY_STEP_0 = 0x9e3779b9;
const KEY_STEP_1 = 0xbb67ae85;

/** The upper 32 bits of a 32 x 32 bit product. Math.imul gives the lower 32. */
function multiplyHigh(a: number, b: number): number {
  const aLow = a & 0xffff;
  const aHigh = a >>> 16;
  const bLow = b & 0xffff;
  const bHigh = b >>> 16;
  // Long multiplication with 16-bit digits. No step goes past 32 bits, so nothing is rounded.
  const middle = aHigh * bLow + ((aLow * bLow) >>> 16);
  const carry = aLow * bHigh + (middle & 0xffff);
  return aHigh * bHigh + (middle >>> 16) + (carry >>> 16);
}

/** Scrambles four 32-bit counter words with two 32-bit key words, and writes four words to `out`. */
export function philox4x32(
  counter: ArrayLike<number>,
  key: ArrayLike<number>,
  out: Uint32Array,
): void {
  let [a, b, c, d] = [counter[0], counter[1], counter[2], counter[3]];
  let [key0, key1] = [key[0], key[1]];
  for (let round = 0; round < ROUNDS; round++) {
    const highA = multiplyHigh(MULTIPLIER_A, a);
    const lowA = Math.imul(MULTIPLIER_A, a);
    const highC = multiplyHigh(MULTIPLIER_C, c);
    const lowC = Math.imul(MULTIPLIER_C, c);
    a = highC ^ b ^ key0;
    b = lowC;
    c = highA ^ d ^ key1;
    d = lowA;
    key0 = (key0 + KEY_STEP_0) | 0;
    key1 = (key1 + KEY_STEP_1) | 0;
  }
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = d;
}

/** The largest multiple of `n` that is at most 2^32. */
export function fairLimit(n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > TWO_32) {
    throw new RangeError(`A range must be a whole number from 1 to 2^32, but it is ${n}.`);
  }
  return TWO_32 - (TWO_32 % n);
}

/**
 * One independent sequence of random numbers, such as "place" or "route".
 *
 * The seed is the key. The counter holds the block number in its first word and the name, one byte
 * per character, in the other three. Different names therefore never share a block, and drawing
 * more from one stream cannot change another. A stream repeats after 2^34 draws.
 */
export class RandomStream {
  readonly #key: Uint32Array;
  readonly #counter = new Uint32Array(4);
  readonly #block = new Uint32Array(4);
  #used = 4; // how many words of the current block are spent

  constructor(seed: number, name: string) {
    if (!Number.isSafeInteger(seed) || seed < 0) {
      throw new RangeError(`A seed must be a whole number from 0 to 2^53 - 1, but it is ${seed}.`);
    }
    if (!/^[a-z][a-z0-9.-]{0,11}$/.test(name)) {
      throw new RangeError(
        `A stream name must be 1 to 12 characters: a lowercase letter, then lowercase letters, digits, dots or dashes. It is "${name}".`,
      );
    }
    this.#key = Uint32Array.of(seed, Math.floor(seed / TWO_32));
    for (let i = 0; i < name.length; i++) {
      this.#counter[1 + (i >> 2)] |= name.charCodeAt(i) << (8 * (i & 3));
    }
  }

  /** The next whole number from 0 to 2^32 - 1. */
  next(): number {
    if (this.#used === 4) {
      philox4x32(this.#counter, this.#key, this.#block);
      this.#counter[0] += 1;
      this.#used = 0;
    }
    return this.#block[this.#used++];
  }

  /** A whole number from 0 to n - 1, each exactly as likely as the others. */
  below(n: number): number {
    // 2^32 is rarely a multiple of n, so plain `next() % n` would favor small results.
    // Draws in the uneven part at the top are thrown away. On average that takes under one retry.
    const limit = fairLimit(n);
    let draw = this.next();
    while (draw >= limit) draw = this.next();
    return draw % n;
  }
}
