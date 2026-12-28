/** Counts the pixels of a drawing, for the page tests. */
import type { Page } from "playwright/test";

/** How many pixels of a canvas have exactly the color that the style sheet gives this name. */
export function countColor(page: Page, selector: string, name: string): Promise<number> {
  return page.evaluate(
    ([selector, name]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(selector)!;
      const color = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const wanted = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (wanted.every((part, k) => data[i + k] === part) && data[i + 3] === 255) count++;
      }
      return count;
    },
    [selector, name] as const,
  );
}

/** The colors of some points of a canvas, as red, green and blue. Places are in units of the layout. */
export function colorsAt(
  page: Page,
  selector: string,
  places: readonly (readonly [x: number, y: number])[],
): Promise<number[][]> {
  return page.evaluate(
    ([selector, places]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(selector)!;
      const context = canvas.getContext("2d")!;
      const density = canvas.width / canvas.clientWidth;
      return places.map(([x, y]) => [
        ...context.getImageData(Math.floor(x * density), Math.floor(y * density), 1, 1).data,
      ]);
    },
    [selector, places] as const,
  );
}
