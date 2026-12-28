/** STUDIO PAGE: builds a chip in the background, and connects its replay to the page. */
import { type CheckResult, type Stage, STAGES } from "@siliconloom/engine";
import saved from "../../../engine/test/expected/chip-results.json" with { type: "json" };
import { drawHash } from "../player/canvas.ts";
import { type Now, Player } from "../player/player.ts";
import { parseSeed } from "../player/seed.ts";
import { styled } from "../player/styled.ts";
import { Builder, bugReport, type Built, type Failure } from "./builder.ts";
import { ChipCloth, type Woven } from "./cloth.ts";
import { ChipPicture } from "./draw.ts";
import { ChipRun, inMicrometers, LAYERS } from "./run.ts";

const page = document.documentElement;
page.dataset["started"] = "true";
await styled();
// Text on a canvas does not wait for its font. Without the font, the page still works.
await Promise.allSettled(
  ["400 13px Jost", "500 13px Jost"].map((font) => document.fonts.load(font)),
);

const find = <T extends Element = HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page has no ${selector}.`);
  return element;
};
const write = (number: number) => number.toLocaleString("en-US");
const setText = (selector: string, text: string) => {
  find(selector).textContent = text;
};
const element = (tag: string, text: string) => {
  const made = document.createElement(tag);
  made.textContent = text;
  return made;
};

const root = find("#player");
const timeline = find("#timeline");
const seedBox = find<HTMLInputElement>("#seed");
const stageButtons = [...document.querySelectorAll<HTMLButtonElement>("#stages button")];
const square = find<HTMLCanvasElement>("#square");

const look = getComputedStyle(page);
const color = (name: string) => look.getPropertyValue(name).trim();
const [met1, met2, met3, met4] = LAYERS.map((layer) => color(`--${layer}`));
const [text, quiet, background] = ["--text", "--thread", "--background"].map(color);
const picture = new ChipPicture(find<HTMLCanvasElement>("#picture"), {
  background,
  text,
  quiet,
  dim: color("--dim"),
  ground: color("--ground"),
  rail: color("--rail"),
  patch: color("--patch"),
  layers: { met1, met2, met3, met4 },
});
const cloth = new ChipCloth(find<HTMLCanvasElement>("#cloth"), {
  background,
  quiet,
  stitches: {
    plain: "#d9d2c2",
    met1,
    met2,
    met3,
    met4,
    conflict: "#ffffff",
    one: text,
    zero: "#4a4a52",
  },
});

let run: ChipRun;
let built: Built;

// --- Showing the current step

const edge = () => parseFloat(getComputedStyle(timeline).getPropertyValue("--edge"));

function show({ step, share, playing, spoken }: Now): string {
  const moment = run.replay.momentAt(step);
  // Reading happens before the recording starts, so the first stage to show is the floorplan.
  const stage = moment.stage === "read" ? "floorplan" : moment.stage;
  picture.draw(run, step, !playing);
  setText("#about-cloth", aboutCloth(stage, cloth.draw(run, share, edge())));
  root.dataset["now"] = stage;
  for (const button of stageButtons) {
    if (button.dataset["stage"] === stage) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }

  if (stage === "place") {
    setText("#estimate", inMicrometers(moment.estimate));
    setText("#temperature", inMicrometers(moment.temperature, moment.temperature < 1000 ? 2 : 1));
    setText("#moves", write(moment.moves));
  } else if (stage === "route") {
    const { lengths, conflicts } = run.metalAt(step);
    for (const layer of LAYERS) {
      const isUsed = lengths[layer] > 0;
      setText(`#${layer} .value`, isUsed ? inMicrometers(lengths[layer]) : "none");
      setText(`#${layer} .unit`, isUsed ? " µm" : "");
    }
    setText("#conflicts", String(conflicts.length));
  } else if (stage === "signals") {
    const { goesIn, reads } = sumAt(moment.value);
    setText("#goes-in", goesIn);
    setText("#reads", reads);
  }

  const where = `Step ${write(step)} of ${write(run.track.length)}`;
  const what = run.describe(step);
  setText("#step", where);
  setText("#there", what);
  if (spoken) find("#picture").setAttribute("aria-label", `Picture of the chip. ${what}`);
  return `${where}. ${what}`;
}

