import { readFactory } from "@siliconloom/engine";
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };

/** The factory data for the pages: sizes of gates, widths of wires, and the grid. */
export const factory = readFactory(sky130);
