import { buildChip, checkLayout, inputBits, type NetId, readDesign } from "@siliconloom/engine";
import { expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { factory } from "../src/chip/factory.ts";
import { crossings, plugsOf, wayOf, withoutPlug } from "../src/learn/lesson.ts";

const design = readDesign(adder4, factory);
const { layout } = buildChip({ design: adder4, factory: sky130, seed: 1 });
const inputs = inputBits(design, { a: 15, b: 0, cin: 1 });

test("the whole chip adds, for every sum that the lesson offers", () => {
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      for (const cin of [0, 1]) {
        const { reads, unknown } = withoutPlug(layout, undefined, inputBits(design, { a, b, cin }));
        expect(reads).toBe(a + b + cin);
        expect(unknown).toEqual([]);
      }
    }
  }
});

test("the check notices when any single via or contact is missing, and names its net", () => {
  const plugs = plugsOf(layout);
  expect(plugs).toHaveLength(layout.routes.reduce((sum, { vias }) => sum + vias.length, 0));
  let stillRight = 0;
  for (const plug of plugs) {
    const { opens, reads, unknown } = withoutPlug(layout, plug, inputs);
    expect(opens.length).toBeGreaterThan(0);
    for (const { nets, message } of opens) {
      expect(nets).toEqual([plug.net]);
      expect(message).toContain(`Net ${design.nets[plug.net].name} does not reach`);
    }
    // Either an output cannot be read, or the sum is right by luck. It is never wrong without a warning.
    if (unknown.length === 0) {
      stillRight++;
      expect(reads).toBe(16);
    } else {
      expect(reads).toBeUndefined();
    }
  }
  // Both cases exist, and the lesson talks about both.
  expect(stillRight).toBeGreaterThan(10);
  expect(stillRight).toBeLessThan(plugs.length - 10);
  // Taking a via out leaves the chip itself as it was.
  expect(checkLayout(layout, factory).filter(({ status }) => status === "failed")).toEqual([]);
});

test("counts the places where wires of two nets cross, on different layers", () => {
  // Again, but the slow way: every point of the grid, and all nets that use it on each layer.
  const users = new Map<string, Set<NetId>>();
  for (const { net, wires } of layout.routes) {
    for (const { layer, from, to } of wires) {
      const [dx, dy] = [Math.sign(to.x - from.x) * 460, Math.sign(to.y - from.y) * 340];
      for (let { x, y } = from; ; x += dx, y += dy) {
        const key = `${layer} ${x} ${y}`;
        users.set(key, (users.get(key) ?? new Set<NetId>()).add(net));
        if (x === to.x && y === to.y) break;
      }
    }
  }
  let count = 0;
  for (const [key, nets] of users) {
    const [layer, ...at] = key.split(" ");
    if (layer !== "met1") continue;
    for (const other of users.get(`met2 ${at.join(" ")}`) ?? []) if (!nets.has(other)) count++;
  }
  expect(count).toBeGreaterThan(20);
  expect(crossings(layout)).toBe(count);
});

test("follows a net from the gate that drives it to a gate that reads it", () => {
  let checked = 0;
  for (const { id, driver, sinks } of design.nets) {
    for (const sink of sinks) {
      if ("port" in driver || "port" in sink) continue;
      const way = wayOf(layout, id, sink);
      checked++;
      // From one pin up into the metal, and down again to the other pin, one layer at a time.
      expect(way.at(0)!.layer).toBe(0);
      expect(way.at(-1)!.layer).toBe(0);
      for (let i = 1; i < way.length; i++) {
        expect(Math.abs(way[i].layer - way[i - 1].layer)).toBe(1);
      }
      const { wires } = layout.routes[id];
      const all = wires.reduce(
        (sum, { from, to }) => sum + Math.abs(to.x - from.x) + Math.abs(to.y - from.y),
        0,
      );
      const length = way.reduce((sum, part) => sum + part.length, 0);
      expect(length).toBeLessThanOrEqual(all);
      if (sinks.length === 1) expect(length).toBe(all); // no other branch
    }
  }
  expect(checked).toBeGreaterThan(20);
});
