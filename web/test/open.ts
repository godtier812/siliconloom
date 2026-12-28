/** Opens pages for the page tests, and collects what goes wrong on them. */
import type { Page } from "playwright/test";

/** Problems that a visitor would only see in the browser's console. */
export const problems = new WeakMap<Page, string[]>();

/** Opens a page of the site by its address inside the site, such as "toy/", and waits for its script. */
export async function openPage(page: Page, path: string): Promise<void> {
  const list: string[] = [];
  problems.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => message.type() === "error" && list.push(message.text()));
  page.on("requestfailed", (request) => list.push(`failed: ${request.url()}`));
  await page.goto(path);
  await page.locator("html[data-ready]").waitFor();
  await page.evaluate(() => document.fonts.ready);
}
