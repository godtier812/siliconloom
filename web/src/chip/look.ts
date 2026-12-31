/** The colors of a chip and its cloth, taken from the style sheet, so that all pages look the same. */
import { color } from "../player/dom.ts";
import type { ClothColors } from "./cloth.ts";
import type { ChipColors } from "./parts.ts";

const layers = () => ({
  met1: color("--met1"),
  met2: color("--met2"),
  met3: color("--met3"),
  met4: color("--met4"),
});

export const chipColors = (): ChipColors => ({
  background: color("--background"),
  text: color("--text"),
  quiet: color("--thread"),
  dim: color("--dim"),
  pink: color("--pink"),
  gold: color("--there"),
  ground: color("--ground"),
  rail: color("--rail"),
  patch: color("--patch"),
  layers: layers(),
});

export const clothColors = (): ClothColors => ({
  background: color("--background"),
  quiet: color("--thread"),
  stitches: {
    plain: "#d9d2c2",
    ...layers(),
    conflict: "#ffffff",
    one: color("--text"),
    zero: "#4a4a52",
  },
});

/** Text on a canvas does not wait for its font. Without the font, a page still works. */
export async function chipFonts(): Promise<void> {
  await Promise.allSettled(
    ["400 13px Jost", "500 13px Jost"].map((font) => document.fonts.load(font)),
  );
}
