/**
 * Plays the opening shot of the start page in three browsers, and measures the time from picture to picture.
 *
 *   pnpm shot:measure
 *
 * It builds the site, plays the shot from start to end, one browser after the other, and saves the numbers in
 * bench/results.json with the graphics card that they belong to. Only a person may run it, so that published
 * numbers never change by themselves.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { serveSite } from "./serve-site.ts";
import { tidyJson } from "./tidy-json.ts";

const root = resolve(import.meta.dirname, "..");
const file = resolve(root, "bench/results.json");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

if (process.env["CI"] || process.env["GITHUB_ACTIONS"]) {
  console.error("Published numbers change only by hand, never in automation.");
  process.exit(1);
}
if (git("status", "--porcelain", "--", "engine/src", "web/src", "designs", "pdk") !== "") {
  console.error("Commit the engine and the website first. The numbers name a commit.");
  process.exit(1);
}
execFileSync("pnpm", ["build"], { cwd: root, stdio: "ignore" });

/** Runs inside the page: waits for every picture until the shot is over. */
async function playOnce() {
  const shot = document.querySelector<HTMLElement>("#shot")!;
  const canvas = shot.querySelector("canvas")!;
  const gl = canvas.getContext("webgl2")!;
  const about = gl.getExtension("WEBGL_debug_renderer_info");
  const times: number[] = [];
  let last = performance.now();
  while (shot.dataset["state"] === "playing") {
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    times.push(now - last);
    last = now;
  }
  return {
    times,
    graphics: about ? String(gl.getParameter(about.UNMASKED_RENDERER_WEBGL)) : "not told",
    width: canvas.width,
    height: canvas.height,
  };
}

/** The test build of Chromium draws without the graphics card unless it is told otherwise. */
const USE_GRAPHICS_CARD =
  process.platform === "darwin"
    ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
    : ["--enable-gpu", "--ignore-gpu-blocklist"];

const site = await serveSite();
const sizes = new Set<string>();
const browsers = [];
for (const type of [chromium, firefox, webkit]) {
  const browser = await type.launch(type === chromium ? { args: USE_GRAPHICS_CARD } : {});
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await page.goto(site.address);
    await page.locator('#shot[data-state="playing"]').waitFor({ timeout: 30_000 });
    const { times, graphics, width, height } = await page.evaluate(playOnce);
    sizes.add(`${width} ${height}`);
    // The first pictures wait for the graphics card to get ready.
    const sorted = times.slice(5).sort((a, b) => a - b);
    const at = (share: number) =>
      Number(sorted[Math.floor(share * (sorted.length - 1))].toFixed(1));
    browsers.push({
      name: type.name(),
      version: browser.version(),
      graphics,
      pictures: times.length,
      median_ms: at(0.5),
      nineteen_of_twenty_ms: at(0.95),
    });
  } finally {
    await browser.close();
  }
}
site.close();
if (sizes.size !== 1) throw new Error("The browsers drew pictures of different sizes.");
const [width, height] = [...sizes][0].split(" ").map(Number);

const today = new Date();
const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
  .map((part) => String(part).padStart(2, "0"))
  .join("-");
const old = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
const results = {
  ...old,
  openingShot: {
    about:
      "The time from one picture of the opening shot to the next while it plays, in milliseconds. A screen with 60 pictures per second shows one every 16.7. Written only by pnpm shot:measure.",
    commit: git("rev-parse", "--short", "HEAD"),
    date,
    machine: { cpu: cpus()[0].model, os: `${process.platform} ${process.arch}` },
    width,
    height,
    browsers,
  },
};
writeFileSync(file, await tidyJson(results));
console.table(browsers);
console.log("Saved the numbers in bench/results.json.");
