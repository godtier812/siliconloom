import { describe, expect, test } from "vitest";
import data from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { readFactory } from "../../src/core/factory.ts";

type Data = typeof data;

/** The real data after `change` damaged a copy of it. */
function damaged(change: (copy: Data) => void): Data {
  const copy = structuredClone(data);
  change(copy);
  return copy;
}

test("the real data is accepted, and the notes for people are left out", () => {
  const factory = readFactory(data);
  expect(factory).not.toHaveProperty("about");
  expect(factory).not.toHaveProperty("files");
  expect(factory.cells["xor2_1"]).toEqual(data.cells.xor2_1);
});

describe("damaged data is refused, and the error names the spot", () => {
  const missing = (copy: object, name: string) => {
    Reflect.deleteProperty(copy, name);
  };
  test.each<[string, (copy: Data) => void, string]>([
    [
      "a missing number",
      (copy) => missing(copy.site, "width"),
      "factory.site.width should be a whole number, but it is missing.",
    ],
    [
      "a text where a number belongs",
      (copy) => Object.assign(copy.layers.met2, { pitch: "460" }),
      'factory.layers.met2.pitch should be a whole number, but it is "460".',
    ],
    [
      "a fraction of a nanometer",
      (copy) => (copy.cells.or2_1.pins.B.metal[0].x1 = 145.5),
      "factory.cells.or2_1.pins.B.metal[0].x1 should be a whole number, but it is 145.5.",
    ],
    [
      "a length that the factory cannot make",
      (copy) => (copy.layers.met1.width = 141),
      "factory.layers.met1.width should be a multiple of 5, but it is 141.",
    ],
    [
      "an unknown direction",
      (copy) => (copy.layers.met1.direction = "diagonal"),
      'factory.layers.met1.direction should be horizontal or vertical, but it is "diagonal".',
    ],
    [
      "a missing via",
      (copy) => copy.vias.pop(),
      'factory.vias should be one via for each step from li1 up to met4, but it is "li1-met1, met1-met2, met2-met3".',
    ],
    [
      "a gate between two sites",
      (copy) => (copy.cells.and2_1.width = 2305),
      "factory.cells.and2_1.width should be a whole number of sites, but it is 2305.",
    ],
    [
      "a gate that is not one row tall",
      (copy) => (copy.cells.and2_1.height = 5440),
      "factory.cells.and2_1.height should be one row, but it is 5440.",
    ],
    [
      "an input without a pin",
      (copy) => missing(copy.cells.and2_1.pins, "B"),
      'factory.cells.and2_1.pins should be exactly A,B,X, but it is ["A","X"].',
    ],
    [
      "a function with a missing case",
      (copy) => copy.cells.and2_1.outputs.X.pop(),
      "factory.cells.and2_1.outputs.X should be 4 values, but it is [0,0,0].",
    ],
    [
      "a pin that no contact can reach",
      (copy) => copy.cells.and2_1.pins.B.landings.pop(),
      "factory.cells.and2_1.pins.B.landings should be at least one point, all on the grid, but it is [].",
    ],
    [
      "a landing point off the grid",
      (copy) => (copy.cells.and2_1.pins.B.landings[0].x = 1155),
      'factory.cells.and2_1.pins.B.landings should be at least one point, all on the grid, but it is [{"x":1155,"y":1190}].',
    ],
  ])("%s", (_name, change, message) => {
    expect(() => readFactory(damaged(change))).toThrow(message);
  });

  test.each([[null], [undefined], [[]], ["factory"], [{}]])("%j instead of the data", (wrong) => {
    expect(() => readFactory(wrong)).toThrow(/^factory.* should be /);
  });
});
