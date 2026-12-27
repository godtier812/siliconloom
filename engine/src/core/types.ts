/**
 * The plain data that the stages hand to each other. Nothing here calculates anything, so the checker
 * can use this file and still share no code with the stages it checks.
 */

/** Lengths and positions are whole nanometers. A micrometer is 1,000 of them. */
export type Nm = number;

/**
 * A gate's ID is its position in the design's list of gates, and a net's ID its position in the list
 * of nets. The brands exist only for the type checker, which refuses one ID where the other belongs.
 */
export type GateId = number & { readonly __brand: "gate" };
export type NetId = number & { readonly __brand: "net" };
export const gateId = (position: number): GateId => position as GateId;
export const netId = (position: number): NetId => position as NetId;

/** x grows to the right and y grows upward. The lower left corner of the chip is (0, 0). */
export interface Point {
  readonly x: Nm;
  readonly y: Nm;
}

/** From the lower left corner (x1, y1) to the upper right corner (x2, y2). */
export interface Rect {
  readonly x1: Nm;
  readonly y1: Nm;
  readonly x2: Nm;
  readonly y2: Nm;
}

/** The metal layers for wires, from bottom to top. The pins of the gates lie below them, on li1. */
export type MetalLayer = "met1" | "met2" | "met3" | "met4";

// --- what to build --------------------------------------------------------------------------------

export interface Gate {
  readonly id: GateId;
  readonly name: string;
  /** Which of the factory's gates it is, such as "and2_1". */
  readonly cell: string;
  /** The net on each pin. */
  readonly pins: Readonly<Record<string, NetId>>;
}

export interface PinRef {
  readonly gate: GateId;
  readonly pin: string;
}

export interface PortRef {
  readonly port: string;
}

/** One electrical connection: one pin or port that sets its value, and all that read it. */
export interface Net {
  readonly id: NetId;
  readonly name: string;
  readonly driver: PinRef | PortRef;
  readonly sinks: readonly (PinRef | PortRef)[];
}

/** Where a signal enters or leaves the chip. */
export interface Port {
  readonly name: string;
  readonly direction: "in" | "out";
  readonly net: NetId;
}

export interface Design {
  readonly name: string;
  readonly ports: readonly Port[];
  readonly gates: readonly Gate[];
  readonly nets: readonly Net[];
}

// --- where everything goes ------------------------------------------------------------------------

export interface Row {
  /** The lower edge. */
  readonly y: Nm;
  /** True if the gates in this row stand on their heads, so that two rows can share a power rail. */
  readonly flipped: boolean;
}

export interface Floorplan {
  /** The area for gates and wires. */
  readonly core: Rect;
  /** A site is the smallest step by which a gate can move sideways. */
  readonly sitesPerRow: number;
  /** From bottom to top. */
  readonly rows: readonly Row[];
  readonly ports: readonly {
    readonly port: string;
    readonly layer: MetalLayer;
    readonly at: Point;
  }[];
}

/** For each gate, by ID: the site of its left edge, and its row. */
export interface Placement {
  readonly site: Int32Array;
  readonly row: Int32Array;
}

/** One gate on the finished chip. (x, y) is its lower left corner. */
export interface PlacedGate {
  readonly gate: GateId;
  readonly cell: string;
  readonly x: Nm;
  readonly y: Nm;
  readonly flipped: boolean;
}

/** The middle line of a straight piece of metal. */
export interface Wire {
  readonly layer: MetalLayer;
  readonly from: Point;
  readonly to: Point;
}

/** A connection from one layer up to the next. If it starts at a gate's pin on li1, it is a contact. */
export interface Via {
  readonly lower: "li1" | "met1" | "met2" | "met3";
  readonly at: Point;
}

/** All metal of one net. */
export interface NetRoute {
  readonly net: NetId;
  readonly wires: readonly Wire[];
  readonly vias: readonly Via[];
}
