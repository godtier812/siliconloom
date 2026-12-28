/**
 * Measures how much memory an event log takes and how fast it jumps, for several snapshot spacings.
 *
 * The recordings are made up, so that their length can be chosen freely: random gates move to random
 * places. Their sizes were assumed before the placer existed. One number pair (x, y) is kept per gate, and each event holds three numbers
 * (gate, x, y).
 */
import { Player, Recorder } from "../engine/src/core/eventlog.ts";
import { RandomStream } from "../engine/src/core/random.ts";

const SIZES = [
  { gates: 20, events: 25_000 },
  { gates: 320, events: 400_000 },
];
const SPACINGS = [16, 64, 256, 1024, 4096];
const JUMPS = 1000;

function record(gates: number, events: number, spacing: number) {
  const random = new RandomStream(1, "measure.log");
  const state = new Int32Array(2 * gates);
  const recorder = new Recorder({ spacing, state: () => state });
  for (let i = 0; i < events; i++) {
    const gate = random.below(gates);
    const x = random.below(100_000);
    const y = random.below(100_000);
    state[2 * gate] = x;
    state[2 * gate + 1] = y;
    recorder.add(0, [gate, x, y]);
  }
  return recorder.finish();
}

function timed(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

function median(times: number[]): number {
  return times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
}

for (const { gates, events } of SIZES) {
  console.log(`\n${gates} gates, ${events} events`);
  const rows = SPACINGS.map((spacing) => {
    const log = record(gates, events, spacing);
    const open = () =>
      new Player(log, (state, { values: [gate, x, y] }) => {
        state[2 * gate] = x;
        state[2 * gate + 1] = y;
      });
    const player = open();
    const random = new RandomStream(2, "measure.jump");
    const jump = (pick: () => number) => {
      const times = Array.from({ length: JUMPS }, () => {
        const time = pick();
        return timed(() => player.stateAt(time));
      });
      return median(times).toFixed(4);
    };
    const longest = () => random.below(Math.floor(events / spacing)) * spacing + spacing - 1;
    jump(longest); // a warm-up, so that Node has finished optimizing the code

    const eventBytes = log.kinds.byteLength + log.starts.byteLength + log.values.byteLength;
    const snapshotBytes = log.snapshots.byteLength;
    const megabytes = (bytes: number) => (bytes / 1e6).toFixed(3);
    return {
      spacing,
      "events (MB)": megabytes(eventBytes),
      "snapshots (MB)": megabytes(snapshotBytes),
      "total (MB)": megabytes(eventBytes + snapshotBytes),
      "typical jump (ms)": jump(() => random.below(events + 1)),
      "longest jump (ms)": jump(longest),
      "opening (ms)": median(Array.from({ length: 5 }, () => timed(open))).toFixed(1),
    };
  });
  console.table(rows);
}
