/**
 * Makes the factory data in pdk/sky130/: one small JSON file, and the license next to it.
 *
 *   pnpm pdk:make
 *
 * It downloads eight files of the official SKY130 gate library at one fixed commit, refuses any that
 * changed, and keeps only what this project uses. Every number in the result is read or worked out from
 * those files. The choices made here are which gates and which vias to use, and that wires on all
 * layers share one grid.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { format } from "prettier";
import { readFactory } from "../engine/src/core/factory.ts";
import type {
  Cell,
  Factory,
  LayerRules,
  Lines,
  MetalLayer,
  Point,
  Rail,
  Rect,
  Size,
  ViaRules,
} from "../engine/src/core/types.ts";

const LIBRARY = "sky130_fd_sc_hd";
const PROJECT = `google/skywater-pdk-libs-${LIBRARY}`;
const COMMIT = "ac7fb61f06e6470b94e8afdf7c25268f62fbd7b1";
const METAL_FILE = `tech/${LIBRARY}.tlef`;

/** The files with their SHA-256. */
export const SOURCES: Readonly<Record<string, string>> = {
  LICENSE: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
  [METAL_FILE]: "c8351e320a3d89640a1aae4cc0991d41646553362007fb45f40d3882d3b1688f",
  "cells/and2/sky130_fd_sc_hd__and2_1.lef":
    "4f82ff0260110fd38c0b5b0647a363cfcb38b564935360b5b670a5079a909847",
  "cells/or2/sky130_fd_sc_hd__or2_1.lef":
    "ede0c9485909035555186ff0821e85794c85147aaaac10f15d881d8ac3cdc910",
  "cells/xor2/sky130_fd_sc_hd__xor2_1.lef":
    "f5ba40b454992c3255b77052d3f819844ec4f1b12882c86a9ae5df03479a25dd",
  "cells/and2/sky130_fd_sc_hd__and2_1__tt_025C_1v80.lib.json":
    "1d05a8f751e2fb1030ac056989936f1c4b1e73c4cd7e43060433e64383773e03",
  "cells/or2/sky130_fd_sc_hd__or2_1__tt_025C_1v80.lib.json":
    "aa222387bc482e6f559e66d2fcf037b695a284fd82d24c93ee81f6bf88784b6d",
  "cells/xor2/sky130_fd_sc_hd__xor2_1__tt_025C_1v80.lib.json":
    "9f6bf47336f68a76abbc5297ab0a3988611727663ca9f4166ac250264729f09f",
};

/** The gates to keep: the folder in the library, and the name with its size. */
const CELLS = [
  { folder: "and2", cell: "and2_1" },
  { folder: "or2", cell: "or2_1" },
  { folder: "xor2", cell: "xor2_1" },
];

/**
 * One via for each step up. M2M3_PR_R is the official version with its met2 pad lying on its side. The
 * pad of the standard version is 370 nm tall. One grid step (340 nm) above the 320 nm pad of M1M2_PR,
 * the two would overlap by 5 nm.
 */
const VIAS = ["L1M1_PR", "M1M2_PR", "M2M3_PR_R", "M3M4_PR"];

type Texts = Readonly<Record<string, string>>;

/** Fetches every file with `get`, and refuses the whole set if one of them is not as expected. */
export async function download(
  sources: Texts,
  get: (path: string) => Promise<Uint8Array>,
): Promise<Record<string, string>> {
  const texts: Record<string, string> = {};
  for (const [path, expected] of Object.entries(sources)) {
    const bytes = await get(path);
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== expected) {
      throw new Error(`${path} has changed: its SHA-256 is ${actual} instead of ${expected}.`);
    }
    texts[path] = new TextDecoder().decode(bytes);
  }
  return texts;
}

// --- reading LEF, the text format for the shapes of gates and the rules for metal -----------------

interface Block {
  kind: string;
  name: string;
  /** The words of each statement, without the semicolon that ends it. */
  statements: string[][];
  blocks: Block[];
}

/** Which words open a block, depending on the block around it. "" is the file itself. */
const OPENS: Readonly<Record<string, readonly string[]>> = {
  "": ["UNITS", "PROPERTYDEFINITIONS", "SITE", "LAYER", "VIA", "VIARULE", "MACRO"],
  MACRO: ["PIN", "OBS"],
  PIN: ["PORT"],
};

