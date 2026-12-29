/**
 * Does the placer keep bad moves as often as simulated annealing demands? For one gate on a tiny chip, the
 * expected number of kept moves can be worked out exactly at every temperature, without the placer. Then many
 * real runs have to agree with it.
 */
import { expect, test } from "vitest";
import type { Floorplan, GateId } from "../../src/core/types.ts";
import { placeGates } from "../../src/place/place.ts";
import { chain, factory } from "../samples.ts";
import { recount } from "./recount.ts";

/** The rule as the documents state it. Lengths are in nanometers. */
const STEPS = 200;
const TRIES = 20; // for one gate at each temperature
const temperatureAt = (k: number) => 20_000 * 0.002 ** (k / (STEPS - 1));
const chance = (longer: number, temperature: number) =>
  longer <= 0 ? 1 : Math.exp(-longer / temperature);

const design = chain(2); // a single OR gate with two inputs and one output
const [WIDTH, ROWS, SITES] = [5, 2, 11];
/** So small that every move can reach every place. The ports lie on one side, so places differ a lot. */
const floorplan: Floorplan = {
  core: { x1: 0, y1: 0, x2: SITES * 460, y2: ROWS * 2720 },
  sitesPerRow: SITES,
  rows: [0, 1].map((r) => ({ y: r * 2720, flipped: r === 1 })),
  ports: design.ports.map(({ name }, i) => ({
    port: name,
    layer: "met2",
    at: { x: 230 + 460 * i, y: 170 },
  })),
};

test("bad moves are kept with probability exp(-d / T), at every temperature", () => {
  // All places of the gate, with the wire estimate of each.
  const places = [0, 1].flatMap((row) =>
    Array.from({ length: SITES - WIDTH + 1 }, (_, site) => ({ site, row })),
  );
  const cost = places.map(({ site, row }) =>
    recount(design, factory, floorplan, { site: Int32Array.of(site), row: Int32Array.of(row) }),
  );
  expect(Math.max(...cost) - Math.min(...cost)).toBeGreaterThan(5000);

  // Every place is equally likely at first. Then each try goes to any place, with the same chance for all.
  let share = places.map(() => 1 / places.length);
  const expected = Array.from({ length: STEPS }, (_, k) => {
    const temperature = temperatureAt(k);
    let kept = 0;
    for (let i = 0; i < TRIES; i++) {
      const next = [...share];
      share.forEach((here, from) => {
        cost.forEach((value, to) => {
          if (to === from) return;
          const moves = (here / places.length) * chance(value - cost[from], temperature);
          next[from] -= moves;
          next[to] += moves;
          kept += moves;
        });
      });
      share = next;
    }
    return kept;
  });

  const RUNS = 400;
  const counted = new Array<number>(STEPS).fill(0);
  for (let seed = 1; seed <= RUNS; seed++) {
    let step = -1;
    placeGates(
      { design, factory, floorplan, seed },
      {
        put: () => undefined,
        cooled: () => step++,
        shifted: (gate: GateId) => {
          expect(gate).toBe(0);
          counted[step]++;
        },
        swapped: () => expect.unreachable(),
      },
    );
    expect(step).toBe(STEPS - 1);
  }
  // In groups of 20 temperatures. Luck makes a count differ by about its square root.
  for (let from = 0; from < STEPS; from += 20) {
    const sum = (list: readonly number[]) => list.slice(from, from + 20).reduce((a, b) => a + b, 0);
    const [real, right] = [sum(counted), RUNS * sum(expected)];
    const about = `temperatures ${from} to ${from + 19}: ${real} moves kept, ${right.toFixed(0)} expected`;
    expect(Math.abs(real - right), about).toBeLessThan(5 * Math.sqrt(right) + 5);
  }
}, 30_000); // enough for a slow computer that runs three browsers
