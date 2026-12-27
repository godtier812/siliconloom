/**
 * Works out what a design computes. Values are 0 or 1. Each gate is looked up once in its truth table,
 * after all gates that it reads from, so there are no delays and no brief wrong values as in a real chip.
 */
import { logicOrder } from "../core/design.ts";
import type { Design, Factory } from "../core/types.ts";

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
