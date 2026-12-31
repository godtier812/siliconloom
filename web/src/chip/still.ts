/**
 * Draws a finished chip as an SVG picture, in the look of the studio. It is made when the site is built, so
 * it shows without any script. Its numbers are in steps of 10 nanometers, from the upper left corner of
 * the chip. The colors and widths are in still.css.
 */
import type {
  ChipResult,
  Design,
  GateId,
  Layout,
  MetalLayer,
  Moment,
  NetId,
  Nm,
  Point,
} from "@siliconloom/engine";
import { factory } from "./factory.ts";
import { boxOf, cornerOf, endPlace, endsOf, positionsOf } from "./places.ts";
import { LAYERS } from "./run.ts";

const UNIT: Nm = 10;
/** Room around the chip for the names of the ports. */
const MARGIN = 215;
const BORDER = 45;
const TICK = 40;

const RAIL = factory.rails[0].y2 / UNIT;
const HEIGHT = factory.site.height / UNIT;

const x = (nm: Nm) => nm / UNIT;

/**
 * `id` goes in front of all names inside the picture, so that a page can hold several pictures. `layers` leaves out
 * the metal above that many layers.
 */
export function stillOf(
  { layout }: ChipResult,
  id: string,
  label: string,
  layers: number = LAYERS.length,
): string {
  const metal = LAYERS.slice(0, layers).map((layer) => ({ layer, ...metalOn(layout, layer) }));
  const use = (name: string, looks: readonly string[]) =>
    looks.map((look) => `<use href="#${id}-${name}" class="${look}"/>`).join("");
  const shapes = metal.flatMap(({ layer, wires, knots }) => [
    `<path id="${id}-${layer}" d="${wires}"/>`,
    `<path id="${id}-${layer}-knots" d="${knots}"/>`,
  ]);
  // Layer by layer from below, so that higher threads pass over lower ones.
  const threads = metal.map(
    ({ layer }) =>
      `<g class="${layer}">${use(layer, ["edge", "thread", "twist"])}${use(`${layer}-knots`, ["knot-edge", "knot", "knot-core"])}</g>`,
  );
  return frame(layout, layout.gates, id, label, shapes, threads);
}

/** The metal of a layer as two paths: its wires, and the knots that hold it to the layer below. */
function metalOn(
  { floorplan, routes }: Layout,
  layer: MetalLayer,
  hasNet: (net: number) => boolean = () => true,
): { wires: string; knots: string } {
  const height = floorplan.core.y2 / UNIT;
  const y = (nm: Nm) => height - nm / UNIT;
  const own = routes.filter((_, net) => hasNet(net));
  const wires = own
    .flatMap((route) => route.wires)
    .filter((wire) => wire.layer === layer)
    .map(({ from, to }) => {
      const by = from.y === to.y ? `h${x(to.x) - x(from.x)}` : `v${y(to.y) - y(from.y)}`;
      return `M${x(from.x)} ${y(from.y)}${by}`;
    });
  const lower = layer === "met1" ? "li1" : LAYERS[LAYERS.indexOf(layer) - 1];
  const knots = own
    .flatMap((route) => route.vias)
    .filter((via) => via.lower === lower)
    .map(({ at }) => `M${x(at.x)} ${y(at.y)}h0`);
  return { wires: wires.join(""), knots: knots.join("") };
}

/** Several chips in rows, so small that only their gates and wires show. */
export function wallPicture(
  chips: readonly ChipResult[],
  perRow: number,
  id: string,
  label: string,
): string {
  const { x2, y2 } = chips[0].layout.floorplan.core;
  const [wide, high] = [1.12 * x(x2), 1.12 * x(y2)];
  const rows = Math.ceil(chips.length / perRow);
  const size = `${Math.round(perRow * wide - 0.12 * x(x2))} ${Math.round(rows * high - 0.12 * x(y2))}`;
  const all = chips.map(({ layout }, i) => {
    const place = [(i % perRow) * wide, Math.floor(i / perRow) * high].map(Math.round);
    const top = layout.floorplan.core.y2 / UNIT;
    const patches = layout.gates.map(({ cell, x: left, y: bottom }) => {
      const { width } = factory.cells[cell];
      return `M${x(left)} ${top - x(bottom) - RAIL}h${x(width) - 10}v${2 * RAIL - HEIGHT}h${10 - x(width)}z`;
    });
    const threads = LAYERS.map(
      (layer) => `<path class="${layer} thin" d="${metalOn(layout, layer).wires}"/>`,
    );
    return [
      `<g transform="translate(${place.join()})">`,
      `<rect class="ground" width="${x(x2)}" height="${x(y2)}"/>`,
      `<path class="still-patch" d="${patches.join("")}"/>${threads.join("")}</g>`,
    ].join("");
  });
  return `<svg class="still" id="${id}" role="img" aria-label="${escaped(label)}" viewBox="0 0 ${size}">${all.join("")}</svg>`;
}

