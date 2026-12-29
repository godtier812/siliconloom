import { find, setText, write } from "./dom.ts";

/** The seed that someone typed, or undefined if the engine could not hold it exactly. */
export function parseSeed(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined;
  const seed = Number(text);
  return Number.isSafeInteger(seed) ? seed : undefined;
}

/** The box for the seed among the controls of a replay. */
export class SeedBox {
  readonly #box = find<HTMLInputElement>("#seed");

  /** `unchanged` says what stays as it was after a seed that does not work, such as "The chip". */
  constructor(unchanged: string, onSeed: (seed: number) => void) {
    find("#controls").addEventListener("submit", (event) => {
      event.preventDefault();
      const seed = parseSeed(this.#box.value);
      if (seed !== undefined) {
        onSeed(seed);
        return;
      }
      this.refuse(`${unchanged} did not change.`);
    });
  }

  /** Says what a seed must look like, and what the page did instead. */
  refuse(instead: string): void {
    this.#box.setAttribute("aria-invalid", "true");
    setText(
      "#seed-problem",
      `The seed must be a whole number from 0 to ${write(Number.MAX_SAFE_INTEGER)}, without commas. ${instead}`,
    );
  }

  show(seed: number): void {
    this.#box.value = String(seed);
    this.#box.removeAttribute("aria-invalid");
    setText("#seed-problem", "");
  }
}
