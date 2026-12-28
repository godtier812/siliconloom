import { describe, expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import {
  buildChip,
  type BuildOptions,
  type ChipResult,
  hashOfChip,
  signalsThrough,
} from "../../src/chip/build.ts";
import { ChipReplay, STAGES } from "../../src/chip/recording.ts";
import { EngineError } from "../../src/core/errors.ts";
import { RandomStream } from "../../src/core/random.ts";
import type { Point } from "../../src/core/types.ts";
import { makeSimulator, signalChanges } from "../../src/simulate/logic.ts";
import { checkLayout } from "../../src/verify/check.ts";
import { adder, factory, multiplier } from "../samples.ts";

/** For tests that build a multiplier: enough milliseconds for a slow computer with three browsers. */
const SLOW = 30_000;

/** 15 + 0, and then a carry comes in, which has to ripple through all four bits. */
const CARRY = [
  [1, 1, 1, 1, 0, 0, 0, 0, 0],
  [1, 1, 1, 1, 0, 0, 0, 0, 1],
];

const build = (options: Partial<BuildOptions> = {}) =>
  buildChip({ design: adder4, factory: sky130, seed: 1, ...options });

describe("the whole build", () => {
  const plain = build();

  test("the adder passes every check that runs, and its numbers fit its metal", () => {
    const { layout, checks, stats } = plain;
    expect(checks.filter(({ status }) => status === "failed")).toEqual([]);
    expect(checks.filter(({ status }) => status === "passed")).toHaveLength(6);
    const wires = layout.routes.flatMap((route) => route.wires);
    const vias = layout.routes.flatMap((route) => route.vias);
    const length = wires.reduce((sum, { from, to }) => sum + to.x - from.x + to.y - from.y, 0);
    const contacts = vias.filter(({ lower }) => lower === "li1").length;
    expect(stats).toMatchObject({ wireLength: length, contacts, vias: vias.length - contacts });
    expect(contacts).toBe(60);
    expect(stats.estimate).toBeGreaterThan(100_000);
    expect(stats.rounds).toBeGreaterThan(0);
  });

  test("recording, listening and signals never change the result", () => {
    const heard: string[] = [];
    const all = build({ record: true, signals: CARRY, onStage: (stage) => heard.push(stage) });
    expect(all.hash).toBe(plain.hash);
    expect({ ...all, log: undefined }).toEqual({ ...plain, log: undefined });
    expect(plain.log).toBeUndefined();
    expect(all.log).toBeDefined();
    expect(heard).toEqual([...STAGES]);
  });

  test("signals only run through a chip whose metal joins what its design says", () => {
    const { layout, checks } = plain;
    const signals = signalsThrough(layout, checks, factory, CARRY);
    expect(signals).toHaveLength(2);
    expect(signals).toEqual(signalChanges(adder, factory, CARRY));
    // Without a single piece of metal, and then with one contact missing.
    const cut = layout.routes.map((route, net) =>
      net === 0 ? { ...route, vias: route.vias.slice(1) } : route,
    );
    for (const routes of [layout.routes.map(({ net }) => ({ net, wires: [], vias: [] })), cut]) {
      const broken = { ...layout, routes };
      const found = checkLayout(broken, factory);
      expect(found.some(({ status }) => status === "failed")).toBe(true);
      expect(signalsThrough(broken, found, factory, CARRY)).toEqual([]);
    }
  });

  test("the same seed gives the same chip, and another seed another one", () => {
    expect(build().hash).toBe(plain.hash);
    expect(build({ seed: 2 }).hash).not.toBe(plain.hash);
  });

  test.each([-1, 1.5, NaN, 2 ** 53])("the seed %d is refused", (seed) => {
    expect(() => build({ seed })).toThrow(EngineError);
    expect(() => build({ seed })).toThrow(/^seed should be a whole number from 0 to 2\^53 - 1/);
  });

  test("broken input is refused before anything is built", () => {
    const heard: string[] = [];
    const onStage = (stage: string) => heard.push(stage);
    expect(() => build({ design: { ...adder4, gates: [] }, onStage })).toThrow(/no gates/);
    expect(() => build({ factory: { ...sky130, vias: [] }, onStage })).toThrow(/^factory\.vias/);
    expect(heard).toEqual([]);
  });
});

describe("what the hash covers", () => {
  const chip = build();
  const { layout } = chip;
  const [gate, ...gates] = layout.gates;
  const [route, ...routes] = layout.routes;
  const [wire, ...wires] = route.wires;
  const [check, ...checks] = chip.checks;
  const changed: [string, Partial<ChipResult>][] = [
    ["the name of the design", { layout: { ...layout, design: { ...layout.design, name: "x" } } }],
    [
      "the floorplan",
      { layout: { ...layout, floorplan: { ...layout.floorplan, sitesPerRow: 1 } } },
    ],
    [
      "the place of a gate",
      { layout: { ...layout, gates: [{ ...gate, x: gate.x + 5 }, ...gates] } },
    ],
    [
      "one end of a wire",
      {
        layout: {
          ...layout,
          routes: [
            { ...route, wires: [{ ...wire, to: { ...wire.to, x: wire.to.x + 5 } }, ...wires] },
            ...routes,
          ],
        },
      },
    ],
    ["the outcome of a check", { checks: [{ ...check, status: "failed" }, ...checks] }],
    ["a number about the chip", { stats: { ...chip.stats, rounds: chip.stats.rounds + 1 } }],
  ];
  test.each(changed)("%s", (_name, change) => {
    expect(hashOfChip({ ...chip, ...change })).not.toBe(chip.hash);
  });

  test("but not the wording of a check, because a better sentence is no other chip", () => {
    const reworded = [{ ...check, name: "Other words", summary: "And more." }, ...checks];
    expect(hashOfChip({ ...chip, checks: reworded })).toBe(chip.hash);
  });
});

/** All metal of a net as unit steps and vias, whatever the pieces are that it was drawn in. */
function metalOf(pieces: ReturnType<ChipReplay["piecesOf"]>): string[] {
  const found: string[] = [];
  for (const piece of pieces) {
    if ("via" in piece) {
      found.push(`via ${piece.via.lower} ${piece.via.at.x} ${piece.via.at.y}`);
      continue;
    }
    const { layer, from, to } = piece.wire;
    const [dx, dy] = [Math.sign(to.x - from.x) * 460, Math.sign(to.y - from.y) * 340];
    for (let at: Point = from; at.x !== to.x || at.y !== to.y;) {
      const next = { x: at.x + dx, y: at.y + dy };
      found.push(`${layer} ${[`${at.x} ${at.y}`, `${next.x} ${next.y}`].sort().join(" to ")}`);
      at = next;
    }
  }
  return found.sort();
}

describe("the recording", () => {
  test.each([
    ["the adder, seed 1", adder4, adder, 1, CARRY],
    ["the adder, seed 2", adder4, adder, 2, CARRY],
    ["the multiplier, seed 3", mult8, multiplier, 3, [Array<number>(16).fill(1)]],
  ])(
    "its last moment is the finished chip: %s",
    (_name, file, design, seed, signals) => {
      const chip = build({ design: file, seed, record: true, signals });
      const replay = new ChipReplay(design, chip.log!);
      const end = replay.momentAt(replay.length);
      const { gates, routes } = chip.layout;
      expect([...end.site]).toEqual(gates.map(({ x }) => x / 460));
      expect([...end.row]).toEqual(gates.map(({ y }) => y / 2720));
      for (const { net, wires, vias } of routes) {
        const expected = metalOf([
          ...wires.map((wire) => ({ event: 0, net, wire })),
          ...vias.map((via) => ({ event: 0, net, via })),
        ]);
        expect(metalOf(replay.piecesOf(end, net)), `net ${net}`).toEqual(expected);
      }
      expect(end).toMatchObject({
        stage: "signals",
        estimate: chip.stats.estimate,
        round: chip.stats.rounds,
        conflicts: 0,
        step: signals.length,
      });
      expect([...end.value]).toEqual([...makeSimulator(design, factory)(signals.at(-1)!)]);
    },
    SLOW,
  );

  const chip = build({ record: true, signals: CARRY });
  const replay = new ChipReplay(adder, chip.log!);

  test("it starts empty: no gate, no wire and no value", () => {
    const start = replay.momentAt(0);
    expect(start.stage).toBe("read");
    for (const list of [start.site, start.row, start.value]) {
      expect(new Set(list)).toEqual(new Set([-1]));
    }
    expect(replay.piecesOf(start, adder.nets[0].id)).toEqual([]);
    expect(start).toMatchObject({ estimate: 0, temperature: 0, moves: 0, round: 0, conflicts: 0 });
  });

  test("the stages follow each other without a gap", () => {
    expect(replay.stages.map(({ stage }) => stage)).toEqual(STAGES.slice(1));
    let end = 0;
    for (const stage of replay.stages) {
      expect(stage.start).toBe(end);
      expect(stage.end).toBeGreaterThan(stage.start);
      end = stage.end;
      expect(replay.momentAt(stage.end).stage).toBe(stage.stage);
    }
    expect(end).toBe(replay.length);
  });

  test("while gates move, no wire exists, and while wires are drawn, no gate moves", () => {
    const [, place, route] = replay.stages;
    const random = new RandomStream(1, "test.moments");
    const final = replay.momentAt(replay.length);
    for (let i = 0; i < 50; i++) {
      const placing = replay.momentAt(place.start + random.below(place.end - place.start));
      expect(new Set(placing.path)).toEqual(new Set([-1]));
      const routing = replay.momentAt(route.start + random.below(route.end - route.start));
      expect([...routing.site, ...routing.row]).toEqual([...final.site, ...final.row]);
    }
  });

  test("a step that draws metal gives exactly that piece, and any other step none", () => {
    const [, place, route] = replay.stages;
    expect(replay.pieceAt(place.start + 100)).toBeUndefined();
    let drawn = 0;
    for (let time = route.start + 1; time <= route.end; time++) {
      const piece = replay.pieceAt(time);
      const { name, values } = replay.eventAt(time);
      expect(piece !== undefined).toBe(name === "wire" || name === "via");
      if (piece === undefined) continue;
      expect(piece).toMatchObject({ event: time - 1, net: values[0] });
      expect(replay.piecesOf(replay.momentAt(time), piece.net).at(-1)).toEqual(piece);
      drawn++;
    }
    expect(drawn).toBeGreaterThan(200);
  });

  test("a net in conflict loses all its metal at once, and later gets new metal", () => {
    const { log } = chip;
    const [, , route] = replay.stages;
    let ripped = 0;
    for (let time = route.start + 1; time <= route.end; time++) {
      const event = replay.eventAt(time);
      if (event.name !== "ripUp") continue;
      const net = adder.nets[event.values[0]].id;
      expect(replay.piecesOf(replay.momentAt(time - 1), net).length).toBeGreaterThan(0);
      expect(replay.piecesOf(replay.momentAt(time), net)).toEqual([]);
      ripped++;
    }
    expect(ripped).toBeGreaterThan(0);
    expect(log!.eventCount).toBe(replay.length);
  });

  test("the number of conflicts equals what the metal shows at that moment", () => {
    /** Every place that a net uses, as "layer x y". A via uses one on each of its two layers. */
    const placesOf = (pieces: ReturnType<ChipReplay["piecesOf"]>) => {
      const layers = ["li1", "met1", "met2", "met3", "met4"];
      const places = new Set<string>();
      for (const piece of pieces) {
        if ("via" in piece) {
          const { lower, at } = piece.via;
          const upper = layers[layers.indexOf(lower) + 1];
          for (const layer of [lower, upper]) places.add(`${layer} ${at.x} ${at.y}`);
          continue;
        }
        const { layer, from, to } = piece.wire;
        const [dx, dy] = [Math.sign(to.x - from.x) * 460, Math.sign(to.y - from.y) * 340];
        for (let { x, y } = from; ; x += dx, y += dy) {
          places.add(`${layer} ${x} ${y}`);
          if (x === to.x && y === to.y) break;
        }
      }
      return places;
    };
    const [, , route] = replay.stages;
    const counts: number[] = [];
    for (let time = route.start + 1; time <= route.end; time++) {
      if (replay.eventAt(time).name !== "conflicts") continue;
      const moment = replay.momentAt(time);
      const users = new Map<string, number>();
      for (const { id } of adder.nets) {
        for (const place of placesOf(replay.piecesOf(moment, id))) {
          users.set(place, (users.get(place) ?? 0) + 1);
        }
      }
      const shared = [...users.values()].filter((count) => count > 1).length;
      expect(moment.conflicts, `round ${moment.round}`).toBe(shared);
      counts.push(shared);
    }
    expect(counts).toHaveLength(chip.stats.rounds);
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts.at(-1)).toBe(0);
  });

  test("the carry ripples through the adder in the order of the logic", () => {
    const { start, end } = replay.stages.at(-1)!;
    const steps: string[][] = [];
    for (let time = start + 1; time <= end; time++) {
      const { name, values } = replay.eventAt(time);
      if (name === "step") steps.push([]);
      if (name === "signal") {
        const [net, value, level] = values;
        steps.at(-1)!.push(`${adder.nets[net].name}=${value} at ${level}`);
      }
    }
    expect(steps).toHaveLength(2);
    expect(steps[0]).toHaveLength(29); // at first, every net gets a value
    // 15 + 0 + 1: each sum bit turns to 0, and each carry waits for the one before it.
    expect(steps[1]).toEqual([
      ...["cin=1 at 0", "s0=0 at 2", "pass0=1 at 2", "c1=1 at 3"],
      ...["s1=0 at 4", "pass1=1 at 4", "c2=1 at 5"],
      ...["s2=0 at 6", "pass2=1 at 6", "c3=1 at 7"],
      ...["s3=0 at 8", "pass3=1 at 8", "cout=1 at 9"],
    ]);
  });

  test("a damaged recording is refused, and so is one of another design", () => {
    const values = chip.log!.values.slice();
    values[100] += 1;
    expect(() => new ChipReplay(adder, { ...chip.log!, values })).toThrow(/damaged/);
    expect(() => new ChipReplay(multiplier, chip.log!)).toThrow(/another design/);
  });

  test(
    "its size stays within the budget",
    () => {
      const bytes = (options: Partial<BuildOptions>) => {
        const { kinds, starts, values, snapshots } = build({ record: true, ...options }).log!;
        return [kinds, starts, values, snapshots].reduce((sum, list) => sum + list.byteLength, 0);
      };
      expect(bytes({})).toBeLessThan(200_000);
      expect(bytes({ design: mult8, seed: 3 })).toBeLessThan(1_000_000);
    },
    SLOW,
  );
});
