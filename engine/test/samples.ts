/** The factory data and the two designs of M1, read once for all tests that need them. */
import adder4 from "../../designs/adder4.json" with { type: "json" };
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { readDesign } from "../src/core/design.ts";
import { readFactory } from "../src/core/factory.ts";

export const factory = readFactory(sky130);
export const adder = readDesign(adder4, factory);
export const multiplier = readDesign(mult8, factory);
