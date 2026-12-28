/** The page's side of the worker: orders chips, and reports how it goes. */
import { type ChipResult, type ErrorReport, type Stage, STAGES } from "@siliconloom/engine";
import type { BuildNews } from "./run-build.ts";

export interface Built {
  readonly seed: number;
  readonly chip: ChipResult;
  /** How long each stage took on this device, in milliseconds. */
  readonly times: Readonly<Partial<Record<Stage, number>>>;
  readonly total: number;
}

export interface Failure {
  readonly seed: number;
  /** The stage that was running. */
  readonly stage: Stage;
  readonly report: ErrorReport;
}

export interface BuildListener {
  onStage(finished: Stage): void;
  onDone(built: Built): void;
  onFailed(failure: Failure): void;
}

const startWorker = () =>
  new Worker(new URL("./build.worker.ts", import.meta.url), { type: "module" });

export class Builder {
  readonly #start: () => Worker;
  #worker: Worker | undefined;
  #isBusy = false;

  constructor(start = startWorker) {
    this.#start = start;
  }

  /** Builds a chip. If another one is still being built, that one is given up. */
  build(seed: number, listener: BuildListener): void {
    if (this.#isBusy) this.#stop();
    const worker = (this.#worker ??= this.#start());
    this.#isBusy = true;
    const times: Partial<Record<Stage, number>> = {};
    const fail = (report: ErrorReport) => {
      this.#stop();
      const stage = STAGES[Object.keys(times).length] ?? STAGES.at(-1)!;
      listener.onFailed({ seed, stage, report });
    };
    worker.onmessage = ({ data }: MessageEvent<BuildNews>) => {
      if (data.kind === "stage") {
        times[data.stage] = data.milliseconds;
        listener.onStage(data.stage);
      } else if (data.kind === "done") {
        this.#isBusy = false;
        listener.onDone({ seed, chip: data.chip, times, total: data.milliseconds });
      } else {
        fail(data.report);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      const why = event.message || "it could not start";
      fail({ code: "engine-mistake", message: `The engine stopped: ${why}` });
    };
    worker.postMessage({ seed });
  }

  #stop(): void {
    if (this.#worker) {
      this.#worker.onmessage = this.#worker.onerror = null; // late news must not reach the page
      this.#worker.terminate();
    }
    this.#worker = undefined;
    this.#isBusy = false;
  }
}

/** A text that a visitor can copy. It holds what is needed to repeat the failure. */
export function bugReport({ seed, stage, report }: Failure, browser: string): string {
  return [
    "SiliconLoom bug report",
    "Design: adder4",
    `Seed: ${seed}`,
    `Stage: ${stage}`,
    `Error: ${report.code}. ${report.message}`,
    `Browser: ${browser}`,
  ].join("\n");
}
