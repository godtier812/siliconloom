import { buildChip } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import results from "../../bench/results.json" with { type: "json" };
import adder4 from "../../designs/adder4.json" with { type: "json" };
import mult8 from "../../designs/mult8.json" with { type: "json" };
import saved from "../../engine/test/expected/chip-results.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { Crew } from "../src/results/crew.ts";
import { grid, histogram, lines } from "../src/results/places.ts";
import { buildSmall, type SmallChip, type WallNews, type WallOrder } from "../src/results/small.ts";

describe("a small chip", () => {
  let time = 100;
  const make = (order: WallOrder): SmallChip => {
    const news: WallNews[] = [];
    buildSmall(order, { clock: () => (time += 5), tell: (one) => news.push(one) });
    expect(news).toHaveLength(1);
    const [first] = news;
    if (first.kind !== "chip") throw new Error(first.report.message);
    return first.chip;
  };

  test("it has the numbers and the metal of the real chip", () => {
    for (const { design, data, seed } of [
      { design: "adder4", data: adder4, seed: 1 },
      { design: "adder4", data: adder4, seed: 17 },
      { design: "mult8", data: mult8, seed: 3 },
    ] as const) {
      const real = buildChip({ design: data, factory: sky130, seed });
      const small = make({ design, seed });
      expect(small).toMatchObject({
        ...{ design, seed, hash: real.hash, milliseconds: 5 },
        ...{ placed: real.stats.estimate, wire: real.stats.wireLength, vias: real.stats.vias },
        checks: { passed: 6, failed: 0, "not run": 3 },
        ...{ width: real.layout.floorplan.core.x2, height: real.layout.floorplan.core.y2 },
      });
      expect(small.hash).toBe((saved[design] as Record<string, string>)[`seed ${seed}`]);
      const wide = { and2_1: 2300, or2_1: 2300, xor2_1: 3220 } as Record<string, number>;
      expect([...small.gates]).toEqual(
        real.layout.gates.flatMap(({ x, y, cell }) => [x, y, wide[cell]]),
      );
      const layers = ["met1", "met2", "met3", "met4"];
      const wires = real.layout.routes.flatMap((route) => route.wires);
      expect([...small.wires]).toEqual(
        wires.flatMap(({ layer, from, to }) => [
          layers.indexOf(layer),
          ...[from.x, from.y, to.x, to.y],
        ]),
      );
    }
  }, 30_000); // enough for a slow computer that runs three browsers

  test("it knows the wire estimate of its random start", () => {
    const [adder, multiplier] = results.designs;
    const small = make({ design: "adder4", seed: adder.seed });
    expect(small.atRandom / 1000).toBe(adder.wire_estimate_at_start_um);
    const large = make({ design: "mult8", seed: multiplier.seed });
    expect(large.atRandom / 1000).toBe(multiplier.wire_estimate_at_start_um);
  }, 30_000);

  test("if the engine stops, it reports the reason and the order", () => {
    const news: WallNews[] = [];
    const build = () => {
      throw new Error("broken on purpose");
    };
    const tell = (one: WallNews) => news.push(one);
    buildSmall({ design: "adder4", seed: 5 }, { clock: () => 0, tell, build });
    expect(news).toMatchObject([
      { kind: "failed", order: { design: "adder4", seed: 5 }, report: { code: "engine-mistake" } },
    ]);
  });
});

/** A worker that answers when the test says so. */
class FakeWorker {
  onmessage: ((event: { data: WallNews }) => void) | null = null;
  onerror: ((event: { message: string; preventDefault: () => void }) => void) | null = null;
  order: WallOrder | undefined;
  isEnded = false;
  postMessage(order: WallOrder): void {
    expect(this.order).toBeUndefined(); // never two orders at the same time
    this.order = order;
  }
  terminate(): void {
    this.isEnded = true;
  }
  finish(): void {
    const chip = { ...this.order! } as SmallChip;
    this.order = undefined;
    this.onmessage?.({ data: { kind: "chip", chip } });
  }
}
function crewOf(size: number) {
  const workers: FakeWorker[] = [];
  const crew = new Crew(size, () => {
    workers.push(new FakeWorker());
    return workers.at(-1) as unknown as Worker;
  });
  const heard: string[] = [];
  const listener = {
    onChip: ({ seed }: SmallChip) => heard.push(`chip ${seed}`),
    onDone: () => heard.push("done"),
    onFailed: ({ message }: { message: string }) => heard.push(message),
  };
  const orders = [1, 2, 3, 4, 5].map((seed) => ({ design: "adder4" as const, seed }));
  return { crew, workers, heard, listener, orders };
}

