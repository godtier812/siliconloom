/**
 * A chip with two gates, placed and wired by hand, so that the checker can be tested before any stage
 * places or wires a gate. It uses all four metal layers and both kinds of rows:
 *
 *   n = a AND b    gate "first",  in the upper row, which is flipped
 *   y = n OR b     gate "second", in the lower row
 */
import { readDesign } from "../../src/core/design.ts";
import {
  type Floorplan,
  gateId,
  type Layout,
  type NetRoute,
  netId,
  type Point,
  type Via,
  type Wire,
} from "../../src/core/types.ts";
import { factory } from "../samples.ts";

/** The point where vertical line i and horizontal line j cross, counted from the lower left. */
export const at = (i: number, j: number): Point => ({ x: 230 + 460 * i, y: 170 + 340 * j });

export const wire = (layer: Wire["layer"], from: Point, to: Point): Wire => ({ layer, from, to });
export const via = (lower: Via["lower"], i: number, j: number): Via => ({ lower, at: at(i, j) });

export const FIRST = gateId(0);
export const SECOND = gateId(1);
export const A = netId(0);
export const B = netId(1);
export const N = netId(2);
export const Y = netId(3);

const design = readDesign(
  {
    name: "tiny",
    ports: [
      { name: "a", direction: "in", net: "a" },
      { name: "b", direction: "in", net: "b" },
      { name: "y", direction: "out", net: "y" },
    ],
    gates: [
      { name: "first", cell: "and2_1", pins: { A: "a", B: "b", X: "n" } },
      { name: "second", cell: "or2_1", pins: { A: "n", B: "b", X: "y" } },
    ],
  },
  factory,
);

const floorplan: Floorplan = {
  core: { x1: 0, y1: 0, x2: 12 * 460, y2: 2 * 2720 },
  sitesPerRow: 12,
  rows: [
    { y: 0, flipped: false },
    { y: 2720, flipped: true },
  ],
  ports: [
    { port: "a", layer: "met2", at: at(4, 15) },
    { port: "b", layer: "met2", at: at(6, 15) },
    { port: "y", layer: "met2", at: at(5, 0) },
  ],
};

/**
 * Where contacts can go, worked out by hand from the landing points in the factory data:
 *
 *   first,  site 4, flipped:  A at (4, 11), (4, 12), (5, 12)   B at (6, 12)          X at (8, 9 to 14)
 *   second, site 1:           A at (3, 2), (3, 3)              B at (1, 2), (1, 3)   X at (5, 1 to 6)
 */
const routes: NetRoute[] = [
  {
    net: A,
    wires: [wire("met2", at(4, 15), at(4, 12))],
    vias: [via("met1", 4, 12), via("li1", 4, 12)],
  },
  {
    net: B,
    wires: [
      wire("met2", at(6, 15), at(6, 11)),
      wire("met3", at(6, 11), at(1, 11)),
      wire("met4", at(1, 11), at(1, 3)),
    ],
    vias: [
      via("li1", 6, 12),
      via("met1", 6, 12),
      via("met2", 6, 11),
      via("met3", 1, 11),
      via("met3", 1, 3),
      via("met2", 1, 3),
      via("met1", 1, 3),
      via("li1", 1, 3),
    ],
  },
  {
    net: N,
    wires: [wire("met2", at(8, 9), at(8, 2)), wire("met1", at(8, 2), at(3, 2))],
    vias: [via("li1", 8, 9), via("met1", 8, 9), via("met1", 8, 2), via("li1", 3, 2)],
  },
  {
    net: Y,
    wires: [wire("met2", at(5, 1), at(5, 0))],
    vias: [via("li1", 5, 1), via("met1", 5, 1)],
  },
];

export const tiny: Layout = {
  design,
  floorplan,
  gates: [
    { gate: FIRST, cell: "and2_1", x: 4 * 460, y: 2720, flipped: true },
    { gate: SECOND, cell: "or2_1", x: 460, y: 0, flipped: false },
  ],
  routes,
};

/** The same chip with another way for net b, which passes one grid step below the via of net a. */
export const closeVias: Layout = {
  ...tiny,
  routes: routes.map((route) =>
    route.net === B
      ? {
          net: B,
          wires: [
            wire("met2", at(6, 15), at(6, 11)),
            wire("met3", at(6, 11), at(4, 11)),
            wire("met2", at(4, 11), at(4, 3)),
            wire("met1", at(4, 3), at(1, 3)),
          ],
          vias: [
            via("li1", 6, 12),
            via("met1", 6, 12),
            via("met2", 6, 11),
            via("met2", 4, 11),
            via("met1", 4, 3),
            via("li1", 1, 3),
          ],
        }
      : route,
  ),
};
