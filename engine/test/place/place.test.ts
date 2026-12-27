import { describe, expect, test } from "vitest";
import { EngineError } from "../../src/core/errors.ts";
import type { Design, Placement } from "../../src/core/types.ts";
import { makeFloorplan } from "../../src/floorplan/floorplan.ts";
import { placedGates, placeGates, type PlaceWatcher } from "../../src/place/place.ts";
import { checkLayout } from "../../src/verify/check.ts";
import { adder, chain, factory, multiplier } from "../samples.ts";
import { recount } from "./recount.ts";

const floorplan = makeFloorplan(adder, factory);

/** The checks that a placement can pass before anything is wired. */
function placementFaults(design: Design, placement: Placement) {
  const plan = design === adder ? floorplan : makeFloorplan(design, factory);
  const gates = placedGates(design, factory, plan, placement);
  return checkLayout({ design, floorplan: plan, gates, routes: [] }, factory)
    .filter(({ id }) => ["same-gates", "gate-position", "gate-overlap"].includes(id))
    .flatMap(({ faults }) => faults);
}

const estimates = new Map<number, number>();

describe("the adder, for seeds 1 to 100", () => {
  // In groups, because one test may take 5 seconds at most.
  test.each(Array.from({ length: 10 }, (_, i) => 10 * i + 1))("legal from seed %i on", (first) => {
    for (let seed = first; seed < first + 10; seed++) {
      const placement = placeGates({ design: adder, factory, floorplan, seed });
      expect(placementFaults(adder, placement), `seed ${seed}`).toEqual([]);
      estimates.set(seed, recount(adder, factory, floorplan, placement));
    }
  });

  test("the wire estimate stays within the limits that were set before", () => {
    const all = [...estimates.values()].sort((a, b) => a - b);
    expect(all).toHaveLength(100);
    expect((all[49] + all[50]) / 2, "median").toBeLessThanOrEqual(215_000);
    expect(all[99], "worst").toBeLessThanOrEqual(245_000);
  });
});

test("the multiplier is legal too", () => {
  const placement = placeGates({
    design: multiplier,
    factory,
    floorplan: makeFloorplan(multiplier, factory),
    seed: 1,
  });
  expect(placementFaults(multiplier, placement)).toEqual([]);
}, 30_000); // enough for a slow computer that runs three browsers

/** Repeats what the placer reports, so that a test can look at every moment. */
function follow(
  design: Design,
  after: (what: string, placement: Placement, total: number) => void,
) {
  const site = new Int32Array(design.gates.length).fill(-1);
  const row = new Int32Array(design.gates.length).fill(-1);
  const watcher: PlaceWatcher = {
    put(gate, toSite, toRow) {
      expect(site[gate], `gate ${gate} is put down once`).toBe(-1);
      [site[gate], row[gate]] = [toSite, toRow];
    },
    cooled(_temperature, total) {
      after("cooled", { site, row }, total);
    },
    shifted(gate, toSite, toRow, total) {
      [site[gate], row[gate]] = [toSite, toRow];
      after("shifted", { site, row }, total);
    },
    swapped(one, other, total) {
      [site[one], site[other]] = [site[other], site[one]];
      [row[one], row[other]] = [row[other], row[one]];
      after("swapped", { site, row }, total);
    },
  };
  return { watcher, placement: { site, row } };
}

