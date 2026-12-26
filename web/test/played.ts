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

/** How many dots are far, near, close and at the ring, measured without the page's own code. */
export function countersAt(seed: number, time: number): number[] {
  const { places } = runToy({ seed, record: false });
  const state = playedTo(seed, time);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < state.length; i += 2) {
    const left = Math.hypot(state[i] - places[i], state[i + 1] - places[i + 1]);
    const percent = (100 * left) / TOY_RADIUS;
    counts[percent > 25 ? 0 : percent > 10 ? 1 : percent > 2 ? 2 : 3]++;
  }
  return counts;
}
