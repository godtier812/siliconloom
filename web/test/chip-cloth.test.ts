import { buildChip, inputBits, readDesign } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import shown from "../../designs/shown.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { STITCHES, weave } from "../src/chip/cloth.ts";
import { factory } from "../src/chip/factory.ts";
import { ChipRun } from "../src/chip/run.ts";

const design = readDesign(adder4, factory);
const signals = shown.studio.inputs.map((numbers) => inputBits(design, numbers));
const run = new ChipRun(
  buildChip({ design: adder4, factory: sky130, seed: 1, record: true, signals }),
);
const [ROWS, COLUMNS] = [16, 120];
const woven = weave(run, ROWS, COLUMNS);

/** How many stitches of each kind a column has, and the kinds from the bottom up. */
function column(k: number) {
  const kinds = [...woven.stitches.slice(k * ROWS, (k + 1) * ROWS)].map((kind) => STITCHES[kind]);
  const count = (kind: string) => kinds.filter((other) => other === kind).length;
  return { kinds, count };
}
/** The step that a column shows: the last one before its right end. */
const stepOf = (k: number) => run.track.stepAt((k + 1) / COLUMNS - 1e-9);
const columnsOf = (stage: string) =>
  Array.from({ length: COLUMNS }, (_, k) => k).filter(
    (k) => run.replay.momentAt(stepOf(k)).stage === stage,
  );

test("the empty chip has an empty cloth", () => {
  for (const k of columnsOf("floorplan")) expect(column(k).count("none")).toBe(ROWS);
});

test("while gates are placed, the height is the wire estimate", () => {
  const columns = columnsOf("place");
  expect(columns.length).toBeGreaterThan(20);
  for (const k of columns) {
    const { estimate } = run.replay.momentAt(stepOf(k));
    const { kinds, count } = column(k);
    expect(Math.abs(count("plain") - estimate / woven.estimatePerStitch)).toBeLessThanOrEqual(0.5);
    expect(count("plain") + count("none")).toBe(ROWS);
    expect(kinds.lastIndexOf("plain")).toBe(count("plain") - 1); // no holes
  }
  expect(column(columns[0]).count("plain")).toBeGreaterThan(column(columns.at(-1)!).count("plain"));
});

test("while wires are drawn, it shows the length on each layer, and conflicts from the top", () => {
  const columns = columnsOf("route");
  let mostConflicts = 0;
  for (const k of columns) {
    const { lengths, conflicts } = run.metalAt(stepOf(k));
    const { kinds, count } = column(k);
    const total = lengths.met1 + lengths.met2 + lengths.met3 + lengths.met4;
    const colored = ["met1", "met2", "met3", "met4"].map(count).reduce((a, b) => a + b);
    expect(Math.abs(colored - total / woven.wirePerStitch)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(count("met1") - lengths.met1 / woven.wirePerStitch)).toBeLessThanOrEqual(0.5);
    // Any conflict shows, and one stitch stands for at most so many.
    expect(count("conflict")).toBe(Math.ceil(conflicts.length / woven.conflictsPerStitch));
    if (conflicts.length > 0) expect(kinds.at(-1)).toBe("conflict");
    mostConflicts = Math.max(mostConflicts, conflicts.length);
  }
  expect(mostConflicts).toBeGreaterThan(0);
  expect(column(columns.at(-1)!).count("conflict")).toBe(0);
});

test("the checks and the signals", () => {
  for (const k of columnsOf("check")) {
    // Six of nine checks passed.
    expect(column(k).count("plain")).toBe(Math.round((ROWS * 6) / 9));
  }
  for (const k of columnsOf("signals")) {
    const { value } = run.replay.momentAt(stepOf(k));
    const ones = value.filter((one) => one === 1).length;
    const zeros = value.filter((one) => one === 0).length;
    const { count } = column(k);
    expect(Math.abs(count("one") - (ROWS * ones) / 29)).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(count("one") + count("zero") - (ROWS * (ones + zeros)) / 29),
    ).toBeLessThanOrEqual(0.5);
  }
});

describe("a cloth of any size", () => {
  test.each([
    [8, 40],
    [11, 57],
    [16, 200],
  ])("%d by %d stitches never overlap", (rows, columns) => {
    const { stitches } = weave(run, rows, columns);
    expect(stitches).toHaveLength(rows * columns);
    for (const kind of stitches) expect(STITCHES[kind]).toBeDefined();
  });
});
