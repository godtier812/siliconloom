/**
 * Where things belong in the picture of the dots, worked out from the recording and the result. Only
 * the scale and the ring's center come from the page's own code.
 */
import { runToy, TOY_DOTS, TOY_RADIUS } from "@siliconloom/engine";
import { fit } from "../src/toy/draw.ts";
import { groupsAt, playedTo } from "./played.ts";

type Point = readonly [x: number, y: number];
export interface Shape {
  name: string;
  points: Point[];
  /** How far its color may reach from these points. */
  reach: number;
}

function line([ax, ay]: Point, [bx, by]: Point): Point[] {
  const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  return Array.from({ length: parts + 1 }, (_, i) => [
    ax + ((bx - ax) * i) / parts,
    ay + ((by - ay) * i) / parts,
  ]);
}

/** Every shape in a large picture after `time` steps, in the units of the layout. */
export function shapesAt(seed: number, time: number, width: number, height: number) {
  const { places } = runToy({ seed, record: false });
  const [start, state] = [playedTo(seed, 0), playedTo(seed, time)];
  const { scale, x, y } = fit(start, width, height, 12);
  const pointIn = (from: Int32Array, dot: number): Point => [
    x + scale * from[2 * dot],
    y + scale * from[2 * dot + 1],
  ];
  const dots = [...Array(TOY_DOTS).keys()];
  const centers = dots.map((dot) => pointIn(state, dot));

  const angle = (dot: number) => Math.atan2(places[2 * dot + 1], places[2 * dot]);
  const around = dots.toSorted((a, b) => angle(a) - angle(b) || a - b);
  const groups = groupsAt(seed, time);
  const pairs = around
    .map((dot, i) => [dot, around[(i + 1) % TOY_DOTS]])
    .filter((pair) => pair.every((dot) => groups[dot] >= 2)); // both close, or at the ring

  const shapes: Shape[] = [
    {
      name: "the ring",
      points: Array.from({ length: 3600 }, (_, i) => {
        const turn = (i * Math.PI) / 1800;
        const radius = scale * TOY_RADIUS;
        return [x + radius * Math.cos(turn), y + radius * Math.sin(turn)];
      }),
      reach: 3,
    },
    ...dots.map((dot) => ({ name: `dot ${dot + 1}`, points: [centers[dot]], reach: 14 })),
    ...dots.map((dot) => ({
      name: `the trail of dot ${dot + 1}`,
      points: line(pointIn(start, dot), centers[dot]),
      reach: 5,
    })),
    ...pairs.map(([a, b]) => ({
      name: `the pink thread from dot ${a + 1} to dot ${b + 1}`,
      points: line(centers[a], centers[b]),
      reach: 3,
    })),
  ];
  return { shapes, centers };
}
