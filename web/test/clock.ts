/** Time in the page tests: a clock that stands still until a test lets it go on. */
import type { Page } from "playwright/test";

/** Stops the clock of a page that is opened next. Then nothing moves, however long the page takes to load. */
export async function stopClock(page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

/**
 * Lets the clock go on until something has ended. Chromium and Firefox draw every picture on the way. GitHub's
 * computers have no graphics card. WebKit only imitates one there, and needs about 30 ms to draw a chip once. So
 * WebKit draws ten pictures for each second. All movements go by the clock, so they end at the same places.
 */
export async function letPass(page: Page, milliseconds: number): Promise<void> {
  const isSlow = page.context().browser()!.browserType().name() === "webkit";
  if (isSlow) await lookOften(page, milliseconds);
  else await page.clock.runFor(milliseconds);
}

/** Lets the clock go on in steps of a tenth of a second, and looks at the page after each of them. */
export async function lookOften(
  page: Page,
  milliseconds: number,
  look?: () => Promise<void>,
): Promise<void> {
  const step = 100;
  for (let passed = 0; passed < milliseconds; passed += step) {
    await page.clock.fastForward(Math.min(step, milliseconds - passed));
    await look?.();
  }
}
