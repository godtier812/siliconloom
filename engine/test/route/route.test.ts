import { describe, expect, test } from "vitest";
import { EngineError } from "../../src/core/errors.ts";
import { RandomStream } from "../../src/core/random.ts";
import type {
  Design,
  Factory,
  Floorplan,
  Layout,
  MetalLayer,
  NetId,
  NetRoute,
  Point,
} from "../../src/core/types.ts";
import { makeFloorplan } from "../../src/floorplan/floorplan.ts";
import { placedGates, placeGates } from "../../src/place/place.ts";
import { type RouteWatcher, routeNets } from "../../src/route/route.ts";
import { checkLayout } from "../../src/verify/check.ts";
import { adder, chain, factory, multiplier } from "../samples.ts";

/** For tests that build a multiplier: enough milliseconds for a slow computer with three browsers. */
const SLOW = 30_000;

const layouts = new Map<string, Layout & { rounds: number }>();

/** A placed and routed chip. Each is built once, because several tests use the same ones. */
function build(design: Design, seed: number): Layout & { rounds: number } {
  const key = `${design.name} ${seed}`;
  const known = layouts.get(key);
  if (known !== undefined) return known;
  const floorplan = makeFloorplan(design, factory);
  const placement = placeGates({ design, factory, floorplan, seed });
  const gates = placedGates(design, factory, floorplan, placement);
  const { routes, rounds } = routeNets({ design, factory, floorplan, gates });
  const layout = { design, floorplan, gates, routes, rounds };
  layouts.set(key, layout);
  return layout;
}

const faultsIn = (layout: Layout) =>
  checkLayout(layout, factory).flatMap(({ id, faults }) =>
    faults.map((fault) => ({ check: id, message: fault.message, nets: fault.nets ?? [] })),
  );

describe("the checker finds nothing wrong", () => {
  test.each(Array.from({ length: 10 }, (_, i) => 10 * i + 1))(
    "with the adder, ten seeds from %i on",
    (first) => {
      for (let seed = first; seed < first + 10; seed++) {
        const layout = build(adder, seed);
        expect(faultsIn(layout), `seed ${seed}`).toEqual([]);
        expect(layout.rounds, `rounds for seed ${seed}`).toBeLessThanOrEqual(6);
      }
    },
  );

  // With seed 13, two nets block each other forever if the router forgets where conflicts were before.
  test.each([1, 2, 13])(
    "with the multiplier, seed %i",
    (seed) => {
      const layout = build(multiplier, seed);
      expect(faultsIn(layout)).toEqual([]);
      const used = new Set(layout.routes.flatMap(({ wires }) => wires.map(({ layer }) => layer)));
      expect([...used].sort().slice(0, 3)).toEqual(["met1", "met2", "met3"]);
    },
    SLOW,
  );
});

test("every pin of a gate gets exactly one contact", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const contacts = build(adder, seed).routes.flatMap(({ vias }) =>
      vias.filter(({ lower }) => lower === "li1"),
    );
    expect(contacts, `seed ${seed}`).toHaveLength(20 * 3);
  }
});

