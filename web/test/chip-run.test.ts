import { buildChip, inputBits, readDesign, readFactory, STAGES } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import shown from "../../designs/shown.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { ChipRun } from "../src/chip/run.ts";

const design = readDesign(adder4, readFactory(sky130));
const signals = shown.studio.inputs.map((numbers) => inputBits(design, numbers));
const chip = buildChip({ design: adder4, factory: sky130, seed: 1, record: true, signals });
const run = new ChipRun(chip);
const { replay } = run;
const part = (stage: string) => replay.stages.find((one) => one.stage === stage)!;

/** The first step at or after `from` whose event has this name. */
function find(name: string, from = 1): number {
  for (let step = from; step <= replay.length; step++) {
    if (replay.eventAt(step).name === name) return step;
  }
  throw new Error(`There is no ${name} after step ${from}.`);
}

test("the timeline shows every recorded stage in its own section, in the right order", () => {
  expect(run.track.length).toBe(replay.length);
  expect(run.track.sections).toHaveLength(STAGES.length - 1);
  replay.stages.forEach(({ stage }, i) => {
    const { from, to } = run.track.sections[i];
    expect(to - from).toBeGreaterThan(0.02);
    const middle = run.track.stepAt((from + to) / 2);
    expect(replay.momentAt(middle).stage).toBe(stage);
  });
});

describe("the metal at a moment", () => {
  test("at the end it is the metal of the result, layer by layer", () => {
    const { lengths, conflicts, pieces } = run.metalAt(replay.length);
    const expected = { met1: 0, met2: 0, met3: 0, met4: 0 };
    for (const { layer, from, to } of chip.layout.routes.flatMap(({ wires }) => wires)) {
      expected[layer] += to.x - from.x + (to.y - from.y);
    }
    expect(lengths).toEqual(expected);
    expect(lengths.met1 + lengths.met2).toBeGreaterThan(100_000);
    expect(conflicts).toEqual([]);
    const contacts = pieces.filter((piece) => "via" in piece && piece.via.lower === "li1");
    expect(contacts).toHaveLength(60);
  });

  test("before routing there is none", () => {
    const { lengths, conflicts, pieces } = run.metalAt(part("place").end);
    expect([lengths, conflicts, pieces]).toEqual([{ met1: 0, met2: 0, met3: 0, met4: 0 }, [], []]);
  });

  test("the places in conflict are as many as the router counted, and each has several nets", () => {
    let rounds = 0;
    for (let step = part("route").start; ; rounds++) {
      step = find("conflicts", step + 1);
      const { conflicts, pieces } = run.metalAt(step);
      expect(conflicts).toHaveLength(replay.momentAt(step).conflicts);
      for (const { layer, at } of conflicts) {
        const nets = new Set(
          pieces
            .filter((piece) => {
              if ("via" in piece) return piece.via.at.x === at.x && piece.via.at.y === at.y;
              const { from, to } = piece.wire;
              const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
              const [low, high] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
              const isThere = left <= at.x && at.x <= right && low <= at.y && at.y <= high;
              return isThere && piece.wire.layer === layer;
            })
            .map(({ net }) => net),
        );
        expect(nets.size).toBeGreaterThan(1);
      }
      if (conflicts.length === 0) break;
    }
    expect(rounds).toBeGreaterThan(0);
  });
});

describe("every moment in words", () => {
  const say = (step: number) => run.describe(step);

  test("the start, the empty chip and the first gates", () => {
    expect(say(0)).toBe("Nothing has happened yet.");
    expect(say(1)).toBe("The empty chip: 6 rows, 16.56 by 16.32 µm.");
    expect(say(part("place").start + 1)).toBe("Placing starts.");
    expect(say(part("place").start + 2)).toBe("1 of 20 gates is down, at a random place.");
    expect(say(part("place").start + 21)).toBe("20 of 20 gates are down, at random places.");
  });

  test("a move, with the wire estimate at that moment", () => {
    const step = find("swap", part("place").start + 500);
    const { moves, estimate } = replay.momentAt(step);
    expect(moves).toBeGreaterThan(100);
    expect(say(step)).toBe(
      `${moves} moves kept. Wire estimate ${(estimate / 1000).toFixed(1)} µm.`,
    );
  });

  test("routing, in the middle of a round and at its end", () => {
    const end = find("conflicts", part("route").start);
    expect(say(end)).toBe("Routing round 1 is over, with 5 conflicts left.");
    expect(say(end - 1)).toBe("Routing round 1. 29 of 29 nets have metal.");
    const early = find("via", part("route").start);
    expect(say(early)).toBe("Routing round 1. 1 of 29 nets has metal.");
    expect(say(part("route").end)).toBe("Routing round 4 is over, without a conflict.");
  });

  test("the checks and the signals", () => {
    expect(say(part("check").end)).toBe("6 checks passed and 3 did not run.");
    expect(say(part("signals").start + 1)).toBe(
      "A simulation gives the chip its first input values.",
    );
    const change = find("signal", part("signals").start + 40);
    const [net, value] = replay.eventAt(change).values;
    expect(say(change)).toBe(
      `Input values 2 of 2. Net ${design.nets[net].name} turns to ${value}.`,
    );
  });

  test("a failed check is said first", () => {
    const [first, ...others] = chip.checks;
    const broken = new ChipRun({ ...chip, checks: [{ ...first, status: "failed" }, ...others] });
    expect(broken.describe(part("check").end)).toBe("1 check failed, 5 passed and 3 did not run.");
  });

  test("there is a sentence for every step", () => {
    for (let step = 0; step <= replay.length; step++) {
      const text = say(step);
      if (!/^[A-Z0-9].*\.$/.test(text) || /undefined|NaN/.test(text)) {
        throw new Error(`Step ${step}: "${text}"`);
      }
    }
  }, 30_000); // enough for a slow computer that runs three browsers
});

test("a chip without a recording cannot be shown", () => {
  expect(() => new ChipRun({ ...chip, log: undefined })).toThrow("no recording");
});
