/** What the first lesson works out about the finished adder. Nothing here draws or touches the page. */
import {
  checkLayout,
  type Fault,
  type Layout,
  type NetId,
  type Nm,
  type PinRef,
  type Point,
  simulateWithCuts,
  UNKNOWN,
  type Via,
} from "@siliconloom/engine";
import { factory } from "../chip/factory.ts";
import { LAYERS } from "../chip/run.ts";

/** A via, or a contact to a gate: the pieces that join two layers. */
export interface Plug extends Via {
  readonly net: NetId;
}

export const plugsOf = ({ routes }: Layout): Plug[] =>
  routes.flatMap(({ net, vias }) => vias.map((via) => ({ ...via, net })));

/** What happens to the chip when one plug is missing. */
export interface Broken {
  /** The nets that the independent check finds torn. */
  readonly opens: readonly Fault[];
  /** The value of every net: 0, 1 or UNKNOWN. */
  readonly nets: Uint8Array;
  readonly ports: Readonly<Record<string, number>>;
  /** The outputs that nobody can read any more, and the sum if there are none. */
  readonly unknown: readonly string[];
  readonly reads: number | undefined;
}

/** Checks the chip without one plug, and finds out what it still computes. */
export function withoutPlug(
  layout: Layout,
  plug: Plug | undefined,
  inputs: readonly number[],
): Broken {
  const isMissing = ({ lower, at }: Via) =>
    lower === plug?.lower && at.x === plug.at.x && at.y === plug.at.y;
  const routes = layout.routes.map((route) =>
    route.net === plug?.net
      ? { ...route, vias: route.vias.filter((via) => !isMissing(via)) }
      : route,
  );
  const opens = checkLayout({ ...layout, routes }, factory)
    .filter(({ id }) => id === "open")
    .flatMap((check) => check.faults);
  const cutOff = opens.flatMap((fault) => fault.cutOff ?? []);
  const { nets, ports } = simulateWithCuts(layout.design, factory, inputs, cutOff);
  const outputs = Object.entries(ports); // the lowest digit of the sum comes first
  const unknown = outputs.filter(([, value]) => value === UNKNOWN).map(([name]) => name);
  const sum = outputs.reduce((total, [, value], i) => total + value * 2 ** i, 0);
  return { opens, nets, ports, unknown, reads: unknown.length === 0 ? sum : undefined };
}

/** In how many places a wire on met1 and a wire of another net on met2 cross without touching. */
export function crossings({ routes }: Layout): number {
  const wiresOn = (layer: string) =>
    routes.flatMap(({ net, wires }) =>
      wires
        .filter((wire) => wire.layer === layer)
        .map(({ from, to }) => ({
          net,
          x1: Math.min(from.x, to.x),
          x2: Math.max(from.x, to.x),
          y1: Math.min(from.y, to.y),
          y2: Math.max(from.y, to.y),
        })),
    );
  const [lower, upper] = [wiresOn("met1"), wiresOn("met2")];
  return lower.reduce(
    (sum, a) =>
      sum +
      upper.filter(
        (b) => a.net !== b.net && a.x1 <= b.x1 && b.x1 <= a.x2 && b.y1 <= a.y1 && a.y1 <= b.y2,
      ).length,
    0,
  );
}

/** A part of a net's way that stays on one layer: 0 for the pins of the gates, 1 for met1, and so on. */
export interface Stretch {
  readonly layer: number;
  readonly length: Nm;
}

/** The way of a net from the gate that drives it to one pin that reads it. */
export function wayOf({ design, gates, routes }: Layout, net: NetId, sink: PinRef): Stretch[] {
  const { driver, name } = design.nets[net];
  if ("port" in driver) throw new Error(`Net ${name} starts at a port.`);
  // All points of the grid that the net covers, and which of them are joined.
  const joined = new Map<string, Map<string, Nm>>();
  const key = (layer: number, { x, y }: Point) => `${layer} ${x} ${y}`;
  const join = (one: string, other: string, length: Nm) => {
    for (const [from, to] of [
      [one, other],
      [other, one],
    ]) {
      const ends = joined.get(from) ?? new Map<string, Nm>();
      joined.set(from, ends.set(to, length));
    }
  };
  for (const { layer, from, to } of routes[net].wires) {
    const level = LAYERS.indexOf(layer) + 1;
    const dx = Math.sign(to.x - from.x) * factory.grid.x.step;
    const dy = Math.sign(to.y - from.y) * factory.grid.y.step;
    let at = from;
    while (at.x !== to.x || at.y !== to.y) {
      const next = { x: at.x + dx, y: at.y + dy };
      join(key(level, at), key(level, next), Math.abs(dx + dy));
      at = next;
    }
  }
  for (const { lower, at } of routes[net].vias) {
    const level = lower === "li1" ? 0 : LAYERS.indexOf(lower) + 1;
    join(key(level, at), key(level + 1, at), 0);
  }

  /** The points where the net has a contact inside a pin. */
  const contactsIn = ({ gate, pin }: PinRef) => {
    const { cell, x, y, flipped } = gates[gate];
    return factory.cells[cell].pins[pin].landings
      .map((spot) => ({ x: x + spot.x, y: y + (flipped ? factory.site.height - spot.y : spot.y) }))
      .map((at) => key(0, at))
      .filter((at) => joined.has(at));
  };
  const goals = new Set(contactsIn(sink));
  // Breadth first. A net is a tree, so the first way found is the only one.
  const before = new Map<string, string | undefined>();
  for (const start of contactsIn(driver)) before.set(start, undefined);
  const queue = [...before.keys()];
  for (const at of queue) {
    if (goals.has(at)) {
      const points = [at];
      for (let last = before.get(at); last !== undefined; last = before.get(last)) {
        points.unshift(last);
      }
      return stretches(points, joined);
    }
    for (const next of joined.get(at)!.keys()) {
      if (before.has(next)) continue;
      before.set(next, at);
      queue.push(next);
    }
  }
  throw new Error(`Net ${name} does not reach its pin.`);
}

function stretches(points: string[], joined: Map<string, Map<string, Nm>>): Stretch[] {
  const found: { layer: number; length: Nm }[] = [];
  points.forEach((point, i) => {
    const layer = Number(point.split(" ")[0]);
    const last = found.at(-1);
    if (last?.layer === layer) last.length += joined.get(points[i - 1])!.get(point)!;
    else found.push({ layer, length: 0 });
  });
  return found;
}
