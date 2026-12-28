import { type ChipResult, EngineError, STAGES } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import { Builder, bugReport, type Built, type Failure } from "../src/chip/builder.ts";
import { type BuildNews, runBuild } from "../src/chip/run-build.ts";

/** Runs a build with a clock that moves on by 10 every time someone looks at it. */
function newsFrom(seed: number, build?: Parameters<typeof runBuild>[1]["build"]) {
  const news: BuildNews[] = [];
  const transferred: Transferable[] = [];
  let now = 0;
  runBuild(
    { seed },
    {
      clock: () => (now += 10),
      tell: (message, transfer = []) => {
        news.push(message);
        transferred.push(...transfer);
      },
      ...(build === undefined ? {} : { build }),
    },
  );
  return { news, transferred };
}

describe("what the worker does", () => {
  test("it reports every stage with its time, and then the recorded chip", () => {
    const { news, transferred } = newsFrom(1);
    const stages = news.filter((message) => message.kind === "stage");
    expect(stages).toEqual(STAGES.map((stage) => ({ kind: "stage", stage, milliseconds: 10 })));
    const last = news.at(-1)!;
    if (last.kind !== "done") throw new Error("There is no chip.");
    expect(last.milliseconds).toBe(10 * (STAGES.length + 1));
    const { log, checks } = last.chip;
    expect(checks.some(({ status }) => status === "failed")).toBe(false);
    // The large lists change hands instead of being copied.
    expect(transferred).toEqual(
      [log!.kinds, log!.starts, log!.values, log!.snapshots].map((l) => l.buffer),
    );
  });

  test("an error on purpose arrives with its code and place", () => {
    const { news } = newsFrom(1, () => {
      throw new EngineError("no-path", "Net a cannot reach port y.", { net: "a", port: "y" });
    });
    expect(news).toEqual([
      {
        kind: "failed",
        report: {
          code: "no-path",
          message: "Net a cannot reach port y.",
          place: { net: "a", port: "y" },
        },
      },
    ]);
  });
});

/** Stands in for a worker. The test decides what it says, and when. */
class FakeWorker {
  onmessage: ((event: { data: BuildNews }) => void) | null = null;
  onerror: ((event: { message?: string; preventDefault: () => void }) => void) | null = null;
  readonly orders: unknown[] = [];
  terminated = false;
  postMessage(order: unknown) {
    this.orders.push(order);
  }
  terminate() {
    this.terminated = true;
  }
  say(data: BuildNews) {
    this.onmessage?.({ data });
  }
}

describe("what the page sees", () => {
  function setUp() {
    const workers: FakeWorker[] = [];
    const heard: string[] = [];
    const results: { built?: Built; failure?: Failure } = {};
    const builder = new Builder(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const listener = {
      onStage: (stage: string) => heard.push(stage),
      onDone: (built: Built) => {
        heard.push(`done ${built.seed}`);
        results.built = built;
      },
      onFailed: (failure: Failure) => {
        heard.push(`failed ${failure.seed} at ${failure.stage}`);
        results.failure = failure;
      },
    };
    return { workers, heard, results, builder, listener };
  }
  const chip = { hash: "abc" } as unknown as ChipResult;
  const stage = (name: (typeof STAGES)[number], milliseconds = 1): BuildNews => ({
    kind: "stage",
    stage: name,
    milliseconds,
  });

  test("stages, then the chip with the time of each stage", () => {
    const { workers, heard, results, builder, listener } = setUp();
    builder.build(7, listener);
    expect(workers[0].orders).toEqual([{ seed: 7 }]);
    workers[0].say(stage("read", 2));
    workers[0].say(stage("floorplan", 3));
    workers[0].say({ kind: "done", chip, milliseconds: 6 });
    expect(heard).toEqual(["read", "floorplan", "done 7"]);
    expect(results.built).toEqual({ seed: 7, chip, times: { read: 2, floorplan: 3 }, total: 6 });
  });

  test("a finished worker is used again", () => {
    const { workers, builder, listener } = setUp();
    builder.build(1, listener);
    workers[0].say({ kind: "done", chip, milliseconds: 1 });
    builder.build(2, listener);
    expect(workers).toHaveLength(1);
    expect(workers[0].orders).toEqual([{ seed: 1 }, { seed: 2 }]);
  });

  test("a new run cancels the old one, which is never heard of again", () => {
    const { workers, heard, builder, listener } = setUp();
    builder.build(1, listener);
    workers[0].say(stage("read"));
    builder.build(2, listener);
    expect(workers.map(({ terminated }) => terminated)).toEqual([true, false]);
    workers[0].say(stage("floorplan")); // was already on its way
    workers[0].say({ kind: "done", chip, milliseconds: 1 });
    workers[0].onerror?.({ message: "late", preventDefault: () => undefined });
    workers[1].say({ kind: "done", chip, milliseconds: 1 });
    expect(heard).toEqual(["read", "done 2"]);
  });

  test("a crash is reported with the stage that was running, and the next run gets a new worker", () => {
    const { workers, heard, results, builder, listener } = setUp();
    builder.build(5, listener);
    for (const name of ["read", "floorplan", "place"] as const) workers[0].say(stage(name));
    let silenced = false;
    workers[0].onerror?.({ message: "out of memory", preventDefault: () => (silenced = true) });
    expect(heard.at(-1)).toBe("failed 5 at route");
    expect(results.failure!.report).toEqual({
      code: "engine-mistake",
      message: "The engine stopped: out of memory",
    });
    expect(silenced).toBe(true); // the page shows it, so the browser need not
    builder.build(6, listener);
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
  });

  test("a worker that cannot even start fails while reading", () => {
    const { workers, heard, results, builder, listener } = setUp();
    builder.build(5, listener);
    workers[0].onerror?.({ preventDefault: () => undefined });
    expect(heard).toEqual(["failed 5 at read"]);
    expect(results.failure!.report.message).toBe("The engine stopped: it could not start");
  });

  test("an error that the engine raised keeps its report", () => {
    const { workers, results, builder, listener } = setUp();
    builder.build(5, listener);
    workers[0].say(stage("read"));
    workers[0].say(stage("floorplan"));
    const report = { code: "no-room", message: "Gate g needs 5 sites." } as const;
    workers[0].say({ kind: "failed", report });
    expect(results.failure).toEqual({ seed: 5, stage: "place", report });
  });

  test("the bug report holds what is needed to repeat the failure, and nothing about the visitor", () => {
    const report = { code: "no-path", message: "Net a cannot reach port y." } as const;
    const text = bugReport({ seed: 5, stage: "route", report }, "Browser 1.0");
    expect(text.split("\n")).toEqual([
      "SiliconLoom bug report",
      "Design: adder4",
      "Seed: 5",
      "Stage: route",
      "Error: no-path. Net a cannot reach port y.",
      "Browser: Browser 1.0",
    ]);
  });
});

test.skipIf(typeof Worker === "undefined")(
  "a real worker builds the same chip as the page itself would",
  async () => {
    const builder = new Builder();
    const built = await new Promise<Built>((resolve, reject) => {
      builder.build(1, {
        onStage: () => undefined,
        onDone: resolve,
        onFailed: (failure) => {
          reject(new Error(bugReport(failure, "")));
        },
      });
    });
    const { news } = newsFrom(1);
    const here = news.at(-1)!;
    if (here.kind !== "done") throw new Error("There is no chip.");
    expect(built.chip).toEqual(here.chip);
    expect(Object.keys(built.times)).toEqual([...STAGES]);
    expect(built.total).toBeGreaterThan(0);
  },
  20_000,
);