/** What the stitches of the cloth mean in this stage. */
function aboutCloth(stage: Stage, woven: Woven): string {
  const stitch = (nm: number) => `${inMicrometers(nm)} µm`;
  switch (stage) {
    case "place":
      return `The height of the cloth is the wire estimate. One stitch stands for ${stitch(woven.estimatePerStitch)}. Drag the cloth to replay.`;
    case "route": {
      const each =
        woven.conflictsPerStitch === 1 ? "one each" : `up to ${woven.conflictsPerStitch} each`;
      return `Colored stitches are wires, ${stitch(woven.wirePerStitch)} each. White ones at the top are conflicts, ${each}.`;
    }
    case "check":
      return "The height of the cloth is the share of checks that passed. The others did not run.";
    case "signals":
      return "Light stitches are nets at 1, and dark ones are nets at 0.";
    default:
      return "The cloth will show the whole build over time. Drag it to replay.";
  }
}

/** What goes into the adder and what its outputs read, or a dash while some have no value yet. */
function sumAt(value: Int32Array): { goesIn: string; reads: string } {
  const { ports } = run.chip.layout.design;
  /** The number on all ports with this letter, lowest bit first. */
  const number = (name: RegExp) => {
    const bits = ports.filter((port) => name.test(port.name)).map(({ net }) => value[net]);
    return bits.includes(-1) ? undefined : bits.reduce((sum, bit, i) => sum + bit * 2 ** i, 0);
  };
  const terms = [/^a\d/, /^b\d/, /^cin$/].map(number);
  const sum = number(/^(s\d|cout)$/);
  return {
    goesIn: terms.map((term) => term ?? "–").join(" + "),
    reads: sum === undefined ? "–" : String(sum),
  };
}

const startOf = (stage: string) => {
  // The first step of a stage announces it.
  return run.replay.stages.find((one) => one.stage === stage)!.start + 1;
};
const player = new Player(
  { length: 1, duration: 1, stepAt: () => 0, shareOf: () => 0 },
  { root, bigStep: 100, show, steps: () => STAGES.slice(1).map(startOf) },
);

// --- Builds

function verdict(
  seed: number,
  hash: string,
): { text: string; state: "same" | "different" | "none" } {
  const expected = (saved.adder4 as Record<string, string | undefined>)[`seed ${seed}`];
  if (expected === undefined) {
    return { text: `Seed ${seed} has no saved chip to compare with.`, state: "none" };
  }
  return expected === hash
    ? { text: `Same as the saved chip for seed ${seed}.`, state: "same" }
    : { text: `Different from the saved chip for seed ${seed}!`, state: "different" };
}

/** Browsers round their clocks, so anything finer than a millisecond would be made up. */
const inMilliseconds = (time: number) => (time < 1 ? "under 1 ms" : `${Math.round(time)} ms`);

function showChecks(checks: readonly CheckResult[]): void {
  const later = checks.filter(({ status }) => status === "not run");
  const list = checks
    .filter(({ status }) => status !== "not run")
    .map(({ name, status }) => ({ text: name, status }));
  list.push({ text: `${later.map(({ name }) => name).join(", ")}: not run`, status: "not run" });
  find("#checks").replaceChildren(
    ...list.map((entry) => {
      const item = element("li", entry.text);
      item.dataset["status"] = entry.status;
      return item;
    }),
  );
  find("#findings tbody").replaceChildren(
    ...checks.map(({ name, status, summary, faults }) => {
      const row = document.createElement("tr");
      const title = element("th", name);
      title.setAttribute("scope", "row");
      const details =
        status === "failed" ? faults.map(({ message }) => message).join(" ") : summary;
      title.append(element("small", details));
      row.append(title, element("td", status));
      return row;
    }),
  );
}

