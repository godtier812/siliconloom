import { expect, test } from "vitest";
import { inWords, number, range } from "../src/results/format.ts";

test("a value that nobody measured never looks like a number", () => {
  expect(number(null)).toBe("not measured yet");
  expect(number(null, "µm")).toBe("not measured yet");
  expect(range(null)).toBe("not measured yet");
  expect(number(0, "µm")).toBe("0 µm");
});

test("numbers keep the digits that the file has, up to a limit", () => {
  expect(number(1045)).toBe("1,045");
  expect(number(3890.3, "µm")).toBe("3,890.3 µm");
  expect(number(4113.9456, "µm²")).toBe("4,113.9 µm²");
  expect(number(195.86, "µm")).toBe("195.9 µm");
  expect(() => number(Number.NaN)).toThrow(RangeError);
});

test("times keep three digits, and show the median before the spread", () => {
  expect(range({ low: 0.00417, median: 0.00475, high: 0.0124 })).toBe(
    "0.00475 (0.00417 to 0.0124)",
  );
  expect(range({ low: 607, median: 610, high: 619 })).toBe("610 (607 to 619)");
  expect(range({ low: 1.19, median: 1.2, high: 1.37 })).toBe("1.20 (1.19 to 1.37)");
});

test("a date in the file becomes a date in words", () => {
  expect(inWords("2026-12-27")).toBe("December 27, 2026");
  expect(inWords("2027-01-05")).toBe("January 5, 2027");
});
