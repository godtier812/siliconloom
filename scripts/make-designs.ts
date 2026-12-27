/**
 * Makes the two designs of M1 as lists of gates, in designs/:
 *
 *   pnpm designs:make
 *
 * adder4 adds two 4-bit numbers and a carry. mult8 multiplies two 8-bit numbers. Reading a design from
 * Verilog is planned for M2.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DesignFile } from "../engine/src/core/design.ts";
import { tidyJson } from "./tidy-json.ts";

type Gate = DesignFile["gates"][number];
type Port = DesignFile["ports"][number];

const input = (name: string): Port => ({ name, direction: "in", net: name });
const output = (name: string, net = name): Port => ({ name, direction: "out", net });
const numbered = (letter: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${letter}${i}`);

/** Collects gates. Each gate is named after the net it drives, and returns that name. */
class GateList {
  readonly gates: Gate[] = [];

  #add(cell: string, name: string, A: string, B: string): string {
    this.gates.push({ name, cell, pins: { A, B, X: name } });
    return name;
  }
  and(name: string, a: string, b: string): string {
    return this.#add("and2_1", name, a, b);
  }
  or(name: string, a: string, b: string): string {
    return this.#add("or2_1", name, a, b);
  }
  xor(name: string, a: string, b: string): string {
    return this.#add("xor2_1", name, a, b);
  }

  /** Adds two bits. */
  halfAdder(a: string, b: string, names: { sum: string; carry: string }) {
    return { sum: this.xor(names.sum, a, b), carry: this.and(names.carry, a, b) };
  }

  /** Adds three bits. There is a carry if both a and b are 1, or if one of them and c are. */
  fullAdder(a: string, b: string, c: string, names: { sum: string; carry: string; id: string }) {
    const one = this.xor(`one${names.id}`, a, b);
    const sum = this.xor(names.sum, one, c);
    const both = this.and(`both${names.id}`, a, b);
    const pass = this.and(`pass${names.id}`, one, c);
    return { sum, carry: this.or(names.carry, both, pass) };
  }
}

/** Adds bit by bit, from the lowest to the highest, like adding on paper. */
function adder(bits: number): DesignFile {
  const list = new GateList();
  const [a, b, s] = [numbered("a", bits), numbered("b", bits), numbered("s", bits)];
  let carry = "cin";
  for (let i = 0; i < bits; i++) {
    const next = i === bits - 1 ? "cout" : `c${i + 1}`;
    ({ carry } = list.fullAdder(a[i], b[i], carry, { sum: s[i], carry: next, id: `${i}` }));
  }
  const inputs = [...a, ...b, "cin"].map(input);
  return {
    name: `adder${bits}`,
    ports: [...inputs, ...[...s, "cout"].map((name) => output(name))],
    gates: list.gates,
  };
}

/**
 * Multiplies like on paper. Each bit of a times b gives one row of bits, shifted one place further, and
 * each row is added to the sum so far. The lowest bit of every sum is finished and leaves as an output.
 */
function multiplier(bits: number): DesignFile {
  const list = new GateList();
  const [a, b] = [numbered("a", bits), numbered("b", bits)];
  const row = (i: number) => b.map((bit) => list.and(`${a[i]}${bit}`, a[i], bit));

  let sum = row(0);
  let top: string | undefined; // the carry out of the row before, which is its highest bit
  const product = [sum[0]];
  for (let i = 1; i < bits; i++) {
    const added = row(i);
    const next: string[] = [];
    let carry: string | undefined;
    for (let j = 0; j < bits; j++) {
      const above = j < bits - 1 ? sum[j + 1] : top;
      const id = `r${i}c${j}`;
      const names = { sum: `s${id}`, carry: `k${id}`, id };
      // The first place of a row has no carry yet, and the last place of the first row has nothing above.
      const terms = [above, carry].filter((term) => term !== undefined);
      const result =
        terms.length === 2
          ? list.fullAdder(added[j], terms[0], terms[1], names)
          : list.halfAdder(added[j], terms[0], names);
      next.push(result.sum);
      ({ carry } = result);
    }
    top = carry;
    sum = next;
    product.push(sum[0]);
  }
  product.push(...sum.slice(1), top!);
  return {
    name: `mult${bits}`,
    ports: [...[...a, ...b].map(input), ...product.map((net, i) => output(`p${i}`, net))],
    gates: list.gates,
  };
}

/** The text of each file in designs/, by file name. */
export async function designFiles(): Promise<Record<string, string>> {
  const designs = [
    { about: "Adds a and b, 4 bits each, and a carry (cin).", design: adder(4) },
    { about: "Multiplies a and b, 8 bits each.", design: multiplier(8) },
  ];
  const files: Record<string, string> = {};
  for (const { about, design } of designs) {
    const note = `${about} Written only by pnpm designs:make.`;
    files[`${design.name}.json`] = await tidyJson({ about: note, ...design });
  }
  return files;
}

async function main(): Promise<void> {
  for (const [name, content] of Object.entries(await designFiles())) {
    writeFileSync(resolve(import.meta.dirname, "../designs", name), content);
    console.log(`Wrote designs/${name}.`);
  }
}

if (import.meta.main) await main();
