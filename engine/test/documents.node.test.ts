/**
 * Numbers in documents must not be typed from memory. An invisible note in front of a number says where
 * it comes from, and this test compares the two:
 *
 *   <!--=adder4.seeds.wire_um.median-->193            bench/results.json, by the name of the design
 *   <!--=engine/src/place/place.ts#MOVES_PER_GATE-->4,000    a constant in the source code
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import results from "../../bench/results.json" with { type: "json" };

const root = resolve(import.meta.dirname, "../..");
const NOTE = /<!--=([^>]+?)-->\s*([\d,]+(?:\.\d+)?)/g;

/** Every other number that a document may contain, because it is a name, a definition or simple math. */
const ALLOWED: Record<string, string[]> = {
  "docs/HOW_IT_WORKS.md": ["4", "8", "0", "1", "130", "256"],
  // The sizes of the designs, the version of Node, and that of the license.
  "README.md": ["4", "8", "26.15.1", "26", "2.0"],
};

function valueOf(source: string): number {
  const [file, name] = source.split("#");
  if (name !== undefined) {
    const code = readFileSync(resolve(root, file), "utf8");
    const found = new RegExp(`const ${name}(?:: \\w+)? = ([\\d_.]+);`).exec(code);
    if (found === null) throw new Error(`${file} has no constant ${name}.`);
    return Number(found[1].replaceAll("_", ""));
  }
  const [design, ...path] = source.split(".");
  let value: unknown = results.designs.find((entry) => entry.name === design);
  for (const key of path) value = (value as Record<string, unknown> | undefined)?.[key];
  if (typeof value !== "number") throw new Error(`bench/results.json has no number ${source}.`);
  return value;
}

test("HOW_IT_WORKS.md states the rule of the placer as the code has it", () => {
  const text = readFileSync(resolve(root, "docs/HOW_IT_WORKS.md"), "utf8");
  // engine/test/place/acceptance.test.ts checks that the placer really behaves like this.
  expect(text).toContain("A move that makes it longer by *d* stays with probability e^(-*d*/*T*).");
  expect(text).toContain(
    "It takes the box around all pins of a net, and counts half the way around it.",
  );
  const code = readFileSync(resolve(root, "engine/src/place/place.ts"), "utf8");
  expect(code).toContain("exp(-longer / temperature)");
});

describe.each(Object.keys(ALLOWED))("%s", (path) => {
  const text = readFileSync(resolve(root, path), "utf8");
  const notes = [...text.matchAll(NOTE)].map(([, source, shown]) => ({ source, shown }));

  test("every number with a note equals its source, rounded as shown", () => {
    expect(notes.length).toBeGreaterThan(5);
    for (const { source, shown } of notes) {
      const digits = shown.split(".")[1]?.length ?? 0;
      const expected = valueOf(source).toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      expect(shown, source).toBe(expected);
    }
  });

  test("every other number is on the short list of exceptions", () => {
    const rest = text
      .replaceAll(NOTE, "")
      .replaceAll(/\]\([^)]*\)|<http[^>]*>/g, "]") // addresses of links
      .replaceAll(/`[^`]*`/g, "") // code
      .replaceAll(/\b(SKY130|met[1-5]|li1|SHA-256|3D|M\d)\b/g, ""); // names
    const numbers = rest.match(/\d[\d,.]*\d|\d/g) ?? [];
    expect(numbers.filter((number) => !ALLOWED[path].includes(number))).toEqual([]);
  });
});
