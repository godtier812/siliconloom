/** What happens inside the worker, without anything that only a worker has. */
import {
  buildChip,
  type ChipResult,
  type ErrorReport,
  inputBits,
  readDesign,
  readFactory,
  reportOf,
  type Stage,
} from "@siliconloom/engine";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import shown from "../../../designs/shown.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };

/** From the page to the worker. */
export interface BuildOrder {
  readonly seed: number;
}

/** From the worker to the page. */
export type BuildNews =
  | { readonly kind: "stage"; readonly stage: Stage; readonly milliseconds: number }
  | { readonly kind: "done"; readonly chip: ChipResult; readonly milliseconds: number }
  | { readonly kind: "failed"; readonly report: ErrorReport };

export interface Surroundings {
  /** The time in milliseconds. The engine has no clock, so the times are taken here. */
  readonly clock: () => number;
  readonly tell: (news: BuildNews, transfer?: Transferable[]) => void;
  readonly build?: typeof buildChip;
}

export function runBuild({ seed }: BuildOrder, surroundings: Surroundings): void {
  const { clock, tell, build = buildChip } = surroundings;
  try {
    const design = readDesign(adder4, readFactory(sky130));
    const signals = shown.studio.inputs.map((numbers) => inputBits(design, numbers));
    const start = clock();
    let last = start;
    const onStage = (stage: Stage) => {
      const now = clock();
      tell({ kind: "stage", stage, milliseconds: now - last });
      last = now;
    };
    const chip = build({ design: adder4, factory: sky130, seed, record: true, signals, onStage });
    const { kinds, starts, values, snapshots } = chip.log!;
    // Handing the lists over is quicker than copying them, and nobody needs them here any more.
    const lists = [kinds, starts, values, snapshots].map((list) => list.buffer as ArrayBuffer);
    tell({ kind: "done", chip, milliseconds: clock() - start }, lists);
  } catch (error) {
    tell({ kind: "failed", report: reportOf(error) });
  }
}