function showBuilt(now: Built, options?: { wait: boolean }): void {
  built = now;
  run = new ChipRun(built.chip);
  const { layout, checks, hash } = built.chip;
  const { gates, nets } = layout.design;
  const { rows, core } = layout.floorplan;
  setText(
    "#built",
    `${gates.length} gates and ${nets.length} nets, built on this device in ${inMilliseconds(built.total)}.`,
  );
  setText("#rows", String(rows.length));
  setText("#size", `${inMicrometers(core.x2, 2)} × ${inMicrometers(core.y2, 2)} µm`);
  showChecks(checks);
  find("#times").replaceChildren(
    ...STAGES.slice(1, -1).flatMap((stage) => [
      element("dt", stage.charAt(0).toUpperCase() + stage.slice(1)),
      element("dd", inMilliseconds(built.times[stage] ?? 0)),
    ]),
  );
  run.track.sections.forEach(({ from, to }, i) => {
    stageButtons[i].style.setProperty("--share", String(to - from));
  });
  find("#hash").replaceChildren(...hash.match(/.{8}/g)!.map((part) => element("span", part)));
  const { text: words, state } = verdict(built.seed, hash);
  setText("#verdict", words);
  find("#verdict").dataset["state"] = state;
  drawHash(square, hash, { text, quiet });

  find("#failure").hidden = true;
  page.dataset["ready"] = "true";
  player.load(run.track, options);
}

function showFailure(failure: Failure): void {
  const names: Record<Stage, string> = {
    read: "the design was read",
    floorplan: "the floorplan was made",
    place: "gates were placed",
    route: "wires were drawn",
    check: "the metal was checked",
    signals: "signals ran through the chip",
  };
  setText(
    "#failure-text",
    `With seed ${failure.seed}, the build stopped while ${names[failure.stage]}. ${failure.report.message}`,
  );
  find<HTMLTextAreaElement>("#report").value = bugReport(failure, navigator.userAgent);
  setText("#copied", "");
  const section = find("#failure");
  section.dataset["seed"] = String(failure.seed);
  section.hidden = false;
}

const builder = new Builder();
function build(seed: number, options?: { wait: boolean }): void {
  seedBox.value = String(seed);
  seedBox.removeAttribute("aria-invalid");
  setText("#seed-problem", "");
  page.dataset["building"] = "true";
  const end = () => delete page.dataset["building"];
  builder.build(seed, {
    onStage: () => undefined,
    onDone: (now) => {
      end();
      showBuilt(now, options);
    },
    onFailed: (failure) => {
      end();
      showFailure(failure);
    },
  });
}

// --- Controls

for (const button of stageButtons) {
  button.addEventListener("click", () => {
    player.jump(startOf(button.dataset["stage"]!));
  });
}

find("#controls").addEventListener("submit", (event) => {
  event.preventDefault();
  const seed = parseSeed(seedBox.value);
  if (seed !== undefined) {
    build(seed);
    return;
  }
  seedBox.setAttribute("aria-invalid", "true");
  setText(
    "#seed-problem",
    `The seed must be a whole number from 0 to ${write(Number.MAX_SAFE_INTEGER)}, without commas. The chip did not change.`,
  );
});

find("#again").addEventListener("click", () => {
  build(Number(find("#failure").dataset["seed"]));
});
find("#copy").addEventListener("click", () => {
  const report = find<HTMLTextAreaElement>("#report");
  navigator.clipboard.writeText(report.value).then(
    () => {
      setText("#copied", "Copied.");
    },
    () => {
      // Some browsers do not allow it. Then the text is selected, ready to be copied by hand.
      report.focus();
      report.select();
      setText(
        "#copied",
        "Your browser does not allow this. The text is selected, so you can copy it.",
      );
    },
  );
});

// --- Start

const redraw = () => {
  if (page.dataset["ready"] === undefined) return;
  drawHash(square, built.chip.hash, { text, quiet });
  player.redraw();
};
new ResizeObserver(redraw).observe(root);
addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
build(1, { wait: true });