/** The blocks of a LEF file. It relies on the layout of these files: at most one statement per line. */
export function parseLef(text: string): Block[] {
  const file: Block = { kind: "", name: "", statements: [], blocks: [] };
  const open = [file];
  let statement: string[] = [];
  for (const line of text.split("\n")) {
    const words = line
      .replace(/#.*/, "")
      .split(/\s+/)
      .filter((word) => word !== "");
    if (words.length === 0) continue;
    const inside = open.at(-1);
    if (inside === undefined)
      throw new Error("This LEF file is cut off or damaged: text follows its end.");
    if (statement.length === 0 && words[0] === "END") {
      open.pop();
    } else if (statement.length === 0 && OPENS[inside.kind]?.includes(words[0])) {
      const block: Block = { kind: words[0], name: words[1] ?? "", statements: [], blocks: [] };
      inside.blocks.push(block);
      open.push(block);
    } else {
      statement.push(...words);
      if (words.at(-1) === ";") {
        inside.statements.push(statement.slice(0, -1));
        statement = [];
      }
    }
  }
  if (open.length > 0) throw new Error("This LEF file is cut off or damaged: a block has no end.");
  return file.blocks;
}

function find(blocks: readonly Block[], kind: string, name: string): Block {
  const found = blocks.filter((block) => block.kind === kind && block.name === name);
  if (found.length !== 1)
    throw new Error(`Expected one ${kind} ${name}, but found ${found.length}.`);
  return found[0];
}

/** What follows `word` in the one statement that starts with it. */
function values(block: Block, word: string): string[] {
  const found = block.statements.filter((statement) => statement[0] === word);
  if (found.length !== 1) {
    throw new Error(
      `Expected one ${word} in ${block.kind} ${block.name}, but found ${found.length}.`,
    );
  }
  return found[0].slice(1);
}

/** The files give lengths in micrometers, such as "0.335". */
function nm(micrometers: string): number {
  const exact = Number(micrometers) * 1000;
  const whole = Math.round(exact);
  if (!(Math.abs(exact - whole) < 1e-6))
    throw new Error(`"${micrometers}" is not a whole number of nm.`);
  return whole;
}

function length(block: Block, word: string): number {
  return nm(values(block, word)[0]);
}

/** "SIZE 0.46 BY 2.72" */
function sizeOf(block: Block): Size {
  const [width, , height] = values(block, "SIZE");
  return { width: nm(width), height: nm(height) };
}

/** The rectangles of some blocks, by layer. Each block names a layer and then lists its shapes. */
function shapes(blocks: readonly Block[]): Record<string, Rect[]> {
  const found: Record<string, Rect[]> = {};
  for (const block of blocks) {
    let layer = "";
    for (const [word, ...rest] of block.statements) {
      if (word === "LAYER") {
        layer = rest[0];
      } else if (word === "RECT") {
        const [x1, y1, x2, y2] = rest.map(nm);
        (found[layer] ??= []).push({ x1, y1, x2, y2 });
      } else {
        throw new Error(`Cannot read the shape ${word} in ${block.kind} ${block.name}.`);
      }
    }
  }
  return found;
}

/** The rectangles on one layer, if there are none on any other. */
function onlyOn(layer: string, found: Record<string, Rect[]>, where: string): Rect[] {
  const others = Object.keys(found).filter((name) => name !== layer);
  if (others.length > 0) throw new Error(`Did not expect metal of ${where} on ${others.join()}.`);
  return found[layer] ?? [];
}

// --- working things out ---------------------------------------------------------------------------

/**
 * The value of a logic function for every combination of inputs, counting up from all zeros. The first
 * input counts most. In the text, ! means NOT, & means AND and | means OR, from strongest to weakest.
 */
export function truthTable(text: string, inputs: readonly string[]): number[] {
  const words = text.match(/\w+|\S/g) ?? [];
  const fail = (): never => {
    throw new Error(`Cannot read the function "${text}".`);
  };
  return Array.from({ length: 2 ** inputs.length }, (_, row) => {
    let at = 0;
    const single = (): boolean => {
      const word = words[at++];
      if (word === "!") return !single();
      if (word === "(") {
        const value = either();
        return words[at++] === ")" ? value : fail();
      }
      const input = inputs.indexOf(word);
      return input === -1 ? fail() : ((row >> (inputs.length - 1 - input)) & 1) === 1;
    };
    const chain = (sign: string, next: () => boolean): boolean => {
      const all = [next()];
      while (words[at] === sign) {
        at++;
        all.push(next());
      }
      return sign === "&" ? all.every(Boolean) : all.some(Boolean);
    };
    const both = () => chain("&", single);
    const either = () => chain("|", both);
    const value = either();
    return at === words.length ? Number(value) : fail();
  });
}

/** True if `inner` lies completely inside the union of `rects`. It may lie on several of them. */
function isCovered(inner: Rect, rects: readonly Rect[]): boolean {
  // Cut the rectangle at every edge of the others. Each piece is then all inside or all outside.
  const cuts = (low: number, high: number, edges: number[]) => [
    low,
    ...edges.filter((edge) => edge > low && edge < high).sort((a, b) => a - b),
    high,
  ];
  const xs = cuts(
    inner.x1,
    inner.x2,
    rects.flatMap(({ x1, x2 }) => [x1, x2]),
  );
  const ys = cuts(
    inner.y1,
    inner.y2,
    rects.flatMap(({ y1, y2 }) => [y1, y2]),
  );
  return xs
    .slice(1)
    .every((right, i) =>
      ys
        .slice(1)
        .every((top, j) =>
          rects.some((r) => r.x1 <= xs[i] && right <= r.x2 && r.y1 <= ys[j] && top <= r.y2),
        ),
    );
}

/** The points of the grid where a contact fits completely inside a pin's metal. */
export function landings(
  metal: readonly Rect[],
  contact: Size,
  grid: { x: Lines; y: Lines },
  cell: Size,
): Point[] {
  const found: Point[] = [];
  for (let x = grid.x.first; x < cell.width; x += grid.x.step) {
    for (let y = grid.y.first; y < cell.height; y += grid.y.step) {
      const [dx, dy] = [contact.width / 2, contact.height / 2];
      if (isCovered({ x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy }, metal))
        found.push({ x, y });
    }
  }
  return found;
}

// --- putting the factory data together ------------------------------------------------------------

/** li1 is the finest layer. Its lines, 460 nm apart across and 340 nm up, become the grid for all. */
function gridOf(metal: readonly Block[]): { x: Lines; y: Lines } {
  const li1 = find(metal, "LAYER", "li1");
  const [stepX, stepY] = values(li1, "PITCH").map(nm);
  const [firstX, firstY] = values(li1, "OFFSET").map(nm);
  return { x: { first: firstX, step: stepX }, y: { first: firstY, step: stepY } };
}

function layerOf(
  metal: readonly Block[],
  name: MetalLayer,
  grid: { x: Lines; y: Lines },
): LayerRules {
  const block = find(metal, "LAYER", name);
  const direction = values(block, "DIRECTION")[0] === "HORIZONTAL" ? "horizontal" : "vertical";
  const [pitch, offset] = [length(block, "PITCH"), length(block, "OFFSET")];
  const shared = direction === "horizontal" ? grid.y : grid.x;
  if (pitch % shared.step !== 0)
    throw new Error(`The lines of ${name} do not fit the shared grid.`);
  // On met3 and met4, the factory's lines run halfway between those of the shared grid. This project
  // moves them up to the next shared line, so that vias on all layers line up.
  const lines = {
    first: Math.ceil((offset - shared.first) / shared.step),
    every: pitch / shared.step,
  };
  // "SPACINGTABLE PARALLELRUNLENGTH 0 WIDTH 0 0.14 WIDTH 3 0.28": the gap for wires wider than 0 µm.
  const table = values(block, "SPACINGTABLE").join(" ");
  const spacing = /^PARALLELRUNLENGTH 0 WIDTH 0 (\S+)/.exec(table)?.[1];
  if (spacing === undefined) throw new Error(`Cannot read the spacing of ${name}.`);
  return { direction, pitch, offset, lines, width: length(block, "WIDTH"), spacing: nm(spacing) };
}

function viaOf(metal: readonly Block[], name: string): ViaRules {
  const found = shapes([find(metal, "VIA", name)]);
  const layers = ["li1", "met1", "met2", "met3", "met4"].filter((layer) => layer in found);
  const [cutLayer] = Object.keys(found).filter((layer) => !layers.includes(layer));
  const sizes = [cutLayer, ...layers].map((layer) => {
    const [{ x1, y1, x2, y2 }, ...more] = found[layer];
    if (more.length > 0 || x1 !== -x2 || y1 !== -y2) {
      throw new Error(`Expected one rectangle around the middle for ${layer} in via ${name}.`);
    }
    return { width: x2 - x1, height: y2 - y1 };
  });
  const [cut, lowerPad, upperPad] = sizes;
  const [lower, upper] = layers as [ViaRules["lower"], MetalLayer];
  return { name, lower, upper, cut, lowerPad, upperPad };
}

function cellOf(
  text: string,
  timing: string,
  short: string,
  contact: Size,
  grid: { x: Lines; y: Lines },
): { cell: Cell; rails: Rail[] } {
  const name = `${LIBRARY}__${short}`;
  const macro = find(parseLef(text), "MACRO", name);
  const size = sizeOf(macro);
  const library = JSON.parse(timing) as Record<string, { direction?: string; function?: string }>;

  const inputs: string[] = [];
  const outputs: Record<string, number[]> = {};
  const pins: Record<string, { metal: Rect[]; landings: Point[] }> = {};
  const power: Record<string, Rect[]> = {};
  const rails: Rail[] = [];
  for (const pin of macro.blocks.filter(({ kind }) => kind === "PIN")) {
    const where = `pin ${pin.name} of ${short}`;
    const { met1, ...others } = shapes(pin.blocks);
    const metal = onlyOn("li1", others, where);
    if (values(pin, "USE")[0] !== "SIGNAL") {
      const [rail, ...more] = met1 ?? [];
      if (rail === undefined || more.length > 0 || rail.x1 !== 0 || rail.x2 !== size.width) {
        throw new Error(`Expected one power rail as wide as the gate at ${where}.`);
      }
      power[pin.name] = metal;
      rails.push({ pin: pin.name, y1: rail.y1, y2: rail.y2 });
      continue;
    }
    if (met1 !== undefined) throw new Error(`Did not expect metal of ${where} on met1.`);
    const direction = values(pin, "DIRECTION")[0].toLowerCase();
    const known = library[`pin,${pin.name}`];
    if (known?.direction !== direction) throw new Error(`The two files disagree about ${where}.`);
    pins[pin.name] = { metal, landings: landings(metal, contact, grid, size) };
    if (direction === "input") inputs.push(pin.name);
    else outputs[pin.name] = truthTable(known.function ?? "", inputs);
  }
  const obstacles = macro.blocks.filter(({ kind }) => kind === "OBS");
  const inside = onlyOn("li1", shapes(obstacles), `the inside of ${short}`);
  return { cell: { name, ...size, inputs, outputs, pins, power, inside }, rails };
}

/** Turns the text of the eight files into the factory data. */
export function makeFactory(texts: Texts): Factory {
  const metal = parseLef(texts[METAL_FILE]);
  const grid = gridOf(metal);
  const vias = VIAS.map((name) => viaOf(metal, name));
  const made = CELLS.map(({ folder, cell }) => {
    const path = `cells/${folder}/${LIBRARY}__${cell}`;
    const timing = texts[`${path}__tt_025C_1v80.lib.json`];
    return { name: cell, ...cellOf(texts[`${path}.lef`], timing, cell, vias[0].cut, grid) };
  });
  const [{ rails }] = made;
  if (made.some((other) => JSON.stringify(other.rails) !== JSON.stringify(rails))) {
    throw new Error("The gates do not agree on where the power rails are.");
  }
  // The word "manufacturing grid" stands outside of any block, so it is read from the text itself.
  const [, manufacturing] = /^MANUFACTURINGGRID (\S+) ;$/m.exec(texts[METAL_FILE]) ?? [];
  return {
    manufacturingGrid: nm(manufacturing ?? "missing"),
    site: sizeOf(find(metal, "SITE", "unithd")),
    grid,
    layers: {
      met1: layerOf(metal, "met1", grid),
      met2: layerOf(metal, "met2", grid),
      met3: layerOf(metal, "met3", grid),
      met4: layerOf(metal, "met4", grid),
    },
    vias,
    rails,
    cells: Object.fromEntries(made.map(({ name, cell }) => [name, cell])),
  };
}

/** The copyright line at the top of the files, if all of them that have one agree. */
function copyrightOf(texts: Texts): string {
  const lines = Object.entries(texts)
    .filter(([path]) => path.endsWith("lef"))
    .map(([path, text]) => /^# (Copyright .*)$/m.exec(text)?.[1] ?? `none in ${path}`);
  const [first, ...different] = [...new Set(lines)];
  if (different.length > 0) throw new Error(`The copyright lines differ: ${lines.join("; ")}.`);
  return first;
}

async function main(): Promise<void> {
  const base = `https://raw.githubusercontent.com/${PROJECT}/${COMMIT}`;
  const texts = await download(SOURCES, async (path) => {
    const answer = await fetch(`${base}/${path}`);
    if (!answer.ok) throw new Error(`Could not download ${path}: ${answer.status}.`);
    return new Uint8Array(await answer.arrayBuffer());
  });
  const factory = makeFactory(texts);
  readFactory(factory); // the engine must accept it
  const contents = {
    about:
      "SKY130 factory data, trimmed and rearranged: only the gates, layers and vias that this project uses. Lengths are in nanometers. Written only by pnpm pdk:make.",
    source: `https://github.com/${PROJECT}`,
    commit: COMMIT,
    license: `${copyrightOf(texts)}. Apache License 2.0, see LICENSE in this folder.`,
    files: SOURCES,
    ...factory,
  };
  const folder = resolve(import.meta.dirname, "../pdk/sky130");
  mkdirSync(folder, { recursive: true });
  // Prettier keeps short records on one line, which makes the file easy to read.
  const json = await format(JSON.stringify(contents), { parser: "json", printWidth: 100 });
  writeFileSync(resolve(folder, "sky130.json"), json);
  writeFileSync(resolve(folder, "LICENSE"), texts["LICENSE"]);
  console.log(`Wrote pdk/sky130/sky130.json (${json.length} characters) and its license.`);
}

if (import.meta.main) await main();
