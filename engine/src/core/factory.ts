/** Reads the factory data and checks everything in it that the stages rely on. */
import {
  above0,
  listOf,
  namesTo,
  oneOf,
  type Reader,
  record,
  refuse,
  text,
  whole,
} from "./read.ts";
import type { Cell, Factory, LayerRules, Lines, Nm, Rect, Size, ViaRules } from "./types.ts";

export function readFactory(data: unknown): Factory {
  const { manufacturingGrid } = record({ manufacturingGrid: above0 })(data, "factory");
  const nm: Reader<Nm> = (value, where) =>
    whole(value, where) % manufacturingGrid === 0
      ? (value as Nm)
      : refuse(where, `a multiple of ${manufacturingGrid}`, value);

  const size = record<Size>({ width: nm, height: nm });
  const rect = record<Rect>({ x1: nm, y1: nm, x2: nm, y2: nm });
  const lines = record<Lines>({ first: nm, step: above0 });
  const layer = record<LayerRules>({
    direction: oneOf("horizontal", "vertical"),
    pitch: nm,
    offset: nm,
    lines: record({ first: whole, every: above0 }),
    width: nm,
    spacing: nm,
  });
  const via = record<ViaRules>({
    name: text,
    lower: oneOf("li1", "met1", "met2", "met3"),
    upper: oneOf("met1", "met2", "met3", "met4"),
    cut: size,
    lowerPad: size,
    upperPad: size,
  });
  const cell = record<Cell>({
    name: text,
    width: above0,
    height: above0,
    inputs: listOf(text),
    outputs: namesTo(listOf(oneOf(0, 1))),
    pins: namesTo(record({ metal: listOf(rect), landings: listOf(record({ x: nm, y: nm })) })),
    power: namesTo(listOf(rect)),
    inside: listOf(rect),
  });
  const factory = record<Factory>({
    manufacturingGrid: above0,
    site: record({ width: above0, height: above0 }),
    grid: record({ x: lines, y: lines }),
    layers: record({ met1: layer, met2: layer, met3: layer, met4: layer }),
    vias: listOf(via),
    rails: listOf(record({ pin: text, y1: nm, y2: nm })),
    cells: namesTo(cell),
  })(data, "factory");

  const steps = factory.vias.map(({ lower, upper }) => `${lower}-${upper}`).join(", ");
  if (steps !== "li1-met1, met1-met2, met2-met3, met3-met4") {
    refuse("factory.vias", "one via for each step from li1 up to met4", steps);
  }
  for (const [name, entry] of Object.entries(factory.cells)) {
    checkCell(entry, factory, `factory.cells.${name}`);
  }
  return factory;
}

function checkCell(cell: Cell, { site, grid }: Factory, where: string): void {
  if (cell.width % site.width !== 0)
    refuse(`${where}.width`, "a whole number of sites", cell.width);
  if (cell.height !== site.height) refuse(`${where}.height`, "one row", cell.height);

  const signals = [...cell.inputs, ...Object.keys(cell.outputs)].sort();
  const pins = Object.keys(cell.pins).sort();
  if (signals.join() !== pins.join()) refuse(`${where}.pins`, `exactly ${signals.join()}`, pins);
  for (const [name, table] of Object.entries(cell.outputs)) {
    const rows = 1 << cell.inputs.length;
    if (table.length !== rows) refuse(`${where}.outputs.${name}`, `${rows} values`, table);
  }
  for (const [name, { landings }] of Object.entries(cell.pins)) {
    const onGrid = landings.every(
      ({ x, y }) =>
        (x - grid.x.first) % grid.x.step === 0 && (y - grid.y.first) % grid.y.step === 0,
    );
    if (landings.length === 0 || !onGrid) {
      refuse(`${where}.pins.${name}.landings`, "at least one point, all on the grid", landings);
    }
  }
}
