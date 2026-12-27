import { applyToyEvent, runToy, TOY_RADIUS } from "@siliconloom/engine";

/** Plays every event from the start, without snapshots and without the engine's player. */
export function playedTo(seed: number, time: number): Int32Array {
  const { log } = runToy({ seed, record: true });
  const state = log!.snapshots.slice(0, log!.stateSize);
  for (let index = 0; index < time; index++) {
    const values = log!.values.slice(log!.starts[index], log!.starts[index + 1]);
    applyToyEvent(state, { index, kind: log!.kinds[index], values });
  }
  return state;
}

/** The dot that had its turn in step `time`. */
export function turnAt(seed: number, time: number): number {
  const log = runToy({ seed, record: true }).log!;
  return log.values[log.starts[time - 1]];
}

/** 0 for every dot that is far, 1 for near, 2 for close, 3 at the ring, without the page's code. */
export function groupsAt(seed: number, time: number): number[] {
  const { places } = runToy({ seed, record: false });
  const state = playedTo(seed, time);
  return Array.from({ length: state.length / 2 }, (_, dot) => {
    const [x, y] = [2 * dot, 2 * dot + 1];
    const percent = (100 * Math.hypot(state[x] - places[x], state[y] - places[y])) / TOY_RADIUS;
    return percent > 25 ? 0 : percent > 10 ? 1 : percent > 2 ? 2 : 3;
  });
}

/** How many dots are far, near, close and at the ring. */
export function countersAt(seed: number, time: number): number[] {
  const groups = groupsAt(seed, time);
  return [0, 1, 2, 3].map((group) => groups.filter((one) => one === group).length);
}
