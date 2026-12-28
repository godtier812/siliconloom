import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { designFiles } from "../../../scripts/make-designs.ts";

test("the saved designs are exactly what the script makes", async () => {
  const files = await designFiles();
  expect(Object.keys(files)).toEqual(["adder4.json", "mult8.json"]);
  for (const [name, text] of Object.entries(files)) {
    expect(readFileSync(resolve(import.meta.dirname, "../../../designs", name), "utf8")).toBe(text);
  }
});