describe("a crew of workers", () => {
  test("whoever is done gets the next order, until none is left", () => {
    const { crew, workers, heard, listener, orders } = crewOf(3);
    crew.build(orders, listener);
    expect(workers.map(({ order }) => order?.seed)).toEqual([1, 2, 3]);
    workers[1].finish();
    workers[1].finish();
    expect(workers.map(({ order }) => order?.seed)).toEqual([1, 5, 3]);
    for (const i of [0, 1, 2]) workers[i].finish();
    expect(heard).toEqual(["chip 2", "chip 4", "chip 1", "chip 5", "chip 3", "done"]);
    expect(workers.every(({ isEnded }) => isEnded)).toBe(true); // they hold memory
  });

  test("it does not hire more workers than there are orders", () => {
    const { crew, workers, listener, orders } = crewOf(8);
    crew.build(orders, listener);
    expect(workers).toHaveLength(5);
  });

  test("if one of them fails, all stop, and nobody hears more than the reason", () => {
    for (const fail of [
      (worker: FakeWorker) =>
        worker.onmessage!({
          data: {
            kind: "failed",
            order: worker.order!,
            report: { code: "engine-mistake", message: "out of luck" },
          },
        }),
      (worker: FakeWorker) =>
        worker.onerror!({ message: "out of luck", preventDefault: () => undefined }),
    ]) {
      const { crew, workers, heard, listener, orders } = crewOf(2);
      crew.build(orders, listener);
      workers[0].finish();
      fail(workers[1]);
      expect(heard).toEqual(["chip 1", expect.stringContaining("out of luck")]);
      expect(workers.every(({ isEnded }) => isEnded)).toBe(true);
      workers[0].finish(); // was already on its way
      expect(heard).toHaveLength(2);
    }
  });
});

describe("the places of the chips", () => {
  const area = { width: 700, height: 600 };
  const isInside = ({ x, y, size }: { x: number; y: number; size: number }) =>
    x >= 0 && y >= 0 && x + size <= area.width + 1e-9 && y + size <= area.height + 1e-9;
  const overlap = (a: { x: number; y: number; size: number }, b: typeof a) =>
    a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size;

  test("on the wall, they stand in rows of ten, in their order", () => {
    const tiles = grid(100, 10, area);
    expect(tiles).toHaveLength(100);
    expect(tiles.every(isInside)).toBe(true);
    tiles.forEach((tile, i) => {
      for (const other of tiles.slice(i + 1)) expect(overlap(tile, other)).toBe(false);
      if (i % 10 > 0) expect(tile.x).toBeGreaterThan(tiles[i - 1].x);
      if (i >= 10) expect(tile.y).toBeGreaterThan(tiles[i - 10].y);
    });
  });

  test("in a histogram, each chip stands in the column of its value", () => {
    const values = [181_600, 189_000, 189_999, 190_000, 192_100, 193_000, 193_500, 210_100];
    const { tiles, columns, first, step, left, cell } = histogram(values, 2000, area);
    expect([first, step, columns]).toEqual([180_000, 2000, 16]);
    expect(tiles.every(isInside)).toBe(true);
    values.forEach((value, i) => {
      const { x, size } = tiles[i];
      const column = Math.floor((x - left) / cell);
      expect(x + size).toBeLessThan(left + (column + 1) * cell);
      const from = first + column * step;
      expect(value).toBeGreaterThanOrEqual(from);
      expect(value).toBeLessThan(from + step);
      for (const other of tiles.slice(i + 1)) expect(overlap(tiles[i], other)).toBe(false);
    });
    // Every column is filled from below, without a gap.
    const byColumn = Map.groupBy(tiles, ({ x }) => Math.round((x - left) / cell));
    for (const column of byColumn.values()) {
      const heights = column.map(({ y }) => y).sort((a, b) => b - a);
      heights.forEach((y, k) => expect(y).toBeCloseTo(heights[0] - k * cell, 6));
    }
  });

  test("a column holds its left edge, but not its right one", () => {
    const { first, columns } = histogram([2000, 4000], 2000, area);
    expect([first, columns]).toEqual([2000, 2]);
  });

  test("as heads of threads, they stand one below the other", () => {
    const tiles = lines(100, area);
    expect(tiles).toHaveLength(100);
    expect(tiles.every(isInside)).toBe(true);
    tiles.forEach((tile, i) => {
      expect(tile.x).toBe(tiles[0].x);
      if (i > 0) expect(tile.y - tiles[i - 1].y).toBeCloseTo(area.height / 100, 6);
    });
  });
});
