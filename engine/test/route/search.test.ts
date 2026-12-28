import { describe, expect, test } from "vitest";
import { RandomStream } from "../../src/core/random.ts";
import type { Floorplan } from "../../src/core/types.ts";
import { RoutingGrid } from "../../src/route/grid.ts";
import { PathSearch } from "../../src/route/search.ts";
import { factory } from "../samples.ts";

/** One row of a few sites, which gives a grid of `sites` x 8 points on four layers. */
const small = (sites: number): Floorplan => ({
  core: { x1: 0, y1: 0, x2: sites * 460, y2: 2720 },
  sitesPerRow: sites,
  rows: [{ y: 0, flipped: false }],
  ports: [],
});

/**
 * The cheapest way in the plainest manner: start with the starts at 0, and look at all steps again and
 * again until no point gets cheaper. It uses no estimate, no order and none of the router's code.
 */
function plainSearch(
  sites: number,
  starts: number[],
  goals: number[],
  price: (node: number, step: number) => number,
): number {
  const layer = sites * 8;
  const best = new Map(starts.map((node) => [node, 0]));
  const steps: [number, number, number][] = [];
  const both = (a: number, b: number, step: number) => steps.push([a, b, step], [b, a, step]);
  for (let l = 0; l < 4; l++) {
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < sites; i++) {
        const node = l * layer + j * sites + i;
        const isSideways = l === 0 || l === 2; // met1 and met3
        if (isSideways && i + 1 < sites) both(node, node + 1, 460);
        if (!isSideways && j + 1 < 8) both(node, node + sites, 340);
        if (l < 3) both(node, node + layer, l === 0 ? 800 : 1200);
      }
    }
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const [from, to, step] of steps) {
      const cost = (best.get(from) ?? Infinity) + price(to, step);
      if (cost < (best.get(to) ?? Infinity)) {
        best.set(to, cost);
        changed = true;
      }
    }
  }
  return Math.min(...goals.map((node) => best.get(node) ?? Infinity));
}

describe("the path search", () => {
  // Random walls, random prices, and several starts and goals. Prices are whole numbers, so that both
  // searches add them up without rounding.
  test("it finds the same cost as a plain search on 300 random grids", () => {
    const random = new RandomStream(1, "test.search");
    let found = 0;
    let blocked = 0;
    for (let run = 0; run < 300; run++) {
      const sites = 2 + random.below(7);
      const grid = new RoutingGrid(factory, small(sites));
      grid.usable.fill(1); // here only the random walls count, so every step gets tried
      const walls = random.below(60);
      const extra = Array.from({ length: grid.size }, () =>
        random.below(100) < walls ? Infinity : random.below(3) === 0 ? random.below(5000) : 0,
      );
      const price = (node: number, step: number) => {
        if (!(node in extra)) throw new Error(`Node ${node} is not on the grid.`);
        return step + extra[node];
      };
      const some = (count: number) =>
        Array.from({ length: count }, () => random.below(grid.size)).filter(
          (node) => price(node, 0) < Infinity,
        );
      const starts = some(1 + random.below(3));
      const goals = [some(1 + random.below(2)), some(1 + random.below(3))].filter(
        (nodes) => nodes.length > 0,
      );
      const path = new PathSearch(grid).find(starts, goals, price);
      const cheapest = plainSearch(sites, starts, goals.flat(), price);
      if (path === undefined) {
        expect(cheapest, `run ${run}`).toBe(Infinity);
        blocked++;
        continue;
      }
      expect(path.cost, `run ${run}`).toBe(cheapest);
      found++;

      // The path itself must lead from a start to the goal it names, and cost what it says.
      expect(starts).toContain(path.nodes[0]);
      expect(goals[path.goal]).toContain(path.nodes.at(-1));
      const steps = path.nodes.slice(1).map((node, k) => {
        const jump = Math.abs(node - path.nodes[k]);
        if (jump === grid.layerSize) return Math.min(node, path.nodes[k]) < jump ? 800 : 1200;
        return jump === 1 ? 460 : 340;
      });
      const cost = path.nodes.slice(1).reduce((sum, node, k) => sum + price(node, steps[k]), 0);
      expect(cost).toBe(path.cost);
    }
    expect(found).toBeGreaterThan(100);
    expect(blocked).toBeGreaterThan(20);
  });

  test("a start that is also a goal needs no wire", () => {
    const grid = new RoutingGrid(factory, small(4));
    const node = grid.node(1, 2, 3);
    const path = new PathSearch(grid).find([node], [[node]], (_, step) => step);
    expect(path).toEqual({ goal: 0, nodes: [node], cost: 0 });
  });
});

describe("the routing grid", () => {
  const grid = new RoutingGrid(factory, {
    ...small(6),
    rows: [
      { y: 0, flipped: false },
      { y: 2720, flipped: true },
    ],
    core: { x1: 0, y1: 0, x2: 6 * 460, y2: 2 * 2720 },
  });
  const usableLines = (layer: number, direction: "i" | "j") => {
    const [across, along] =
      direction === "j" ? [grid.height, grid.width] : [grid.width, grid.height];
    return Array.from({ length: across }, (_, line) => line).filter((line) =>
      Array.from({ length: along }, (_, k) => k).every(
        (k) =>
          grid.usable[direction === "j" ? grid.node(layer, k, line) : grid.node(layer, line, k)],
      ),
    );
  };

  test("met1 leaves out the lines on power rails, and met3 and met4 use every second line", () => {
    expect(usableLines(0, "j")).toEqual([1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14]);
    expect(usableLines(1, "i")).toEqual([0, 1, 2, 3, 4, 5]);
    expect(usableLines(2, "j")).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(usableLines(3, "i")).toEqual([1, 3, 5]);
  });

  test("a node and its place belong together", () => {
    expect([grid.width, grid.height, grid.size]).toEqual([6, 16, 4 * 6 * 16]);
    for (const [layer, i, j] of [
      [0, 0, 0],
      [1, 5, 15],
      [3, 2, 7],
    ]) {
      const node = grid.node(layer, i, j);
      expect(grid.place(node)).toEqual({ layer, i, j });
    }
    expect(grid.point(grid.node(2, 3, 4))).toEqual({ x: 230 + 3 * 460, y: 170 + 4 * 340 });
  });
});
