/**
 * Works out what a design computes. Values are 0 or 1. Each gate is looked up once in its truth table,
 * after all gates that it reads from, so there are no delays and no brief wrong values as in a real chip.
 */
import { logicOrder } from "../core/design.ts";
import type { Design, Factory, NetId, PinRef, PortRef } from "../core/types.ts";

/**
 * Prepares a design once. The function it returns takes one value for each input port, in the design's
 * order, and gives the value of every net.
 */
export function makeSimulator(
  design: Design,
  factory: Factory,
): (inputs: ArrayLike<number>) => Uint8Array {
  const ports = design.ports.filter(({ direction }) => direction === "in");
  const steps = logicOrder(design, factory).gates.flatMap((id) => {
    const { cell, pins } = design.gates[id];
    const { inputs, outputs } = factory.cells[cell];
    const reads = inputs.map((pin) => pins[pin]);
    return Object.entries(outputs).map(([pin, table]) => ({ reads, table, writes: pins[pin] }));
  });

  return (inputs) => {
    if (inputs.length !== ports.length) {
      throw new RangeError(
        `${design.name} has ${ports.length} input ports, but got ${inputs.length} values.`,
      );
    }
    const values = new Uint8Array(design.nets.length);
    ports.forEach(({ net }, i) => {
      if (inputs[i] !== 0 && inputs[i] !== 1) {
        throw new RangeError(`Input values must be 0 or 1, but one is ${inputs[i]}.`);
      }
      values[net] = inputs[i];
    });
    for (const { reads, table, writes } of steps) {
      let row = 0;
      for (const net of reads) row = 2 * row + values[net];
      values[writes] = table[row];
    }
    return values;
  };
}

export interface SignalChange {
  readonly net: NetId;
  /** Its new value, 0 or 1. */
  readonly value: number;
  readonly level: number;
}

/**
 * Applies some sets of input values one after another. For each set, it lists the nets whose value
 * changes, in the order in which a change spreads: by logic level, then by ID. At first no net has a
 * value, so the first set changes all of them.
 */
export function signalChanges(
  design: Design,
  factory: Factory,
  sets: readonly (readonly number[])[],
): SignalChange[][] {
  const simulate = makeSimulator(design, factory);
  const { levels } = logicOrder(design, factory);
  const order = design.nets.map(({ id }) => id).sort((a, b) => levels[a] - levels[b] || a - b);
  let before: Uint8Array | undefined;
  return sets.map((inputs) => {
    const values = simulate(inputs);
    const changed = order.filter((net) => values[net] !== before?.[net]);
    before = values;
    return changed.map((net) => ({ net, value: values[net], level: levels[net] }));
  });
}

/**
 * Turns numbers into one bit for each input port. With { a: 5 }, port a0 gets the lowest bit of 5, a1 the
 * next one, and so on. A port without a digit at its end, such as cin, takes a number of its own.
 */
export function inputBits(design: Design, numbers: Readonly<Record<string, number>>): number[] {
  const left = new Map(Object.entries(numbers));
  const bits = design.ports
    .filter(({ direction }) => direction === "in")
    .map(({ name }) => {
      const [, group, place] = /^(.*?)(\d*)$/.exec(name)!;
      const number = left.get(group);
      if (number === undefined) throw new RangeError(`There is no number for input port ${name}.`);
      const worth = 1 << Number(place); // 1, 2, 4, 8 and so on
      return { group, worth, bit: Math.floor(number / worth) % 2 };
    });
  // Whatever the ports cannot hold would be lost silently, such as the 1 of 16 in four bits.
  for (const [group, number] of left) {
    const own = bits.filter((entry) => entry.group === group);
    const held = own.reduce((sum, { bit, worth }) => sum + bit * worth, 0);
    if (held !== number) throw new RangeError(`The input ports cannot hold ${group} = ${number}.`);
  }
  return bits.map(({ bit }) => bit);
}

/** The value of a pin that no wire reaches. A real one could read 0 or 1, and nobody can tell which. */
export const UNKNOWN = 2;

/**
 * Like the simulator above, but some pins and ports are cut off from their nets. A gate still gives 0 or
 * 1 if its output is the same whatever its unknown inputs are. Otherwise its output is unknown too.
 */
export function simulateWithCuts(
  design: Design,
  factory: Factory,
  inputs: readonly number[],
  cutOff: readonly (PinRef | PortRef)[],
): { nets: Uint8Array; ports: Record<string, number> } {
  const cuts = new Set(cutOff.map((ref) => ("port" in ref ? ref.port : `${ref.gate} ${ref.pin}`)));
  const nets = new Uint8Array(design.nets.length).fill(UNKNOWN);
  design.ports
    .filter(({ direction }) => direction === "in")
    .forEach(({ net }, i) => {
      nets[net] = inputs[i];
    });
  for (const id of logicOrder(design, factory).gates) {
    const { cell, pins } = design.gates[id];
    const kind = factory.cells[cell];
    // The rows of the truth table that are still possible.
    let rows = [0];
    for (const pin of kind.inputs) {
      const value = cuts.has(`${id} ${pin}`) ? UNKNOWN : nets[pins[pin]];
      const possible = value === UNKNOWN ? [0, 1] : [value];
      rows = rows.flatMap((row) => possible.map((bit) => 2 * row + bit));
    }
    for (const [pin, table] of Object.entries(kind.outputs)) {
      const [first, ...others] = rows.map((row) => table[row]);
      nets[pins[pin]] = others.every((value) => value === first) ? first : UNKNOWN;
    }
  }
  const outputs = design.ports.filter(({ direction }) => direction === "out");
  const ports = Object.fromEntries(
    outputs.map(({ name, net }) => [name, cuts.has(name) ? UNKNOWN : nets[net]]),
  );
  return { nets, ports };
}
