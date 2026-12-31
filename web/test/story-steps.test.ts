import { expect, test } from "vitest";
import { stepAt } from "../src/story/steps.ts";

test("a step begins once it has come a little over the middle of the window", () => {
  const height = 1000;
  const tops = (scrolled: number) => [100, 1400, 2700].map((top) => top - scrolled);
  expect(stepAt(tops(0), height)).toBe(0);
  expect(stepAt(tops(849), height)).toBe(0);
  expect(stepAt(tops(851), height)).toBe(1);
  expect(stepAt(tops(2151), height)).toBe(2);
  expect(stepAt(tops(9000), height)).toBe(2);
});

test("before the first step has begun, it is the first one", () => {
  expect(stepAt([900, 2000], 1000)).toBe(0);
});
