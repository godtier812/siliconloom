import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { refusal, saveResults as saveAll } from "../../scripts/update-expected.ts";
import type { ChipHashes } from "./chip/chip-results.ts";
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
  const chips = "engine/test/expected/chip-results.json";
  const decisions = "docs/DECISIONS.md";
  // Building the real chips takes seconds, and these tests are only about the files.
  const someChips: ChipHashes = {
    adder4: { "seed 1": "a".repeat(64), "seed 2": "b".repeat(64) },
    mult8: { "seed 3": "c".repeat(64) },
  };
  const saveResults = (root: string, reason: string) => saveAll(root, reason, () => someChips);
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

  test("the first results are saved with their reason, and the math file is left alone", () => {
    const before = { math: read(math), decisions: read(decisions) };
    const changes = ["toy: 6 of 6 seeds", "adder4: 2 of 2 seeds", "mult8: 1 of 1 seeds"];
    expect(saveResults(copy, "first |\n version")).toEqual(changes);
    expect(read(math)).toBe(before.math);
    expect(JSON.parse(read(toy))).toMatchObject(toyResults());
    expect(JSON.parse(read(chips))).toMatchObject(someChips);
    const added = read(decisions).slice(before.decisions.length);
    expect(read(decisions).startsWith(before.decisions)).toBe(true);
    expect(added).toMatch(/^\| \d{4}-\d\d-\d\d \| [^|]+ \| first \\\| version \|\n$/);
    expect(added).toContain(`| ${changes.join(", ")} |`);
  });

  test("a second run changes nothing", () => {
    saveResults(copy, "first version");
    const before = [math, toy, chips, decisions].map(read);
    expect(saveResults(copy, "again")).toEqual([]);
    expect([math, toy, chips, decisions].map(read)).toEqual(before);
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
    const goodChips = read(chips);
    writeFileSync(join(copy, chips), goodChips.replace('"seed 2"', '"seed 98": "x", "seed 2"'));
    expect(saveResults(copy, "seeds 98 and 99 are gone")).toEqual([
      "toy: removed seed 99",
      "adder4: removed seed 98",
    ]);
    expect(read(toy)).toBe(good);
    expect(read(chips)).toBe(goodChips);
  });

  test("it names exactly what changed", () => {
    saveResults(copy, "first version");
    const goodMath = read(math);
    const goodToy = read(toy);
    const goodChips = read(chips);
    const firstExp = (JSON.parse(goodMath) as { exp: string[] }).exp[0].slice(0, 16);
    const { exact } = toyResults()["seed 3"];
    writeFileSync(join(copy, math), goodMath.replace(firstExp, "0".repeat(16)));
    writeFileSync(join(copy, toy), goodToy.replace(exact, "0".repeat(64)));
    writeFileSync(join(copy, chips), goodChips.replace("bbbb", "0000"));
    const changes = saveResults(copy, "repair").join(", ");
    expect(changes).toMatch(/^exp: 1 of \d+, toy: 1 of 6 seeds, adder4: 1 of 2 seeds$/);
    expect(read(math)).toBe(goodMath);
    expect(read(toy)).toBe(goodToy);
    expect(read(chips)).toBe(goodChips);
  });
});
