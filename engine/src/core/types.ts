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

// --- what the factory offers ----------------------------------------------------------------------

export interface Size {
  readonly width: Nm;
  readonly height: Nm;
}

/** Evenly spaced lines: the first one, and the distance from each to the next. */
export interface Lines {
  readonly first: Nm;
  readonly step: Nm;
}

export interface LayerRules {
  /** Wires on this layer run only this way. */
  readonly direction: "horizontal" | "vertical";
  /** The factory's suggested distance between two wires, and where the first one lies. */
  readonly pitch: Nm;
  readonly offset: Nm;
  /** The lines of the shared grid that this layer uses: number `first`, then every `every`-th. */
  readonly lines: { readonly first: number; readonly every: number };
  /** The narrowest wire the factory can make, and the smallest gap between two wires. */
  readonly width: Nm;
  readonly spacing: Nm;
}

/** A connection between two layers: a small hole filled with metal, and a pad above and below it. */
export interface ViaRules {
  readonly name: string;
  readonly lower: "li1" | "met1" | "met2" | "met3";
  readonly upper: MetalLayer;
  readonly cut: Size;
  readonly lowerPad: Size;
  readonly upperPad: Size;
}

export interface CellPin {
  /** Its metal on li1. */
  readonly metal: readonly Rect[];
  /** The points of the shared grid where a contact fits completely inside that metal. */
  readonly landings: readonly Point[];
}

/** One kind of gate. All positions count from the lower left corner of the unflipped gate. */
export interface Cell extends Size {
  /** The factory's name. */
  readonly name: string;
  readonly inputs: readonly string[];
  /** The value of each output for every combination of inputs. The first input counts most. */
  readonly outputs: Readonly<Record<string, readonly number[]>>;
  readonly pins: Readonly<Record<string, CellPin>>;
  /** Metal on li1 that belongs to the power pins. */
  readonly power: Readonly<Record<string, readonly Rect[]>>;
  /** Metal on li1 that connects parts inside the gate. No wire may touch it. */
  readonly inside: readonly Rect[];
}

/** A strip of met1 along a row's edge. It brings power to all gates of the row. */
export interface Rail {
  readonly pin: string;
  /** Lower and upper edge, counted from the lower edge of an unflipped row. */
  readonly y1: Nm;
  readonly y2: Nm;
}

export interface Factory {
  /** Every coordinate on the chip must be a multiple of this. */
  readonly manufacturingGrid: Nm;
  /** The smallest step by which a gate can move sideways, and the height of a row. */
  readonly site: Size;
  /** The points where wires can turn: x of the vertical lines, y of the horizontal ones. */
  readonly grid: { readonly x: Lines; readonly y: Lines };
  readonly layers: Readonly<Record<MetalLayer, LayerRules>>;
  /** From bottom to top. */
  readonly vias: readonly ViaRules[];
  readonly rails: readonly Rail[];
  readonly cells: Readonly<Record<string, Cell>>;
}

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

/** A finished chip as pure geometry: what to build, and where everything went. */
export interface Layout {
  readonly design: Design;
  readonly floorplan: Floorplan;
  readonly gates: readonly PlacedGate[];
  readonly routes: readonly NetRoute[];
}

// --- what the checker found -----------------------------------------------------------------------

export interface Fault {
  readonly message: string;
  /** Where on the chip it is. */
  readonly at?: Rect;
  readonly gates?: readonly GateId[];
  readonly nets?: readonly NetId[];
  /** Pins and ports that their net no longer reaches. */
  readonly cutOff?: readonly (PinRef | PortRef)[];
}

export interface CheckResult {
  /** A short name for programs, such as "short". */
  readonly id: string;
  /** A name for people. */
  readonly name: string;
  readonly status: "passed" | "failed" | "not run";
  readonly summary: string;
  readonly faults: readonly Fault[];
}
