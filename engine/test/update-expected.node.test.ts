import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { refusal, saveResults } from "../../scripts/update-expected.ts";
import { toyResults } from "./toy/toy-results.ts";

const withReason = ["--reason", "a better method for exp"];

test("the update command runs only by hand and only with a reason", () => {
  expect(refusal(withReason, {})).toBeUndefined();
});

test.each(["CI", "GITHUB_ACTIONS", "VITEST"])("it refuses when %s is set", (variable) => {
  expect(refusal(withReason, { [variable]: "true" })).toMatch(/by hand/);
});

test.each([[[]], [["--reason"]], [["--reason", "  "]], [["because"]]])(
  "it refuses without a reason: %j",
  (args) => {
    expect(refusal(args, {})).toMatch(/--reason/);
  },
);

describe("saving, in a temporary copy and never in the project itself", () => {
  const project = resolve(import.meta.dirname, "../..");
  const math = "engine/test/expected/math-results.json";
  const toy = "engine/test/expected/toy-results.json";
  const decisions = "docs/DECISIONS.md";
  let copy: string;
  const read = (file: string) => readFileSync(join(copy, file), "utf8");

  beforeEach(() => {
    copy = mkdtempSync(join(tmpdir(), "siliconloom-test-"));
    for (const folder of ["engine/test/expected", "docs"]) {
      mkdirSync(join(copy, folder), { recursive: true });
    }
    for (const file of [math, decisions]) cpSync(join(project, file), join(copy, file));
  });
  afterEach(() => {
    rmSync(copy, { recursive: true });
  });

  test("the first toy results are saved with their reason, and the math file is left alone", () => {
    const before = { math: read(math), decisions: read(decisions) };
    expect(saveResults(copy, "first |\n version")).toEqual(["toy: 6 of 6 seeds"]);
    expect(read(math)).toBe(before.math);
    expect(JSON.parse(read(toy))).toMatchObject(toyResults());
    const added = read(decisions).slice(before.decisions.length);
    expect(read(decisions).startsWith(before.decisions)).toBe(true);
    expect(added).toMatch(/^\| \d{4}-\d\d-\d\d \| toy: 6 of 6 seeds \| first \\\| version \|\n$/);
  });

  test("a second run changes nothing", () => {
    saveResults(copy, "first version");
    const before = [math, toy, decisions].map(read);
    expect(saveResults(copy, "again")).toEqual([]);
    expect([math, toy, decisions].map(read)).toEqual(before);
  });

  test("a damaged or missing file stops it before anything is written", () => {
    const wrongMath = read(math).replace(/[0-9a-f]{16}/, "0".repeat(16));
    writeFileSync(join(copy, math), wrongMath);
    writeFileSync(join(copy, toy), "<<<<<<< not JSON");
    const before = read(decisions);
    expect(() => saveResults(copy, "a reason")).toThrow(/JSON/);
    expect(read(math)).toBe(wrongMath);
    expect(read(decisions)).toBe(before);

    rmSync(join(copy, toy));
    rmSync(join(copy, decisions));
    expect(() => saveResults(copy, "a reason")).toThrow(/DECISIONS/);
    expect(read(math)).toBe(wrongMath);
    expect(() => read(toy)).toThrow(/ENOENT/);
  });

  test("a seed that is no longer checked is removed from the file", () => {
    saveResults(copy, "first version");
    const good = read(toy);
    writeFileSync(join(copy, toy), good.replace('"seed 1"', '"seed 99": {}, "seed 1"'));
    expect(saveResults(copy, "seed 99 is gone")).toEqual(["toy: removed seed 99"]);
    expect(read(toy)).toBe(good);
  });

  test("it names exactly what changed", () => {
    saveResults(copy, "first version");
    const goodMath = read(math);
    const goodToy = read(toy);
    const firstExp = (JSON.parse(goodMath) as { exp: string[] }).exp[0].slice(0, 16);
    const { exact } = toyResults()["seed 3"];
    writeFileSync(join(copy, math), goodMath.replace(firstExp, "0".repeat(16)));
    writeFileSync(join(copy, toy), goodToy.replace(exact, "0".repeat(64)));
    const changes = saveResults(copy, "repair").join(", ");
    expect(changes).toMatch(/^exp: 1 of \d+, toy: 1 of 6 seeds$/);
    expect(read(math)).toBe(goodMath);
    expect(read(toy)).toBe(goodToy);
  });
});
