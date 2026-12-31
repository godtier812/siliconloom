/** Several workers that share a list of orders. Whoever is done gets the next one. */
import type { ErrorReport } from "@siliconloom/engine";
import type { SmallChip, WallNews, WallOrder } from "./small.ts";

export interface CrewListener {
  onChip(chip: SmallChip): void;
  /** All orders are done. */
  onDone(): void;
  /** One build has stopped. After that, nothing else comes. */
  onFailed(report: ErrorReport): void;
}

const startWorker = () =>
  new Worker(new URL("./wall.worker.ts", import.meta.url), { type: "module" });

export class Crew {
  readonly #size: number;
  readonly #start: () => Worker;
  #workers: Worker[] = [];

  constructor(size: number, start = startWorker) {
    this.#size = size;
    this.#start = start;
  }

  build(orders: readonly WallOrder[], listener: CrewListener): void {
    let next = 0;
    let done = 0;
    const fail = (report: ErrorReport) => {
      this.#stop();
      listener.onFailed(report);
    };
    const give = (worker: Worker) => {
      if (next < orders.length) worker.postMessage(orders[next++]);
    };
    for (let i = 0; i < Math.min(this.#size, orders.length); i++) {
      const worker = this.#start();
      this.#workers.push(worker);
      worker.onmessage = ({ data }: MessageEvent<WallNews>) => {
        if (data.kind === "failed") {
          fail(data.report);
          return;
        }
        give(worker);
        listener.onChip(data.chip);
        if (++done < orders.length) return;
        this.#stop();
        listener.onDone();
      };
      worker.onerror = (event) => {
        event.preventDefault();
        const why = event.message || "it could not start";
        fail({ code: "engine-mistake", message: `The engine stopped: ${why}` });
      };
      give(worker);
    }
  }

  #stop(): void {
    for (const worker of this.#workers) {
      worker.onmessage = worker.onerror = null; // late news must not reach the page
      worker.terminate();
    }
    this.#workers = [];
  }
}
