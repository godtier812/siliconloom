/**
 * Takes real code out of a source file, so that a page about an algorithm can never show anything else than
 * what runs. This happens when the site is built, and a part that cannot be found stops the build.
 */

/** Cuts from the only line that contains `start` to the brace that closes it, with the comment above. */
export function cut(source: string, start: string): string {
  const lines = source.split("\n");
  const found = lines.flatMap((line, i) => (line.includes(start) ? [i] : []));
  if (found.length !== 1) {
    throw new Error(`The source has ${found.length} lines with "${start}", but needs exactly one.`);
  }
  const indent = /^ */.exec(lines[found[0]])![0];
  const end = lines.findIndex((line, i) => i > found[0] && line.startsWith(`${indent}}`));
  let first = found[0];
  while (first > 0 && /^\s*(\/\*\*|\*)/.test(lines[first - 1])) first--;
  return lines
    .slice(first, end + 1)
    .map((line) => line.slice(indent.length))
    .join("\n");
}

/** The value of a number that has a name in the source, such as `const STEPS = 200;`. */
export function constant(source: string, name: string): number {
  const found = new RegExp(`const ${name}(?:: \\w+)? = ([\\d_.]+);`).exec(source);
  if (found === null) throw new Error(`The source has no number with the name ${name}.`);
  return Number(found[1].replaceAll("_", ""));
}

/** The heart of the placer: the loop that cools down, one kind of move, and the decision about it. */
export const placerParts = (source: string): string[] => [
  cut(source, "for (let step = 0; step < STEPS; step++) {"),
  cut(source, "#shift(gate: GateId,"),
  cut(source, "#isKept(nets: readonly NetId[],"),
];
