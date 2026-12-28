import { expect, test } from "vitest";
import { EngineError, reportOf } from "../../src/core/errors.ts";

const error = new EngineError("unconnected-pin", "Pin B of gate g3 is not connected.", {
  gate: "g3",
  pin: "B",
});

test("an engine error has a code, a plain sentence and a place", () => {
  expect(error).toBeInstanceOf(Error);
  expect(`${error}`).toBe("EngineError: Pin B of gate g3 is not connected.");
  expect(reportOf(error)).toEqual({
    code: "unconnected-pin",
    message: "Pin B of gate g3 is not connected.",
    place: { gate: "g3", pin: "B" },
  });
});

test("if the place is not known, the report leaves it out", () => {
  const report = reportOf(new EngineError("loop", "These gates feed each other."));
  expect(Object.keys(report)).toEqual(["code", "message"]);
});

test("a report survives the way from a worker to the page, and the error itself does not", () => {
  expect(structuredClone(reportOf(error))).toEqual(reportOf(error));
  expect(structuredClone(error)).not.toHaveProperty("code");
});

test.each([
  ["another error", new TypeError("x is undefined"), /x is undefined/],
  ["something that is not an error", "out of paper", /out of paper/],
])("%s is reported as a mistake in the engine", (_name, thrown, message) => {
  const report = reportOf(thrown);
  expect(report.code).toBe("engine-mistake");
  expect(report.message).toMatch(message);
  expect(report.message).toMatch(/^The engine made a mistake: /);
});
