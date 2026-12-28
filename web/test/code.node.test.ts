import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { constant, cut, placerParts } from "../src/algorithms/code.ts";

const SOURCE = `/** About one. */
function one(): number {
  const list = [1, 2];
  if (list.length > 1) {
    return 1;
  }
  return 0;
}

class Box {
  /**
   * About two.
   */
  two(): void {
    for (const a of []) {
      run(a);
    }
  }
}
const STEPS = 1_200;
const HOT: Nm = 0.5;
`;

test("cuts from a line to the brace that closes it, with the comment above, and without the indent", () => {
  expect(cut(SOURCE, "function one(")).toBe(SOURCE.slice(0, SOURCE.indexOf("\n\nclass")));
  expect(cut(SOURCE, "two(): void {")).toBe(
    "/**\n * About two.\n */\ntwo(): void {\n  for (const a of []) {\n    run(a);\n  }\n}",
  );
  expect(cut(SOURCE, "for (const a of")).toBe("for (const a of []) {\n  run(a);\n}");
});

test("refuses a part that is missing or that exists twice, so that a page cannot show the wrong one", () => {
  expect(() => cut(SOURCE, "three()")).toThrow("three()");
  expect(() => cut(SOURCE, "return")).toThrow("return");
});

test("reads numbers that have a name, and refuses one that is missing", () => {
  expect(constant(SOURCE, "STEPS")).toBe(1200);
  expect(constant(SOURCE, "HOT")).toBe(0.5);
  expect(() => constant(SOURCE, "COLD")).toThrow("COLD");
});

test("finds the parts of the placer that the placement page shows", () => {
  const source = readFileSync(new URL("../../engine/src/place/place.ts", import.meta.url), "utf8");
  const lines = placerParts(source).join("\n").split("\n");
  expect(lines.length).toBeGreaterThan(25);
  expect(lines.length).toBeLessThan(40);
  for (const line of lines) expect(source).toContain(line);
});