test("each net lists its wires and vias in one fixed order, and no two wires could be one", () => {
  for (const { wires, vias } of build(adder, 1).routes) {
    const ends = wires.flatMap(({ layer, from, to }) => [
      `${layer} ${from.x} ${from.y}`,
      `${layer} ${to.x} ${to.y}`,
    ]);
    // On one layer all wires run the same way, so two that share an end would be one longer wire.
    expect(new Set(ends).size).toBe(ends.length);
    for (const { from, to } of wires) expect(from.x + from.y).toBeLessThan(to.x + to.y);
    const key = (lower: string, at: Point) => [lower === "li1" ? 0 : Number(lower[3]), at.y, at.x];
    const order = vias.map(({ lower, at }) => key(lower, at));
    const sorted = order.toSorted((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    expect(order).toEqual(sorted);
  }
});

// --- faults planted in real layouts ---------------------------------------------------------------

const DIRECTION: Record<MetalLayer, "x" | "y"> = { met1: "x", met2: "y", met3: "x", met4: "y" };

/** One random fault in a correct layout, and what the checker must say about it. */
function plant(layout: Layout, random: RandomStream) {
  const pick = <T>(list: readonly T[]): T => list[random.below(list.length)];
  const change = (net: NetId, edit: (route: NetRoute) => Partial<NetRoute>): Layout => ({
    ...layout,
    routes: layout.routes.map((route) =>
      route.net === net ? { ...route, ...edit(route) } : route,
    ),
  });
  const without = <T>(list: readonly T[], item: T) => list.filter((other) => other !== item);
  const kind = random.below(5);

  if (kind === 0) {
    const { net, wires } = pick(layout.routes.filter((route) => route.wires.length > 0));
    const wire = pick(wires);
    return {
      what: "wire removed",
      check: "open",
      nets: [net],
      gates: [],
      layout: change(net, () => ({ wires: without(wires, wire) })),
    };
  }
  if (kind === 1) {
    const { net, vias } = pick(layout.routes);
    const via = pick(vias);
    const what = via.lower === "li1" ? "contact removed" : "via removed";
    return {
      what,
      check: "open",
      nets: [net],
      gates: [],
      layout: change(net, () => ({ vias: without(vias, via) })),
    };
  }
  if (kind === 2) {
    // A new piece of one net, one step long, that ends on a wire of another net.
    const victim = pick(layout.routes.filter((route) => route.wires.length > 0));
    const { layer, from } = pick(victim.wires);
    const intruder = pick(layout.routes.filter((route) => route !== victim)).net;
    const axis = DIRECTION[layer];
    const step = axis === "x" ? 460 : 340;
    const before = { ...from, [axis]: from[axis] - step };
    const wire = {
      layer,
      from: before[axis] < 0 ? from : before,
      to: before[axis] < 0 ? { ...from, [axis]: from[axis] + step } : from,
    };
    return {
      what: "wire across another net",
      check: "short",
      nets: [intruder, victim.net],
      gates: [],
      layout: change(intruder, ({ wires }) => ({ wires: [...wires, wire] })),
    };
  }
  if (kind === 3) {
    const [one, other] = [pick(layout.gates), pick(layout.gates)];
    const target = one === other ? pick(without(layout.gates, one)) : other;
    // It lands on the other gate, but one site to the side, so the outlines are not the same.
    const shift = target.x === 0 ? 460 : -460;
    const moved = { ...one, x: target.x + shift, y: target.y, flipped: target.flipped };
    const gates = layout.gates.map((gate) => (gate === one ? moved : gate));
    return {
      what: "gate on another gate",
      check: "gate-overlap",
      nets: [],
      gates: [one.gate, target.gate],
      layout: { ...layout, gates },
    };
  }
  const { net, vias } = pick(
    layout.routes.filter((route) => route.vias.some(({ lower }) => lower === "li1")),
  );
  const contact = pick(vias.filter(({ lower }) => lower === "li1"));
  const away = { ...contact, at: { ...contact.at, x: contact.at.x + 5 * 460 } };
  return {
    what: "contact moved away",
    check: "open",
    nets: [net],
    gates: [],
    layout: change(net, () => ({ vias: [...without(vias, contact), away] })),
  };
}

test("the checker notices 400 random faults in real layouts, and names the right net or gate", () => {
  const random = new RandomStream(1, "test.faults");
  const planted: Record<string, number> = {};
  for (let i = 0; i < 400; i++) {
    const seed = 1 + (i % 10);
    const { what, check, nets, gates, layout } = plant(build(adder, seed), random);
    const { faults } = checkLayout(layout, factory).find(({ id }) => id === check)!;
    const isNamed = faults.some(
      (fault) =>
        nets.every((net) => fault.nets?.includes(net)) &&
        gates.every((gate) => fault.gates?.includes(gate)),
    );
    expect(isNamed, `fault ${i}, seed ${seed}: ${what}`).toBe(true);
    planted[what] = (planted[what] ?? 0) + 1;
  }
  expect(Object.keys(planted)).toHaveLength(6);
  for (const count of Object.values(planted)) expect(count).toBeGreaterThan(20);
});

// --- chips that cannot be wired -------------------------------------------------------------------

function errorOf(run: () => unknown): EngineError {
  try {
    run();
  } catch (error) {
    if (error instanceof EngineError) return error;
    throw error;
  }
  throw new Error("It was routed.");
}

describe("a chip that cannot be wired ends with a clear error", () => {
  const design = chain(3);
  const plan = makeFloorplan(design, factory);
  const place = (floorplan: Floorplan, rules: Factory = factory) =>
    placedGates(
      design,
      rules,
      floorplan,
      placeGates({ design, factory: rules, floorplan, seed: 1 }),
    );

  test("two ports on one spot: the nets can never get out of each other's way", () => {
    const [first, second, ...others] = plan.ports;
    const floorplan = { ...plan, ports: [first, { ...second, at: first.at }, ...others] };
    const error = errorOf(() => routeNets({ design, factory, floorplan, gates: place(floorplan) }));
    expect(error.code).toBe("too-many-rounds");
    expect(error.message).toBe(
      "After 60 rounds, some nets still need the same place: in0 and in1.",
    );
    expect(error.place).toEqual({ net: "in0", at: first.at });
  });

  test("a pin that is covered by power rails", () => {
    const rails = factory.rails.map((rail) => ({
      ...rail,
      y1: rail.y1 - 2000,
      y2: rail.y2 + 2000,
    }));
    const blocked = { ...factory, rails };
    const gates = place(plan, blocked);
    const error = errorOf(() => routeNets({ design, factory: blocked, floorplan: plan, gates }));
    expect(error.code).toBe("no-path");
    expect(error.message).toBe("Net in0 cannot reach pin A of gate or0.");
    expect(error.place).toEqual({ net: "in0", gate: "or0", pin: "A" });
  });
});

// --- what the router reports while it works -------------------------------------------------------

test("its reports add up to the result, and listening changes nothing", () => {
  const { floorplan, gates, routes, rounds } = build(adder, 1);
  /** The unit steps and vias of each net, as the reports build them up. */
  const drawn = new Map<NetId, Set<string>>();
  const heard: string[] = [];
  const cut = (layer: string, from: Point, to: Point) => {
    const steps: string[] = [];
    const [dx, dy] = [Math.sign(to.x - from.x) * 460, Math.sign(to.y - from.y) * 340];
    for (let { x, y } = from; x !== to.x || y !== to.y; x += dx, y += dy) {
      const [a, b] = [`${x} ${y}`, `${x + dx} ${y + dy}`].sort();
      steps.push(`${layer} ${a} ${b}`);
    }
    return steps;
  };
  const watcher: RouteWatcher = {
    roundStarted: (round) => heard.push(`start ${round}`),
    rippedUp: (net) => {
      expect(drawn.get(net)!.size).toBeGreaterThan(0);
      drawn.delete(net);
    },
    wireDrawn: (net, { layer, from, to }) => {
      const steps = drawn.get(net) ?? new Set();
      for (const step of cut(layer, from, to)) {
        expect(steps.has(step), "no piece is drawn twice").toBe(false);
        steps.add(step);
      }
      drawn.set(net, steps);
    },
    viaDrawn: (net, { lower, at }) => {
      drawn.set(net, (drawn.get(net) ?? new Set()).add(`via ${lower} ${at.x} ${at.y}`));
    },
    roundEnded: (round, conflicts) =>
      heard.push(`end ${round} ${conflicts > 0 ? "conflicts" : "clean"}`),
  };
  const again = routeNets({ design: adder, factory, floorplan, gates }, watcher);
  expect(again).toEqual({ routes, rounds });
  for (const { net, wires, vias } of routes) {
    const pieces = [
      ...wires.flatMap(({ layer, from, to }) => cut(layer, from, to)),
      ...vias.map(({ lower, at }) => `via ${lower} ${at.x} ${at.y}`),
    ];
    expect([...drawn.get(net)!].sort(), `net ${net}`).toEqual(pieces.sort());
  }
  const expected = Array.from({ length: rounds }, (_, r) => [
    `start ${r + 1}`,
    `end ${r + 1} ${r + 1 === rounds ? "clean" : "conflicts"}`,
  ]);
  expect(heard).toEqual(expected.flat());
});