/** All gates of a design in a pile, before anybody has decided where they go. */
export function pilePicture({ gates }: Design, id: string, label: string): string {
  const [perRow, gap] = [4, 40];
  const wide = Math.max(...gates.map(({ cell }) => factory.cells[cell].width)) / UNIT;
  const rows = Math.ceil(gates.length / perRow);
  const kinds = [...new Set(gates.map(({ cell }) => cell))].sort();
  const [width, height] = [perRow * (wide + gap), rows * HEIGHT];
  return [
    `<svg class="still" role="img" aria-label="${escaped(label)}" viewBox="${-gap} ${-gap}`,
    ` ${width + gap} ${height + 2 * gap}"><defs>`,
    ...kinds.map((cell) => patch(`${id}-${cell}`, cell)),
    "</defs>",
    ...gates.map(({ cell }, i) => {
      const [left, top] = [(i % perRow) * (wide + gap), Math.floor(i / perRow) * HEIGHT];
      return `<use href="#${id}-${cell}" x="${left}" y="${top}"/>`;
    }),
    "</svg>",
  ].join("");
}

/** The empty chip: its rows and its ports. */
export const emptyPicture = (layout: Layout, id: string, label: string): string =>
  frame(layout, [], id, label, [], []);

/** What the check has looked at: the metal alone, and every pin that it reaches. */
export function checkedPicture({ layout, checks }: ChipResult, id: string, label: string): string {
  if (checks.some(({ status }) => status === "failed")) {
    throw new Error("The check has found a fault, so this chip cannot be shown as checked.");
  }
  const metal = LAYERS.map((layer) => metalOn(layout, layer));
  const pins = metal[0].knots;
  return frame(
    layout,
    [],
    id,
    label,
    [],
    [
      `<path class="plain" d="${metal.map(({ wires }) => wires).join("")}"/>`,
      `<path class="reached" d="${pins}"/><path class="inside" d="${pins}"/>`,
    ],
  );
}

/** The finished chip with signals. Nets at 1 are bright, and all others dark. */
export function signalPicture(
  layout: Layout,
  value: ArrayLike<number>,
  id: string,
  label: string,
): string {
  const threads = LAYERS.map((layer) => {
    const [zero, one] = [0, 1].map((bit) => metalOn(layout, layer, (net) => value[net] === bit));
    return [
      `<g class="${layer}"><path class="edge" d="${zero.wires}${one.wires}"/>`,
      `<path class="thread zero" d="${zero.wires}"/><path class="thread one" d="${one.wires}"/>`,
      `<path class="core" d="${one.wires}"/>`,
      `<path class="knot zero" d="${zero.knots}"/><path class="knot" d="${one.knots}"/></g>`,
    ].join("");
  });
  return frame(layout, layout.gates, id, label, [], threads);
}

/** One net at some moment: its ends, the box around them, and the half of the box's edge that counts. */
export function boxPicture(
  layout: Layout,
  now: Moment,
  net: NetId,
  id: string,
  label: string,
): string {
  const height = layout.floorplan.core.y2 / UNIT;
  const y = (nm: Nm) => height - nm / UNIT;
  const { x1, y1, x2, y2 } = boxOf(layout, now, net);
  const [wide, high] = [x(x2 - x1), x(y2 - y1)];
  const { driver, sinks } = layout.design.nets[net];
  const from = endPlace(layout, now, driver)!;
  const ends = sinks.map((sink) => endPlace(layout, now, sink)!);
  const threads = ends.map((to) => `M${x(from.x)} ${y(from.y)}L${x(to.x)} ${y(to.y)}`);
  const gates = layout.design.gates.map(({ cell }, i) => ({
    cell,
    ...cornerOf(layout, now, i as GateId),
  }));
  return frame(
    layout,
    gates,
    id,
    label,
    [],
    [
      `<path class="loose" d="${threads.join("")}"/>`,
      `<rect class="box" x="${x(x1)}" y="${y(y2)}" width="${wide}" height="${high}"/>`,
      `<path class="half" d="M${x(x1)} ${y(y1)}v${-high}h${wide}"/>`,
      ...[from, ...ends].map((at) => `<circle cx="${x(at.x)}" cy="${y(at.y)}" r="22"/>`),
    ],
  );
}

/** The gates at some moment before any wire exists. Loose threads join the ones that belong together. */
export function threadPicture(
  layout: Layout,
  now: Moment,
  id: string,
  label: string,
  marked: readonly GateId[] = [],
): string {
  const height = layout.floorplan.core.y2 / UNIT;
  const at = (point: Point) => `${x(point.x)} ${height - point.y / UNIT}`;
  const positions = positionsOf(layout, now);
  const ends = layout.design.nets.map((net) => endsOf(layout, positions, net.id));
  const threads = ends.flatMap(([from, ...to]) => to.map((end) => `M${at(from)}L${at(end)}`));
  const dots = ends.flat().map((end) => `M${at(end)}h0`);
  const gates = layout.design.gates.map((gate) => ({
    cell: gate.cell,
    ...cornerOf(layout, now, gate.id),
  }));
  const marks = marked.map((gate) => {
    const { cell, x: left, y: bottom } = gates[gate];
    const wide = factory.cells[cell].width / UNIT - 10;
    const top = height - bottom / UNIT - HEIGHT + RAIL + 5;
    return `<rect class="marked" x="${x(left) + 5}" y="${top}" width="${wide}" height="${HEIGHT - 2 * RAIL - 10}" rx="16"/>`;
  });
  return frame(
    layout,
    gates,
    id,
    label,
    [],
    [
      ...marks,
      `<path class="loose" d="${threads.join("")}"/>`,
      `<path class="ends" d="${dots.join("")}"/>`,
    ],
  );
}

