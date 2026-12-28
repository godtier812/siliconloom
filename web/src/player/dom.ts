/** Small helpers that the scripts of all pages share. */

/** The first element for a selector. A page without it is broken, so this fails at once. */
export function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page has no ${selector}.`);
  return element;
}

export function setText(selector: string, text: string): void {
  find(selector).textContent = text;
}

export function element(tag: string, text: string): HTMLElement {
  const made = document.createElement(tag);
  made.textContent = text;
  return made;
}

/** 7552 as "7,552". */
export const write = (number: number) => number.toLocaleString("en-US");

/** A color from the style sheet, by its name, such as "--text". */
export const color = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Writes a hash in groups, so that a line can break between them. */
export function showHash(hash: string): void {
  find("#hash").replaceChildren(...hash.match(/.{8}/g)!.map((part) => element("span", part)));
}
