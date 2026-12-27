/** Tests the script that makes the factory data, with made-up files and without the network. */
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import data from "../../../pdk/sky130/sky130.json" with { type: "json" };
import {
  download,
  landings,
  makeFactory,
  parseLef,
  SOURCES,
  truthTable,
} from "../../../scripts/make-sky130.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

describe("downloading", () => {
  const website: Record<string, string> = { "a.lef": "SIZE 1 ;", "b.lef": "SIZE 2 ;" };
  const get = (path: string) => Promise.resolve(bytes(website[path]));

  test("files with the right hash are returned", async () => {
    const sources = { "a.lef": sha256("SIZE 1 ;"), "b.lef": sha256("SIZE 2 ;") };
    expect(await download(sources, get)).toEqual(website);
  });

  test("a changed file is refused", async () => {
    const sources = { "a.lef": sha256("SIZE 1 ;"), "b.lef": sha256("SIZE 3 ;") };
    await expect(download(sources, get)).rejects.toThrow(/b\.lef has changed/);
  });

  test("the saved data comes from exactly the files that the script asks for", () => {
    expect(Object.keys(SOURCES)).toHaveLength(8);
    expect(data.files).toEqual(SOURCES);
  });
});

describe("reading the shape files", () => {
  test("blocks, statements over several lines and comments", () => {
    const text = `
      # a comment ; with a semicolon
      UNITS
        DATABASE MICRONS 1000 ;
      END UNITS
      LAYER met1
        PITCH 0.34 ; # another one
        SPACINGTABLE
          WIDTH 0 0.14
          WIDTH 3 0.28 ;
      END met1
      VIA M1M2 DEFAULT
        LAYER met1 ;
        RECT -0.1 -0.2 0.1 0.2 ;
      END M1M2
      END LIBRARY`;
    expect(parseLef(text)).toEqual([
      { kind: "UNITS", name: "", statements: [["DATABASE", "MICRONS", "1000"]], blocks: [] },
      {
        kind: "LAYER",
        name: "met1",
        statements: [
          ["PITCH", "0.34"],
          ["SPACINGTABLE", "WIDTH", "0", "0.14", "WIDTH", "3", "0.28"],
        ],
        blocks: [],
      },
      {
        kind: "VIA",
        name: "M1M2",
        statements: [
          ["LAYER", "met1"],
          ["RECT", "-0.1", "-0.2", "0.1", "0.2"],
        ],
        blocks: [],
      },
    ]);
  });

  test.each([
    ["a file that is cut off", "MACRO a\n  PIN A\n    DIRECTION INPUT ;\n  END A\n"],
    ["a file that ends inside a statement", "LAYER met1\n  PITCH 0.34\nEND met1\nEND LIBRARY"],
    ["a file with too many ends", "LAYER met1\nEND met1\nEND LIBRARY\nEND LIBRARY"],
  ])("%s is refused", (_name, text) => {
    expect(() => parseLef(text)).toThrow(/cut off or damaged/);
  });
});

describe("truth tables", () => {
  test.each([
    ["(A&B)", [0, 0, 0, 1]],
    ["(A) | (B)", [0, 1, 1, 1]],
    ["(A&!B) | (!A&B)", [0, 1, 1, 0]],
    ["!(A&B)", [1, 1, 1, 0]],
    ["!!A", [0, 0, 1, 1]],
  ])("%s", (text, table) => {
    expect(truthTable(text, ["A", "B"])).toEqual(table);
  });

  test("AND binds more tightly than OR, and the first input counts most", () => {
    // Rows: ABC = 000, 001, 010, 011, 100, 101, 110, 111
    expect(truthTable("A | B&C", ["A", "B", "C"])).toEqual([0, 0, 0, 1, 1, 1, 1, 1]);
    expect(truthTable("B&C | A", ["A", "B", "C"])).toEqual([0, 0, 0, 1, 1, 1, 1, 1]);
  });

  test.each(["A&", "(A&B", "A B", "A&D", "A^B", ""])("%j is refused", (text) => {
    expect(() => truthTable(text, ["A", "B"])).toThrow(/Cannot read the function/);
  });
});

