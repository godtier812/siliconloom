import { expect, test } from "vitest";
import saved from "../expected/math-results.json" with { type: "json" };
import { names, toBits } from "./math-errors.ts";
import { inputs, results } from "./math-results.ts";

test.each(names)("%s gives exactly the saved 64 bits for every input", (name) => {
  const expected = saved[name].join(" ").split(" ");
  const actual = results(name);
  expect(actual.length).toBe(expected.length);
  expect(actual.length).toBeGreaterThan(10000);

  const different = actual.flatMap((bits, i) => (bits === expected[i] ? [] : [i]));
  const first = different[0];
  const x = inputs(name)[first];
  expect(
    different.length,
    `first at ${name}(${x}), input bits ${toBits(x)}: saved ${expected[first]}, got ${actual[first]}`,
  ).toBe(0);
});
