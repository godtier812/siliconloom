/** The toy's hashes that every browser must match, for a few seeds and the largest one allowed. */
import { runToy } from "../../src/toy/settling-dots.ts";

const SEEDS = [1, 2, 3, 4, 5, Number.MAX_SAFE_INTEGER];

export interface ToyHashes {
  /** Of the final whole-number positions. */
  positions: string;
  /** Of every value from just before it was rounded. */
  exact: string;
}

export function toyResults(): Record<string, ToyHashes> {
  return Object.fromEntries(
    SEEDS.map((seed) => {
      const { positionsHash, exactHash } = runToy({ seed, record: false });
      return [`seed ${seed}`, { positions: positionsHash, exact: exactHash }];
    }),
  );
}