describe("landing points", () => {
  const grid = { x: { first: 50, step: 100 }, y: { first: 50, step: 100 } };
  const contact = { width: 60, height: 60 };
  const cell = { width: 300, height: 200 };
  const find = (...metal: [number, number, number, number][]) =>
    landings(
      metal.map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })),
      contact,
      grid,
      cell,
    );

  test("a contact may reach to the edge of the metal, but not past it", () => {
    expect(find([20, 20, 80, 80])).toEqual([{ x: 50, y: 50 }]);
    expect(find([25, 20, 85, 80])).toEqual([]);
  });

  test("a contact may lie on two pieces of metal that touch", () => {
    expect(find([0, 0, 50, 100])).toEqual([]);
    expect(find([50, 0, 100, 100])).toEqual([]);
    expect(find([0, 0, 50, 100], [50, 0, 100, 100])).toEqual([{ x: 50, y: 50 }]);
  });

  test("a gap or a missing corner is found", () => {
    expect(find([0, 0, 45, 100], [50, 0, 100, 100])).toEqual([]);
    expect(find([0, 0, 50, 100], [50, 0, 100, 75])).toEqual([]);
  });

  test("points are listed column by column, from the lower left", () => {
    expect(find([0, 0, 300, 200]).map(({ x, y }) => [x, y])).toEqual([
      [50, 50],
      [50, 150],
      [150, 50],
      [150, 150],
      [250, 50],
      [250, 150],
    ]);
  });
});

