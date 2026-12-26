import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import results from "../../bench/results.json" with { type: "json" };
import { inputs } from "../../engine/test/core/math-results.ts";

const { versions, functions, ...totals } = results.builtInMath;

test("the results file is about the pinned Node and the pinned browsers", () => {
  // If this fails after an update of Node or Playwright, run "pnpm math:compare".
  const playwright = createRequire(createRequire(import.meta.url).resolve("playwright"));
  const file = join(dirname(playwright.resolve("playwright-core")), "browsers.json");
  const { browsers } = JSON.parse(readFileSync(file, "utf8")) as {
    browsers: { name: string; browserVersion?: string }[];
  };
  const pinned = (name: string) =>
    browsers.find((browser) => browser.name === name)?.browserVersion;
  const node = readFileSync(new URL("../../.github/node-version", import.meta.url), "utf8").trim();
  expect(versions).toEqual({
    node,
    chromium: pinned("chromium"),
    firefox: pinned("firefox"),
    webkit: pinned("webkit"),
  });
});

test("the results file counts the same inputs as the saved math results", () => {
  const sum = { inputs: 0, different: 0 };
  for (const name of ["exp", "log", "sin", "cos"] as const) {
    expect(functions[name].inputs).toBe(inputs(name).length);
    sum.inputs += functions[name].inputs;
    sum.different += functions[name].different;
  }
  expect(totals).toMatchObject(sum);
});
