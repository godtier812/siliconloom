/** Draws the way of one net from the side, rolled out flat, as an SVG picture. Lengths are to scale. */
import type { Nm } from "@siliconloom/engine";
import type { Stretch } from "./lesson.ts";

/** The picture is this wide for the whole way. Heights only show the order of the layers. */
const WIDE = 560;
const LEFT = 118;
const GATES = 272;
const STEP = 92;
/** A label under a shorter stretch would run into the next wire, so it ends there instead. */
const SHORT = 110;
const heightOf = (layer: number) => GATES - 34 - STEP * layer;

export function sideView(
  way: readonly Stretch[],
  ends: readonly [string, string],
  label: string,
): string {
  const total = way.reduce((sum, { length }) => sum + length, 0);
  const wide = (length: Nm) => (WIDE * length) / total;
  const top = Math.max(...way.map(({ layer }) => layer));
  const [bands, plugs, wires, words]: string[][] = [[], [], [], []];
  for (let layer = 1; layer <= top; layer++) {
    const y = heightOf(layer);
    bands.push(
      `<path class="level" d="M${LEFT - 26} ${y}h${WIDE + 52}"/>`,
      `<text class="name" x="0" y="${y + 8}">met${layer}</text>`,
    );
  }
  let x = LEFT;
  way.forEach(({ layer, length }, i) => {
    const y = heightOf(layer);
    if (i > 0) {
      const upper = Math.max(layer, way[i - 1].layer);
      const [from, to] = [heightOf(upper), upper === 1 ? GATES : heightOf(upper - 1)];
      plugs.push(`<path class="plug met${upper}" d="M${x} ${from}V${to}"/>`);
    }
    if (length > 0) {
      wires.push(`<path class="wire met${layer}" d="M${x} ${y}h${wide(length).toFixed(1)}"/>`);
      const isShort = wide(length) < SHORT;
      const at = isShort ? x + wide(length) - 16 : x + wide(length) / 2;
      const beside = layer === top ? y - 22 : y + 40;
      words.push(
        `<text class="length${isShort ? " short" : ""}" x="${at.toFixed(1)}" y="${beside}">${(length / 1000).toFixed(2)} µm</text>`,
      );
    }
    x += wide(length);
  });
  const gates = ends.map((name, i) => {
    const at = i === 0 ? LEFT : LEFT + WIDE;
    return [
      `<rect class="gate" x="${at - 62}" y="${GATES}" width="124" height="58" rx="8"/>`,
      `<text class="length" x="${at}" y="${GATES + 36}">${name}</text>`,
    ].join("");
  });
  return [
    `<svg class="side" role="img" aria-label="${label}" viewBox="0 0 ${LEFT + WIDE + 66} ${GATES + 62}">`,
    ...bands,
    `<text class="name" x="0" y="${GATES - 14}">gates</text>`,
    ...gates,
    ...plugs,
    ...wires,
    ...words,
    "</svg>",
  ].join("");
}
