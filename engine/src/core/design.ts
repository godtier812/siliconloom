/**
 * Reads a design and refuses every one that cannot be built: each pin needs a net, each net exactly one
 * driver and at least one reader, and no gate may feed itself, not even through others.
 */
import { EngineError } from "./errors.ts";
import { listOf, namesTo, oneOf, record, text } from "./read.ts";
import {
  type Design,
  type Factory,
  type GateId,
  gateId,
  type Net,
  netId,
  type PinRef,
  type PortRef,
} from "./types.ts";

/** A design as it stands in a file, where pins and ports name their nets. */
export interface DesignFile {
  readonly name: string;
  readonly ports: readonly {
    readonly name: string;
    readonly direction: "in" | "out";
    readonly net: string;
  }[];
  readonly gates: readonly {
    readonly name: string;
    readonly cell: string;
    readonly pins: Readonly<Record<string, string>>;
  }[];
}

const designFile = record<DesignFile>({
  name: text,
  ports: listOf(record({ name: text, direction: oneOf("in", "out"), net: text })),
  gates: listOf(record({ name: text, cell: text, pins: namesTo(text) })),
});

export function readDesign(data: unknown, factory: Factory): Design {
  const file = designFile(data, "design");
  if (file.gates.length === 0) {
    throw new EngineError("no-gates", "The design has no gates, so there is nothing to build.");
  }
  refuseSameNames(file);
  for (const gate of file.gates) checkPins(gate, factory);

  // Nets are numbered by what drives them: first the input ports, then the outputs of the gates.
  const nets = new Map<string, Net & { sinks: (PinRef | PortRef)[] }>();
  const gateName = (at: PinRef) => `gate ${file.gates[at.gate].name}`;
  const drive = (name: string, driver: PinRef | PortRef) => {
    const other = nets.get(name);
    if (other !== undefined) {
      const both = [other.driver, driver].map((at) =>
        "port" in at ? `port ${at.port}` : gateName(at),
      );
      throw new EngineError("two-drivers", `Net ${name} has two drivers: ${both.join(" and ")}.`, {
        net: name,
      });
    }
    nets.set(name, { id: netId(nets.size), name, driver, sinks: [] });
  };
  const read = (name: string, reader: PinRef | PortRef) => {
    const net = nets.get(name);
    if (net === undefined) {
      const who =
        "port" in reader ? `port ${reader.port}` : `pin ${reader.pin} of ${gateName(reader)}`;
      throw new EngineError("no-driver", `Nothing drives net ${name}, which ${who} reads.`, {
        net: name,
      });
    }
    net.sinks.push(reader);
  };
  for (const port of file.ports) {
    if (port.direction === "in") drive(port.net, { port: port.name });
  }
  file.gates.forEach(({ cell, pins }, i) => {
    for (const pin of Object.keys(factory.cells[cell].outputs)) {
      drive(pins[pin], { gate: gateId(i), pin });
    }
  });
  file.gates.forEach(({ cell, pins }, i) => {
    for (const pin of factory.cells[cell].inputs) read(pins[pin], { gate: gateId(i), pin });
  });
  for (const port of file.ports) {
    if (port.direction === "out") read(port.net, { port: port.name });
  }
  for (const { name, sinks } of nets.values()) {
    if (sinks.length === 0) {
      throw new EngineError("no-reader", `Nothing reads net ${name}.`, { net: name });
    }
  }

  const idOf = (name: string) => nets.get(name)!.id;
  const design: Design = {
    name: file.name,
    ports: file.ports.map(({ name, direction, net }) => ({ name, direction, net: idOf(net) })),
    gates: file.gates.map(({ name, cell, pins }, i) => ({
      id: gateId(i),
      name,
      cell,
      pins: Object.fromEntries(Object.entries(pins).map(([pin, net]) => [pin, idOf(net)])),
    })),
    nets: [...nets.values()],
  };
  logicOrder(design, factory); // stops if there is a loop
  return design;
}

function refuseSameNames({ ports, gates }: DesignFile): void {
  for (const [kind, all] of [["gate", gates] as const, ["port", ports] as const]) {
    const seen = new Set<string>();
    for (const { name } of all) {
      if (seen.has(name)) {
        throw new EngineError("same-name", `Two ${kind}s are called ${name}.`, { [kind]: name });
      }
      seen.add(name);
    }
  }
}

function checkPins({ name, cell, pins }: DesignFile["gates"][number], factory: Factory): void {
  // hasOwn, because a plain look-up would also find what every object inherits.
  if (!Object.hasOwn(factory.cells, cell)) {
    throw new EngineError(
      "unknown-cell",
      `Gate ${name} is of type ${cell}, which the factory data does not have.`,
      { gate: name },
    );
  }
  const known = factory.cells[cell].pins;
  for (const pin of Object.keys(pins)) {
    if (!Object.hasOwn(known, pin)) {
      throw new EngineError(
        "unknown-pin",
        `Gate ${name} is of type ${cell}, which has no pin ${pin}.`,
        {
          gate: name,
          pin,
        },
      );
    }
  }
  for (const pin of Object.keys(known)) {
    if (!Object.hasOwn(pins, pin)) {
      throw new EngineError("unconnected-pin", `Pin ${pin} of gate ${name} is not connected.`, {
        gate: name,
        pin,
      });
    }
  }
}

export interface LogicOrder {
  /** Every gate comes after all gates that it reads from. */
  readonly gates: readonly GateId[];
  /** For each net, how many gates in a row its value passes on the longest way from an input port. */
  readonly levels: Int32Array;
}

/** Sorts the gates by level, and gates on one level by ID. A loop has no such order and is refused. */
export function logicOrder(design: Design, factory: Factory): LogicOrder {
  const levels = new Int32Array(design.nets.length).fill(-1); // -1: not known yet
  for (const { direction, net } of design.ports) if (direction === "in") levels[net] = 0;

  const order: GateId[] = [];
  let waiting = design.gates;
  for (let level = 1; waiting.length > 0; level++) {
    const isReady = waiting.map(({ cell, pins }) =>
      factory.cells[cell].inputs.every((pin) => levels[pins[pin]] !== -1),
    );
    if (!isReady.includes(true)) throw loopError(design, factory, levels);
    for (const { id, cell, pins } of waiting.filter((_, i) => isReady[i])) {
      order.push(id);
      for (const pin of Object.keys(factory.cells[cell].outputs)) levels[pins[pin]] = level;
    }
    waiting = waiting.filter((_, i) => !isReady[i]);
  }
  return { gates: order, levels };
}

/** Finds one loop. Every gate without a level reads from another one like it, so walking back ends in one. */
function loopError(design: Design, factory: Factory, levels: Int32Array): EngineError {
  const before = (id: GateId): GateId => {
    const { cell, pins } = design.gates[id];
    const pin = factory.cells[cell].inputs.find((input) => levels[pins[input]] === -1)!;
    return (design.nets[pins[pin]].driver as PinRef).gate;
  };
  const waiting = design.nets.find((net) => levels[net.id] === -1)!;
  const path: GateId[] = [];
  let at = (waiting.driver as PinRef).gate;
  while (!path.includes(at)) {
    path.push(at);
    at = before(at);
  }
  const loop = path.slice(path.indexOf(at)).reverse(); // in the direction of the signals
  const first = loop.indexOf(gateId(Math.min(...loop)));
  const names = [...loop.slice(first), ...loop.slice(0, first)].map((id) => design.gates[id].name);
  return new EngineError(
    "loop",
    `These gates feed each other in a loop, so they have no settled value: ${names.join(", ")}.`,
    { gate: names[0] },
  );
}
