import { beforeAll, describe, expect, test } from "vitest";
import { endPlace } from "../src/chip/places.ts";
import { ChipRun } from "../src/chip/run.ts";
import { shownChip } from "../src/chip/shown.ts";
import shownSettings from "../../designs/shown.json" with { type: "json" };
import { type OpeningData, openingData } from "../src/opening/data.ts";
import { OpeningModel } from "../src/opening/model.ts";

let run: ChipRun;
let data: OpeningData;
let model: OpeningModel;
beforeAll(() => {
  run = new ChipRun(shownChip("opening"));
  // Through JSON, as on its way to a browser.
  const { seed, inputs } = shownSettings.opening;
  data = JSON.parse(JSON.stringify(openingData(run, seed, inputs))) as OpeningData;
  model = new OpeningModel(data);
});

/** Every piece of metal as a text, so that two lists can be compared in any order. */
const recorded = (step: number) => {
  const { replay, chip } = run;
  const moment = replay.momentAt(step);
  return chip.layout.design.nets
    .flatMap(({ id }) => replay.piecesOf(moment, id))
    .map((piece) =>
      "wire" in piece
        ? `${piece.net} ${piece.wire.layer} ${piece.wire.from.x} ${piece.wire.from.y} ${piece.wire.to.x} ${piece.wire.to.y}`
        : `${piece.net} via ${piece.via.lower} ${piece.via.at.x} ${piece.via.at.y}`,
    )
    .sort();
};
const shown = (time: number) =>
  model.pieces
    .filter(({ born, died }) => born <= time && time < died)
    .map(({ net, layer, isVia, x1, y1, x2, y2 }) =>
      isVia
        ? `${net} via ${["li1", "met1", "met2", "met3"][layer - 1]} ${x1} ${y1}`
        : `${net} met${layer} ${x1} ${y1} ${x2} ${y2}`,
    )
    .sort();