describe("while the placer works", () => {
  test("its running total equals a full recount after every accepted move", () => {
    const seen = { cooled: 0, shifted: 0, swapped: 0 };
    const { watcher, placement } = follow(adder, (what, now, total) => {
      seen[what as keyof typeof seen]++;
      expect(total).toBe(recount(adder, factory, floorplan, now));
    });
    const result = placeGates({ design: adder, factory, floorplan, seed: 1 }, watcher);
    expect(placement).toEqual(result);
    expect(seen.shifted).toBeGreaterThan(100);
    expect(seen.swapped).toBeGreaterThan(100);
  });

  test("every moment is legal, from the random start to the end", () => {
    let count = 0;
    const { watcher } = follow(adder, (_what, now) => {
      if (count++ % 10 === 0) expect(placementFaults(adder, now)).toEqual([]);
    });
    placeGates({ design: adder, factory, floorplan, seed: 2 }, watcher);
    expect(count).toBeGreaterThan(200);
  });

  test("it cools down step by step, and the wires get much shorter", () => {
    const temperatures: number[] = [];
    const totals: number[] = [];
    const watcher: PlaceWatcher = {
      put: () => undefined,
      shifted: () => undefined,
      swapped: () => undefined,
      cooled(temperature, total) {
        temperatures.push(temperature);
        totals.push(total);
      },
    };
    const result = placeGates({ design: adder, factory, floorplan, seed: 3 }, watcher);
    expect(temperatures[0]).toBe(20_000);
    expect(temperatures.at(-1)).toBeCloseTo(40, 6);
    expect(temperatures).toEqual(temperatures.toSorted((a, b) => b - a));
    expect(recount(adder, factory, floorplan, result)).toBeLessThan(0.7 * totals[0]);
  });
});

test("watching changes nothing, the same seed gives the same places, and another seed others", () => {
  const run = (seed: number, watcher?: PlaceWatcher) =>
    placeGates({ design: adder, factory, floorplan, seed }, watcher);
  const plain = run(1);
  expect(run(1, follow(adder, () => undefined).watcher)).toEqual(plain);
  expect(run(1)).toEqual(plain);
  expect(run(2)).not.toEqual(plain);
});

test("the seed decides both the start and the moves after it", () => {
  // Two gates that fill one row have only two possible starts, so several seeds share each of them.
  const design = chain(3);
  const plan = {
    ...makeFloorplan(design, factory),
    sitesPerRow: 10,
    rows: [{ y: 0, flipped: false }],
  };
  const movesByStart = new Map<number, Set<string>>();
  for (let seed = 1; seed <= 12; seed++) {
    let start = -1;
    const moves: number[] = [];
    const watcher: PlaceWatcher = {
      put: (gate, site) => {
        if (site === 0) start = gate;
      },
      cooled: () => undefined,
      shifted: () => undefined,
      swapped: (_one, _other, total) => moves.push(total),
    };
    placeGates({ design, factory, floorplan: plan, seed }, watcher);
    movesByStart.set(start, (movesByStart.get(start) ?? new Set()).add(moves.join(" ")));
  }
  expect([...movesByStart.keys()].sort()).toEqual([0, 1]);
  for (const different of movesByStart.values()) expect(different.size).toBeGreaterThan(1);
});

test("on a tiny chip it finds the best of all placements", () => {
  const design = chain(4); // three gates
  const plan = makeFloorplan(design, factory);
  const places = plan.rows.flatMap((_, row) =>
    Array.from({ length: plan.sitesPerRow - 4 }, (_, site) => ({ site, row })),
  );
  let best = Infinity;
  for (const a of places) {
    for (const b of places) {
      if (a.row === b.row && Math.abs(a.site - b.site) < 5) continue;
      for (const c of places) {
        const clash = [a, b].some((o) => o.row === c.row && Math.abs(o.site - c.site) < 5);
        if (clash) continue;
        const site = Int32Array.of(a.site, b.site, c.site);
        const row = Int32Array.of(a.row, b.row, c.row);
        best = Math.min(best, recount(design, factory, plan, { site, row }));
      }
    }
  }
  expect(best).toBeLessThan(Infinity);
  for (let seed = 1; seed <= 10; seed++) {
    const placement = placeGates({ design, factory, floorplan: plan, seed });
    expect(recount(design, factory, plan, placement), `seed ${seed}`).toBe(best);
  }
});

test("a chip without enough room is refused", () => {
  const small = { ...floorplan, sitesPerRow: 18 };
  let error: unknown;
  try {
    placeGates({ design: adder, factory, floorplan: small, seed: 1 });
  } catch (thrown) {
    error = thrown;
  }
  expect(error).toBeInstanceOf(EngineError);
  expect((error as EngineError).code).toBe("no-room");
  expect((error as EngineError).message).toMatch(/^Gate \w+ needs \d sites, but no row has/);
});
