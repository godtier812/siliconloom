/** Where the gates and the ends of the nets are at some moment of a recording. */
import type {
  GateId,
  Layout,
  Moment,
  NetId,
  Nm,
  PinRef,
  Point,
  PortRef,
  Rect,
} from "@siliconloom/engine";
import { factory } from "./factory.ts";

type Places = Pick<Moment, "site" | "row">;

/** The places of the gates in a finished chip, in the form of a moment of its recording. */
export function finishedPlaces({ gates, floorplan }: Layout): Places {
  return {
    site: Int32Array.from(gates, ({ x }) => x / factory.site.width),
    row: Int32Array.from(gates, ({ y }) => floorplan.rows.findIndex((row) => row.y === y)),
  };
}

/** The lower left corner of a gate. */
export function cornerOf({ floorplan }: Layout, { site, row }: Places, id: GateId): Point {
  return { x: site[id] * factory.site.width, y: floorplan.rows[row[id]].y };
}

/** The middle of the grid points inside a pin of an upright gate, from the corner of the gate. */
export function pinMiddle(cell: string, pin: string): Point {
  const { landings } = factory.cells[cell].pins[pin];
  const middle = (values: Nm[]) => (Math.min(...values) + Math.max(...values)) / 2;
  return { x: middle(landings.map(({ x }) => x)), y: middle(landings.map(({ y }) => y)) };
}

/** Where a net ends: the middle of a pin, or a port. Undefined while the gate has no place yet. */
export function endPlace(layout: Layout, now: Places, end: PinRef | PortRef): Point | undefined {
  const { design, floorplan } = layout;
  if ("port" in end) return floorplan.ports.find(({ port }) => port === end.port)!.at;
  if (now.site[end.gate] === -1) return undefined;
  const { x, y } = cornerOf(layout, now, end.gate);
  const pin = pinMiddle(design.gates[end.gate].cell, end.pin);
  const { flipped } = floorplan.rows[now.row[end.gate]];
  return { x: x + pin.x, y: y + (flipped ? factory.site.height - pin.y : pin.y) };
}

/** The box around all ends of a net. Half the way around it is the net's wire estimate. */
export function boxOf(layout: Layout, now: Places, net: NetId): Rect {
  const { driver, sinks } = layout.design.nets[net];
  const ends = [driver, ...sinks].flatMap((end) => endPlace(layout, now, end) ?? []);
  const [xs, ys] = [ends.map(({ x }) => x), ends.map(({ y }) => y)];
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
