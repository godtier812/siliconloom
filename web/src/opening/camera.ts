/**
 * Where the camera of the opening shot is at any time. It starts low over the chip, rises, and ends in a view
 * that shows the whole chip, for any shape of the picture. Lengths are in micrometers, and y points up.
 */
export type Vector = readonly [x: number, y: number, z: number];

export interface CameraView {
  readonly position: Vector;
  readonly target: Vector;
  /** The angle between the lower and the upper edge of the picture, in degrees. */
  readonly angle: number;
}

/** Free room around the finished chip, as a part of the picture. */
const MARGIN = 0.03;
/** From where the finished chip is seen, in degrees. */
export const REST = { turn: 27, tilt: 41, angle: 26 };
const START = { turn: 63, tilt: 16, angle: 40, distance: 44, target: [0.45, 0.05, 0.56] as Vector };
/** The camera begins to rise after this many seconds, and rests this long before the end. */
const WAITS = { first: 1, last: 1 };

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const add = (a: Vector, b: Vector, times = 1): Vector => [
  a[0] + times * b[0],
  a[1] + times * b[1],
  a[2] + times * b[2],
];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: number, b: number, share: number) => a + share * (b - a);

/** From the target toward the camera. Turning goes around the chip, and tilting goes up. */
function direction(turn: number, tilt: number): Vector {
  const [around, up] = [radians(turn), radians(tilt)];
  return [Math.cos(up) * Math.sin(around), Math.sin(up), Math.cos(up) * Math.cos(around)];
}

/** The camera's own directions: to the right, up and forward. */
function axes({ position, target }: CameraView): [right: Vector, up: Vector, forward: Vector] {
  const way = add(target, position, -1);
  const forward = way.map((part) => part / Math.hypot(...way)) as unknown as Vector;
  const flat = Math.hypot(forward[0], forward[2]);
  const right: Vector = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Vector = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return [right, up, forward];
}

/** Where a point lands in the picture, from -1 to 1 both ways, and how far away it is. */
export function project(view: CameraView, aspect: number, point: Vector): Vector {
  const [right, up, forward] = axes(view);
  const way = add(point, view.position, -1);
  const depth = dot(way, forward);
  const half = Math.tan(radians(view.angle) / 2) * depth;
  return [dot(way, right) / (half * aspect), dot(way, up) / half, depth];
}

/** The lowest and the highest value of some points in each direction. */
function boxAround(points: readonly Vector[]): [min: Vector, max: Vector] {
  const each = (pick: (...values: number[]) => number) =>
    [0, 1, 2].map((k) => pick(...points.map((point) => point[k]))) as unknown as Vector;
  return [each(Math.min), each(Math.max)];
}

/** The view that shows all of these points, as large as possible, from a given side. */
export function restView(
  corners: readonly Vector[],
  aspect: number,
  turn = REST.turn,
  tilt = REST.tilt,
): CameraView {
  const [min, max] = boxAround(corners);
  const toCamera = direction(turn, tilt);
  let target: Vector = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let distance = 3 * Math.hypot(...add(max, min, -1));
  const view = (): CameraView => ({
    position: add(target, toCamera, distance),
    target,
    angle: REST.angle,
  });
  // Each round moves the points closer to the middle and to the right size.
  for (let round = 0; round < 25; round++) {
    const now = view();
    const points = corners.map((corner) => project(now, aspect, corner));
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    const size = (values: number[]) => (Math.max(...values) - Math.min(...values)) / 2;
    const [right, up] = axes(now);
    const half = Math.tan(radians(REST.angle) / 2) * distance;
    target = add(target, right, middle(xs) * half * aspect);
    target = add(target, up, middle(ys) * half);
    distance *= Math.max(size(xs), size(ys)) / (1 - 2 * MARGIN);
  }
  return view();
}

/** The flight over a chip whose outermost points are `corners`. */
export function viewAt(
  time: number,
  duration: number,
  corners: readonly Vector[],
  aspect: number,
): CameraView {
  const rest = restView(corners, aspect);
  const [min, max] = boxAround(corners);
  const end = duration - WAITS.last;
  const share = Math.min(1, Math.max(0, (time - WAITS.first) / (end - WAITS.first)));
  // Starts and stops without a jolt.
  const rise = share * share * share * (share * (6 * share - 15) + 10);
  const around = Math.min(1, time / end);
  const turn = mix(START.turn, REST.turn, around * (2 - around));
  const tilt = mix(START.tilt, REST.tilt, rise);
  const far = Math.hypot(...add(rest.position, rest.target, -1));
  const distance = START.distance * (far / START.distance) ** rise;
  const start = min.map((low, k) => mix(low, max[k], START.target[k])) as unknown as Vector;
  const target = start.map((part, k) => mix(part, rest.target[k], rise)) as unknown as Vector;
  return {
    position: add(target, direction(turn, tilt), distance),
    target,
    angle: mix(START.angle, REST.angle, rise),
  };
}