describe("the data for the opening shot, compared with the recording", () => {
  test("time and steps belong together, from the first step to the last", () => {
    let before = -1;
    for (let time = 0; time <= model.duration; time += 0.01) {
      const step = model.stepAt(time);
      expect(step).toBeGreaterThanOrEqual(before);
      before = step;
    }
    expect(model.stepAt(0)).toBe(0);
    expect(model.stepAt(model.duration)).toBe(run.replay.length);
    // Every stage gets its own part of the time.
    for (const { stage, start, end } of run.replay.stages) {
      expect(model.stepAt(model.timeOf(start))).toBe(start);
      if (stage !== "check") expect(model.timeOf(end) - model.timeOf(start)).toBeGreaterThan(0.5);
    }
  });

  test("the same metal exists at any moment", () => {
    const { start, end } = run.replay.stages.find(({ stage }) => stage === "route")!;
    const steps = [start, start + 1, start + 2, start + 3, end - 1, end, run.replay.length];
    for (let i = 1; i < 25; i++) steps.push(start + Math.floor(((end - start) * i) / 25));
    for (const step of steps) {
      expect(shown(model.timeOf(step)), `step ${step}`).toEqual(recorded(step));
    }
  });

  test("the gates stand where the recording says, at every sample", () => {
    const { rows } = run.chip.layout.floorplan;
    expect(data.samples.length).toBeGreaterThan(20);
    for (const { step } of data.samples) {
      const { site, row } = run.replay.momentAt(step);
      const now = model.gatesAt(model.timeOf(step));
      now.forEach(({ x, y, motion }, gate) => {
        expect([x, y], `gate ${gate}, step ${step}`).toEqual([site[gate] * 460, rows[row[gate]].y]);
        expect(motion).toBe(0);
      });
    }
    // The first sample is the random start, and the last one the finished placement.
    const place = run.replay.stages.find(({ stage }) => stage === "place")!;
    expect(data.samples[0].step).toBe(place.start + 1 + run.chip.layout.gates.length);
    expect(data.samples.at(-1)!.step).toBe(place.end);
  });

  test("a gate shows up when the recording puts it down", () => {
    const place = run.replay.stages.find(({ stage }) => stage === "place")!;
    for (const step of [place.start + 1, place.start + 2, place.start + 100, place.start + 321]) {
      const { site } = run.replay.momentAt(step);
      const now = model.gatesAt(model.timeOf(step));
      expect(now.map(({ isDown }) => isDown)).toEqual([...site].map((one) => one !== -1));
    }
  });

  test("a loose thread joins the same ends as in the studio, until its net gets metal", () => {
    const { design } = run.chip.layout;
    const pairs = design.nets.flatMap(({ id, driver, sinks }) =>
      sinks.map((sink) => ({ net: id, driver, sink })),
    );
    expect(model.threads).toHaveLength(pairs.length);
    const steps = [data.samples[0].step, data.samples[9].step, data.samples.at(-1)!.step];
    for (const step of steps) {
      const moment = run.replay.momentAt(step);
      const now = model.threadsAt(model.timeOf(step));
      pairs.forEach(({ driver, sink }, i) => {
        const [from, to] = [driver, sink].map((end) => endPlace(run.chip.layout, moment, end)!);
        const { x1, y1, x2, y2 } = now[i];
        expect([x1, y1, x2, y2], `thread ${i}`).toEqual([from.x, from.y, to.x, to.y]);
      });
    }
    // It appears once both of its gates are down, and goes when the router draws its net.
    const { start, end } = run.replay.stages.find(({ stage }) => stage === "place")!;
    const route = run.replay.stages.find(({ stage }) => stage === "route")!;
    for (const step of [start + 50, start + 200, end, route.start + 900, route.start + 2500]) {
      const { site, path } = run.replay.momentAt(step);
      const isDown = (one: (typeof pairs)[number]["sink"]) =>
        "port" in one || site[one.gate] !== -1;
      const time = model.timeOf(step);
      expect(
        model.threads.map(({ born, died }) => born <= time && time < died),
        `step ${step}`,
      ).toEqual(
        pairs.map(({ net, driver, sink }) => path[net] === -1 && isDown(driver) && isDown(sink)),
      );
    }
  });

  test("the same places are in conflict", () => {
    const { start, end } = run.replay.stages.find(({ stage }) => stage === "route")!;
    let most = 0;
    for (let i = 0; i <= 12; i++) {
      const step = start + Math.floor(((end - start) * i) / 12);
      const expected = run
        .metalAt(step)
        .conflicts.map(({ layer, at }) => `${layer} ${at.x} ${at.y}`)
        .sort();
      const time = model.timeOf(step);
      const now = model.conflicts
        .filter(({ born, died }) => born <= time && time < died)
        .map(({ layer, x, y }) => `met${layer} ${x} ${y}`)
        .sort();
      expect(now, `step ${step}`).toEqual(expected);
      most = Math.max(most, now.length);
    }
    expect(most).toBeGreaterThan(100);
  });

  test("every net has the same value", () => {
    const { start, end } = run.replay.stages.find(({ stage }) => stage === "signals")!;
    for (let i = 0; i <= 30; i++) {
      const step = start + Math.floor(((end - start) * i) / 30);
      const { value } = run.replay.momentAt(step);
      const time = model.timeOf(step);
      expect(
        run.chip.layout.design.nets.map(({ id }) => model.valueAt(id, time)),
        `step ${step}`,
      ).toEqual([...value]);
    }
  });

  test("the words name the stage, the round and the conflicts of the recording", () => {
    const say = (step: number) => model.describe(model.timeOf(step));
    expect(model.describe(0)).toBe("An empty chip with 24 rows.");
    expect(model.describe(-0.01)).toBe("An empty chip with 24 rows.");
    const stage = (name: string) => run.replay.stages.find((one) => one.stage === name)!;
    expect(say(stage("place").start + 200)).toBe("Every gate starts at a random place.");
    expect(say(stage("place").end - 1000)).toBe("Gates find their places.");
    expect(say(stage("route").start + 500)).toBe("Wires grow, net by net. Round 1.");
    const { start, end } = stage("route");
    for (let step = start; step < end; step++) {
      const { name, values } = run.replay.eventAt(step + 1);
      if (name !== "round" || values[0] === 1) continue;
      const { conflicts } = run.replay.momentAt(step);
      const left = conflicts === 1 ? "1 conflict" : `${conflicts} conflicts`;
      expect(say(step + 40)).toBe(`Round ${values[0]} starts with ${left}.`);
    }
    expect(say(run.replay.length)).toBe("Finished. A simulation gives 255 × 255 = 65,025.");
    // Every sentence stays long enough to be read, except for the short last rounds.
    const shown = new Map<string, number>();
    for (let time = 0; time < model.duration; time += 0.01) {
      const words = model.describe(time);
      shown.set(words, (shown.get(words) ?? 0) + 0.01);
    }
    expect([...shown.keys()]).toContain("Separate code checks the metal and finds no fault.");
    for (const [words, seconds] of shown) {
      if (!/^Round [345]/.test(words)) expect(seconds, words).toBeGreaterThan(0.75);
    }
  });
});

test("the data fits its size budget", async () => {
  const text = JSON.stringify(data);
  const zipped = new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")));
  const { byteLength } = await zipped.arrayBuffer();
  expect(byteLength).toBeLessThan(300_000);
  expect(byteLength).toBeGreaterThan(5000); // it is really there
});