describe("the whole conversion, with a made-up library", () => {
  const layer = (name: string, direction: string, pitch: string, offset: string) => `
    LAYER ${name}
      TYPE ROUTING ;
      DIRECTION ${direction} ;
      PITCH ${pitch} ;
      OFFSET ${offset} ;
      WIDTH 0.1 ;
      SPACINGTABLE
        PARALLELRUNLENGTH 0
        WIDTH 0 0.15
        WIDTH 3 0.4 ;
    END ${name}`;
  const via = (name: string, lower: string, cut: string, upper: string) => `
    VIA ${name} DEFAULT
      LAYER ${cut} ;
      RECT -0.05 -0.05 0.05 0.05 ;
      LAYER ${lower} ;
      RECT -0.05 -0.1 0.05 0.1 ;
      LAYER ${upper} ;
      RECT -0.1 -0.05 0.1 0.05 ;
    END ${name}`;
  const metal = `
MANUFACTURINGGRID 0.01 ;
    SITE unithd
      SIZE 0.4 BY 2.0 ;
    END unithd
    ${layer("li1", "VERTICAL", "0.4 0.2", "0.2 0.1")}
    ${layer("met1", "HORIZONTAL", "0.2", "0.1")}
    ${layer("met2", "VERTICAL", "0.4", "0.2")}
    ${layer("met3", "HORIZONTAL", "0.4", "0.2")}
    ${layer("met4", "VERTICAL", "1.2", "0.6")}
    ${via("L1M1_PR", "li1", "mcon", "met1")}
    ${via("M1M2_PR", "met1", "via", "met2")}
    ${via("M2M3_PR_R", "met2", "via2", "met3")}
    ${via("M3M4_PR", "met3", "via3", "met4")}
    END LIBRARY`;
  const pin = (name: string, direction: string, use: string, ports: string) => `
      PIN ${name}
        DIRECTION ${direction} ;
        USE ${use} ;
        ${ports}
      END ${name}`;
  const port = (name: string, ...rects: string[]) => `
        PORT
          LAYER ${name} ;
          ${rects.map((rect) => `RECT ${rect} ;`).join("\n          ")}
        END`;
  const gate = (cell: string) => `
    MACRO sky130_fd_sc_hd__${cell}
      SIZE 0.8 BY 2.0 ;
      ${pin("A", "INPUT", "SIGNAL", port("li1", "0.1 0.0 0.3 0.4"))}
      ${pin("B", "INPUT", "SIGNAL", port("li1", "0.1 1.0 0.3 1.2"))}
      ${pin("X", "OUTPUT", "SIGNAL", port("li1", "0.5 1.0 0.7 1.2"))}
      ${pin("GND", "INOUT", "GROUND", port("li1", "0.0 -0.1 0.8 0.1") + port("met1", "0.0 -0.2 0.8 0.2"))}
      OBS
        LAYER li1 ;
        RECT 0.4 0.4 0.5 0.5 ;
      END
    END sky130_fd_sc_hd__${cell}
    END LIBRARY`;
  const timing = (logic: string, direction = "input") =>
    JSON.stringify({
      "pin,A": { direction },
      "pin,B": { direction },
      "pin,X": { direction: "output", function: logic },
    });
  const files = (changes: Record<string, string> = {}) => {
    const all: Record<string, string> = { "tech/sky130_fd_sc_hd.tlef": metal };
    for (const [folder, logic] of Object.entries({ and2: "A&B", or2: "A|B", xor2: "!A" })) {
      all[`cells/${folder}/sky130_fd_sc_hd__${folder}_1.lef`] = gate(`${folder}_1`);
      all[`cells/${folder}/sky130_fd_sc_hd__${folder}_1__tt_025C_1v80.lib.json`] = timing(logic);
    }
    return { ...all, ...changes };
  };

  test("lengths, layers, vias, rails and gates arrive where they belong", () => {
    const factory = makeFactory(files());
    expect(factory.manufacturingGrid).toBe(10);
    expect(factory.site).toEqual({ width: 400, height: 2000 });
    expect(factory.grid).toEqual({ x: { first: 200, step: 400 }, y: { first: 100, step: 200 } });
    expect(factory.layers.met1).toEqual({
      direction: "horizontal",
      pitch: 200,
      offset: 100,
      lines: { first: 0, every: 1 },
      width: 100,
      spacing: 150,
    });
    // Offset 200 is halfway between the shared lines at 100 and 300, so the second one is the first.
    expect(factory.layers.met3.lines).toEqual({ first: 1, every: 2 });
    // Offset 600 lies exactly on the second shared line.
    expect(factory.layers.met4.lines).toEqual({ first: 1, every: 3 });
    expect(factory.vias[2]).toEqual({
      name: "M2M3_PR_R",
      lower: "met2",
      upper: "met3",
      cut: { width: 100, height: 100 },
      lowerPad: { width: 100, height: 200 },
      upperPad: { width: 200, height: 100 },
    });
    expect(factory.rails).toEqual([{ pin: "GND", y1: -200, y2: 200 }]);
    expect(factory.cells["xor2_1"]).toEqual({
      name: "sky130_fd_sc_hd__xor2_1",
      width: 800,
      height: 2000,
      inputs: ["A", "B"],
      outputs: { X: [1, 1, 0, 0] },
      pins: {
        A: {
          metal: [{ x1: 100, y1: 0, x2: 300, y2: 400 }],
          landings: [
            { x: 200, y: 100 },
            { x: 200, y: 300 },
          ],
        },
        B: { metal: [{ x1: 100, y1: 1000, x2: 300, y2: 1200 }], landings: [{ x: 200, y: 1100 }] },
        X: { metal: [{ x1: 500, y1: 1000, x2: 700, y2: 1200 }], landings: [{ x: 600, y: 1100 }] },
      },
      power: { GND: [{ x1: 0, y1: -100, x2: 800, y2: 100 }] },
      inside: [{ x1: 400, y1: 400, x2: 500, y2: 500 }],
    });
  });

  const lef = "cells/or2/sky130_fd_sc_hd__or2_1.lef";
  const lib = "cells/or2/sky130_fd_sc_hd__or2_1__tt_025C_1v80.lib.json";
  test.each([
    [
      "the two files disagree about a pin",
      { [lib]: timing("A|B", "output") },
      /disagree about pin A/,
    ],
    [
      "a pin has metal on another layer",
      { [lef]: gate("or2_1").replace("LAYER li1", "LAYER met5") },
      /met5/,
    ],
    [
      "a rail is not as wide as the gate",
      { [lef]: gate("or2_1").replace("0.0 -0.2 0.8", "0.0 -0.2 0.7") },
      /rail/,
    ],
    [
      "a rail lies elsewhere in one gate",
      { [lef]: gate("or2_1").replace("0.8 0.2", "0.8 0.3") },
      /do not agree/,
    ],
    [
      "a length is no whole number of nm",
      { [lef]: gate("or2_1").replace("1.2", "1.2003") },
      /whole number/,
    ],
  ])("it stops if %s", (_name, change, message) => {
    expect(() => makeFactory(files(change))).toThrow(message);
  });
});
