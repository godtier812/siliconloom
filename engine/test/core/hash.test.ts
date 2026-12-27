import { describe, expect, test } from "vitest";
import { hashOf, lengthInBits, sha256, toBytes } from "../../src/core/hash.ts";
import { RandomStream } from "../../src/core/random.ts";

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

describe("SHA-256 matches its published test values", () => {
  // From SHA256ShortMsg.rsp in NIST's Cryptographic Algorithm Validation Program.
  test.each([
    ["empty input", "", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    [
      "55 bytes, the most that fit in one block",
      "3ebfb06db8c38d5ba037f1363e118550aad94606e26835a01af05078533cc25f2f39573c04b632f62f68c294ab31f2a3e2a1a0d8c2be51",
      "6595a2ef537a69ba8583dfbf7f5bec0ab1f93ce4c8ee1916eff44a93af5749c4",
    ],
    [
      "56 bytes, the fewest that need a second block",
      "2d52447d1244d2ebc28650e7b05654bad35b3a68eedc7f8515306b496d75f3e73385dd1b002625024b81a02f2fd6dffb6e6d561cb7d0bd7a",
      "cfb88d6faf2de3a69d36195acec2e255e2af2b7d933997f348e09f6ce5758360",
    ],
    [
      "64 bytes, one full block",
      "5a86b737eaea8ee976a0a24da63e7ed7eefad18a101c1211e2b3650c5187c2a8a650547208251f6d4237e661c7bf4c77f335390394c37fa1a9f9be836ac28509",
      "42e61e174fbb3897d6dd6cef3dd2802fe67b331953b06114a65c772859dfc1aa",
    ],
  ])("NIST: %s", (_name, message, expected) => {
    expect(sha256(fromHex(message))).toBe(expected);
  });

  // From the test program in RFC 6234.
  test("RFC 6234: abc", () => {
    expect(sha256(ascii("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  test('RFC 6234: a million times "a"', () => {
    expect(sha256(new Uint8Array(1_000_000).fill(97))).toBe(
      "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0",
    );
  });
});

describe("SHA-256 ends with the length in bits, as 8 bytes", () => {
  // 512 MB is 2^29 bytes, or 2^32 bits: the first size that needs more than the last 4 bytes.
  test.each([
    [0, "0000000000000000"],
    [1, "0000000000000008"],
    [2 ** 29 - 1, "00000000fffffff8"],
    [2 ** 29, "0000000100000000"],
    [2 ** 29 + 1, "0000000100000008"],
    [5 * 2 ** 29 + 3, "0000000500000018"],
  ])("%i bytes", (byteCount, expected) => {
    expect(toHex(lengthInBits(byteCount))).toBe(expected);
  });

  test("random sizes up to 2^53 - 1 bytes agree with JavaScript's exact big integers", () => {
    const random = new RandomStream(1, "test.length");
    const sizes = Array.from({ length: 1000 }, () => {
      const size = random.below(2 ** 21) * 2 ** 32 + random.next();
      return Math.floor(size / 2 ** random.below(53)); // small, medium and huge sizes
    });
    for (const size of [...sizes, Number.MAX_SAFE_INTEGER]) {
      const expected = (BigInt(size) * 8n).toString(16).padStart(16, "0");
      expect(toHex(lengthInBits(size)), `${size} bytes`).toBe(expected);
    }
  });
});

test("SHA-256 of part of a larger buffer reads only that part", () => {
  const large = Uint8Array.from({ length: 300 }, (_, i) => i % 251);
  // 100 bytes: one full block and a remainder, which are read in different ways.
  expect(sha256(large.subarray(10, 110))).toBe(sha256(large.slice(10, 110)));
});

describe("a value has exactly one form in bytes", () => {
  test("every byte of a small example", () => {
    const value = { b: [1, -0], a: "é" };
    const expected = [
      "00000001", // format version 1
      "06 00000002", // a record with 2 fields, sorted by name
      "00000001 0061", // the name "a": 1 character
      "04 00000001 00e9", // text of 1 character
      "00000001 0062", // the name "b"
      "05 00000002", // a list of 2 values
      "03 3ff0000000000000", // the number 1
      "03 8000000000000000", // the number -0
    ].join("");
    expect(toHex(toBytes(value))).toBe(expected.replaceAll(" ", ""));
  });

  test("every byte of the other types", () => {
    const value = [null, false, true, Uint8Array.of(255), Int32Array.of(-2), Float64Array.of(0.5)];
    const expected = [
      "00000001 05 00000006",
      "00 01 02", // null, false, true
      "07 00000001 ff",
      "08 00000001 fffffffe",
      "09 00000001 3fe0000000000000",
    ].join("");
    expect(toHex(toBytes(value))).toBe(expected.replaceAll(" ", ""));
  });

  test("the hash is SHA-256 of those bytes", () => {
    const value = { gates: 20, name: "adder4" };
    expect(hashOf(value)).toBe(sha256(toBytes(value)));
  });

  test("the order in which fields were written does not matter", () => {
    expect(hashOf({ a: 1, b: 2 })).toBe(hashOf({ b: 2, a: 1 }));
  });

  test("fields are sorted by character code, not in the order of a language", () => {
    // In the code, "B" is 0042 and "a" is 0061. A dictionary would put "a" first.
    const expected = [
      "00000001 06 00000002",
      "00000001 0042 03 4000000000000000", // the name "B" and the number 2
      "00000001 0061 03 3ff0000000000000", // the name "a" and the number 1
    ].join("");
    expect(toHex(toBytes({ a: 1, B: 2 }))).toBe(expected.replaceAll(" ", ""));
  });

  test("a plain object without a prototype counts as a record", () => {
    expect(hashOf(Object.assign(Object.create(null) as object, { a: 1 }))).toBe(hashOf({ a: 1 }));
  });

  test("the order of a list does matter", () => {
    expect(hashOf([1, 2])).not.toBe(hashOf([2, 1]));
  });

  test("large values survive the growing buffer", () => {
    const long = new Int32Array(10_000).map((_, i) => i * 7919);
    const bytes = toBytes([long, "end"]);
    expect(bytes.length).toBe(4 + 5 + (5 + 40_000) + (5 + 6));
    expect(toHex(bytes.slice(-11))).toBe("04000000030065006e0064");
    expect(new DataView(bytes.buffer, bytes.byteOffset).getInt32(4 + 5 + 5 + 4 * 9_999)).toBe(
      9_999 * 7919,
    );
  });
});

/** The wrong way: write every part as text, one after another. */
function joined(value: unknown): string {
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(([name, part]) => (Array.isArray(value) ? "" : name) + joined(part))
      .join("");
  }
  return String(value);
}

describe("values that look alike when joined together get different hashes", () => {
  test.each([
    { a: ["ab", "c"], b: ["a", "bc"] },
    { a: [12, 3], b: [1, 23] },
    { a: [[1, 2], [3]], b: [[1], [2, 3]] },
    { a: [[], [1]], b: [[1], []] },
    { a: [1], b: ["1"] },
    { a: [null], b: ["null"] },
    { a: { ab: "c" }, b: { a: "bc" } },
    { a: { net: 1, x: 2 }, b: { net: "1x2" } },
  ])("$a and $b", ({ a, b }) => {
    expect(joined(a)).toBe(joined(b));
    expect(hashOf(a)).not.toBe(hashOf(b));
  });

  test("the same raw bytes in different kinds of array", () => {
    const four = [Int32Array.of(1), Uint8Array.of(0, 0, 0, 1), [1], [0, 0, 0, 1]];
    expect(new Set(four.map((value) => hashOf(value))).size).toBe(4);
  });
});

describe("special numbers", () => {
  test("0 and -0 are different, also inside a number array", () => {
    expect(hashOf(-0)).not.toBe(hashOf(0));
    expect(hashOf(Float64Array.of(-0))).not.toBe(hashOf(Float64Array.of(0)));
  });
  test("a change in the last bit changes the hash", () => {
    expect(hashOf(1 + Number.EPSILON)).not.toBe(hashOf(1));
  });
  test("infinity has a hash of its own", () => {
    expect(new Set([Infinity, -Infinity, Number.MAX_VALUE].map((x) => hashOf(x))).size).toBe(3);
  });
  test("NaN is refused, and the message says where it is", () => {
    expect(() => hashOf(NaN)).toThrow(/NaN/);
    expect(() => hashOf({ gates: [{ x: 1 }, { x: NaN }] })).toThrow(/gates\[1\]\.x.*NaN/);
    expect(() => hashOf({ delays: Float64Array.of(1, 2, NaN) })).toThrow(/delays\[2\].*NaN/);
  });
});

describe("values without one clear form are refused, and the message says where", () => {
  class Point {
    x = 1;
  }
  test.each([
    ["a missing value", { a: undefined }, /a.*undefined/],
    ["a hole in a list", [1, , 3], /\[1\].*undefined/], // eslint-disable-line no-sparse-arrays
    ["a function", { f: () => 1 }, /f.*function/],
    ["a map", { m: new Map() }, /m.*Map/],
    ["a date", [new Date(0)], /\[0\].*Date/],
    ["a class", { p: new Point() }, /p.*Point/],
    ["another array type", { w: Uint16Array.of(1) }, /w.*Uint16Array/],
    ["a big integer", { n: 1n }, /n.*bigint/],
    ["a field on a list", { nets: Object.assign([1, 2], { note: "x" }) }, /nets.*besides/],
    ["a symbol on a list", { nets: Object.assign([1], { [Symbol("s")]: 2 }) }, /nets.*besides/],
    ["a field named by a symbol", { gate: { x: 1, [Symbol("s")]: 2 } }, /gate.*left out/],
    [
      "a hidden field",
      { gate: Object.defineProperty({ x: 1 }, "y", { value: 2, enumerable: false }) },
      /gate.*left out/,
    ],
  ])("%s", (_name, value, message) => {
    expect(() => hashOf(value)).toThrow(message);
  });
});