/** How the wire estimate falls while the chip cools down: one point for each temperature, from hot to cold. */
export function coolingPicture(
  coolings: readonly { readonly estimate: Nm }[],
  label: string,
): string {
  const [width, height] = [400, 220];
  const most = Math.max(...coolings.map(({ estimate }) => estimate));
  const points = coolings.map(({ estimate }, i) => {
    const across = (width * i) / (coolings.length - 1);
    return `${across.toFixed(1)} ${(height * (1 - estimate / most)).toFixed(1)}`;
  });
  return [
    `<svg class="still cooling" role="img" aria-label="${escaped(label)}"`,
    ` viewBox="-8 -8 ${width + 16} ${height + 46}">`,
    `<path class="area" d="M0 ${height}L${points.join("L")}L${width} ${height}z"/>`,
    `<path class="line" d="M${points.join("L")}"/>`,
    `<text x="0" y="${height + 28}">hot</text>`,
    `<text class="end" x="${width}" y="${height + 28}">cold</text></svg>`,
  ].join("");
}

/** The empty chip with its gates and the names of its ports. `onTop` lies above the gates. */
function frame(
  { design, floorplan }: Layout,
  gates: readonly (Point & { readonly cell: string })[],
  id: string,
  label: string,
  shapes: readonly string[],
  onTop: readonly string[],
): string {
  const [width, height] = [floorplan.core.x2 / UNIT, floorplan.core.y2 / UNIT];
  const y = (nm: Nm) => height - nm / UNIT;
  const kinds = [...new Set(design.gates.map(({ cell }) => cell))].sort();
  const rails = [0, ...floorplan.rows.map((row) => row.y + factory.site.height)].map(
    (at) => `M0 ${y(at) - RAIL}h${width}v${2 * RAIL}h-${width}z`,
  );
  const ports = floorplan.ports.map(({ port, at }) => {
    const isTop = at.y > floorplan.core.y2 / 2;
    const tick = isTop
      ? `M${x(at.x)} ${-BORDER}v${-TICK}`
      : `M${x(at.x)} ${height + BORDER}v${TICK}`;
    const line = isTop ? -BORDER - TICK - 20 : height + BORDER + TICK + 110;
    return { tick, name: `<text x="${x(at.x)}" y="${line}">${port}</text>` };
  });
  return [
    `<svg class="still" role="img" aria-label="${escaped(label)}"`,
    ` viewBox="${-MARGIN} ${-MARGIN} ${width + 2 * MARGIN} ${height + 2 * MARGIN}"><defs>`,
    ...kinds.map((cell) => patch(`${id}-${cell}`, cell)),
    ...shapes,
    `</defs><rect class="ground" x="${-BORDER}" y="${-BORDER}"`,
    ` width="${width + 2 * BORDER}" height="${height + 2 * BORDER}"/>`,
    `<path class="rail" d="${rails.join("")}"/>`,
    ...gates.map(
      ({ cell, x: left, y: bottom }) =>
        `<use href="#${id}-${cell}" x="${x(left)}" y="${y(bottom) - HEIGHT}"/>`,
    ),
    ...onTop,
    `<path class="tick" d="${ports.map(({ tick }) => tick).join("")}"/>`,
    ...ports.map(({ name }) => name),
    "</svg>",
  ].join("");
}

/** One kind of gate. Each has its own weave, so that it can be told apart without its name. */
function patch(id: string, cell: string): string {
  const gap = 5;
  const [left, top] = [gap, RAIL + gap];
  const [width, height] = [factory.cells[cell].width / UNIT - 2 * gap, HEIGHT - 2 * top];
  const every = 16;
  const lines: string[] = [];
  if (cell === "and2_1") {
    for (let at = every / 2; at < height; at += every) lines.push(`M${left} ${top + at}h${width}`);
  } else if (cell === "or2_1") {
    for (let at = every / 2; at < width; at += every) lines.push(`M${left + at} ${top}v${height}`);
  } else {
    // Slanted lines, cut off where they leave the patch.
    for (let at = every - height; at < width; at += every) {
      const [from, to] = [Math.max(0, at), Math.min(width, at + height)];
      const [start, end] = [top + height - (from - at), top + height - (to - at)];
      lines.push(`M${left + from} ${start}L${left + to} ${end}`);
    }
  }
  const seam = 6;
  return [
    `<g id="${id}"><rect class="still-patch" x="${left}" y="${top}" width="${width}" height="${height}" rx="16"/>`,
    `<path class="still-weave" d="${lines.join("")}"/>`,
    `<rect class="still-seam" x="${left + seam}" y="${top + seam}" width="${width - 2 * seam}" height="${height - 2 * seam}" rx="12"/></g>`,
  ].join("");
}

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
