import { describe, expect, test } from "vitest";
import { fairLimit, philox4x32, RandomStream } from "../../src/core/random.ts";

const TWO_32 = 4294967296;

function block(counter: number[], key: number[]): number[] {
  const out = new Uint32Array(4);
  philox4x32(counter, key, out);
  return Array.from(out);
}

function draws(stream: RandomStream, count: number): number[] {
  return Array.from({ length: count }, () => stream.next());
}

describe("the generator matches its published outputs", () => {
  // From the authors' own test file: tests/kat_vectors in DEShawResearch/random123.
  // Copyright 2010-2012, D. E. Shaw Research.
  test.each([
    {
      name: "all bits 0",
      counter: [0, 0, 0, 0],
      key: [0, 0],
      expected: [0x6627e8d5, 0xe169c58d, 0xbc57ac4c, 0x9b00dbd8],
    },
    {
      name: "all bits 1",
      counter: [0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff],
      key: [0xffffffff, 0xffffffff],
      expected: [0x408f276d, 0x41c83b0e, 0xa20bc7c6, 0x6d5451fd],
    },
    {
      name: "digits of pi",
      counter: [0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344],
      key: [0xa4093822, 0x299f31d0],
      expected: [0xd16cfe09, 0x94fdcceb, 0x5001e420, 0x24126ea1],
    },
  ])("Random123 reference: $name", ({ counter, key, expected }) => {
    expect(block(counter, key)).toEqual(expected);
  });

  test("C++ standard draft: draw 10,000 with the default seed is 1955073260", () => {
    // Draws come in blocks of 4 and counting starts at 0, so draw 10,000 is the last of block 2,499.
    const defaultSeed = 20111115;
    expect(block([2499, 0, 0, 0], [defaultSeed, 0])[3]).toBe(1955073260);
  });
});

describe("streams", () => {
  test("the same seed and name give the same numbers", () => {
    expect(draws(new RandomStream(1, "place"), 1000)).toEqual(
      draws(new RandomStream(1, "place"), 1000),
    );
  });

  test("extra draws in one stream do not change another", () => {
    const alone = draws(new RandomStream(1, "route"), 100);

    const place = new RandomStream(1, "place");
    const route = new RandomStream(1, "route");
    const mixed = Array.from({ length: 100 }, () => {
      draws(place, 7);
      return route.next();
    });

    expect(mixed).toEqual(alone);
  });

  test("another name or another seed gives other numbers", () => {
    const firstDraws = [
      new RandomStream(1, "place"),
      new RandomStream(1, "route"),
      new RandomStream(1, "place.swap"),
      new RandomStream(2, "place"),
      new RandomStream(1 + TWO_32, "place"), // differs from seed 1 only above 32 bits
    ].map((stream) => draws(stream, 4).join());
    expect(new Set(firstDraws).size).toBe(firstDraws.length);
  });

  test("every character of the name counts", () => {
    const base = "abcdefghijkl";
    const names = [base, ...Array.from(base, (_, i) => `${base.slice(0, i)}z${base.slice(i + 1)}`)];
    const firstDraws = names.map((name) => draws(new RandomStream(1, name), 4).join());
    expect(new Set(firstDraws).size).toBe(13);
  });

  test("a stream walks through the blocks in order", () => {
    // "a" is character 97, stored in the second counter word. Seed 5 is the first key word.
    const expected = [0, 1, 2].flatMap((index) => block([index, 97, 0, 0], [5, 0]));
    expect(draws(new RandomStream(5, "a"), 12)).toEqual(expected);
  });

  test.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("refuses seed %s", (seed) => {
    expect(() => new RandomStream(seed, "place")).toThrow(/seed/i);
  });

  test.each(["", "Place", "place 1", "é", "thirteenchars"])('refuses name "%s"', (name) => {
    expect(() => new RandomStream(1, name)).toThrow(/name/i);
  });
});

describe("picking from a range", () => {
  test.each([1, 2, 3, 10, 1408, 65537, 2 ** 31 + 1, 3 * 2 ** 30, TWO_32 - 1, TWO_32])(
    "the limit for %i is the largest multiple that fits in 32 bits",
    (n) => {
      const limit = fairLimit(n);
      expect(limit % n).toBe(0); // so every remainder is hit equally often below the limit
      expect(limit).toBeLessThanOrEqual(TWO_32);
      expect(limit + n).toBeGreaterThan(TWO_32);
    },
  );

  test("draws at or above the limit are thrown away, and the rest give the remainder", () => {
    const n = 3 * 2 ** 30; // a quarter of all draws land above the limit
    const raw = draws(new RandomStream(1, "test"), 1000);
    const kept = raw.filter((draw) => draw < fairLimit(n)).map((draw) => draw % n);
    expect(kept.length).toBeLessThan(1000);

    const stream = new RandomStream(1, "test");
    expect(kept.map(() => stream.below(n))).toEqual(kept);
  });

  test("a draw exactly at the limit is thrown away too", () => {
    // Too rare to meet by chance, so use the first draw itself as the range. Above 2^31, only one
    // multiple of it fits in 32 bits, which puts the limit exactly on that draw.
    const seed = [1, 2, 3, 4, 5].find((s) => new RandomStream(s, "test").next() > 2 ** 31)!;
    const [first, ...rest] = draws(new RandomStream(seed, "test"), 100);
    expect(fairLimit(first)).toBe(first);
    expect(new RandomStream(seed, "test").below(first)).toBe(rest.find((draw) => draw < first));
  });

  test("a range where the remainder method is badly unfair comes out even", () => {
    // Taking the remainder would put half of the results in the lowest third.
    const n = 3 * 2 ** 30;
    const stream = new RandomStream(1, "test");
    const thirds = [0, 0, 0];
    for (let i = 0; i < 30000; i++) thirds[Math.floor(stream.below(n) / 2 ** 30)] += 1;
    for (const count of thirds) expect(Math.abs(count - 10000)).toBeLessThan(400);
  });

  test("small ranges reach every number and stay inside", () => {
    const stream = new RandomStream(1, "test");
    const seen = new Set(Array.from({ length: 1000 }, () => stream.below(6)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(stream.below(1)).toBe(0);
  });

  test.each([0, -1, 2.5, NaN, TWO_32 + 1])("refuses a range of %s", (n) => {
    expect(() => new RandomStream(1, "test").below(n)).toThrow(/range/i);
  });
});
