/**
 * RESULTS PAGE: builds 100 adders and one multiplier on the visitor's device, and lines them up as charts while the
 * page scrolls. Everything in the pictures comes from these builds. The tables below come from the results file.
 */
import saved from "../../../engine/test/expected/chip-results.json" with { type: "json" };
import { Builder } from "../chip/builder.ts";
import { ChipPicture } from "../chip/draw.ts";
import { chipColors, chipFonts } from "../chip/look.ts";
import { ChipRun, inMicrometers } from "../chip/run.ts";
import { prepare } from "../player/canvas.ts";
import { element, find, setText } from "../player/dom.ts";
import { styled } from "../player/styled.ts";
import { Director, evenly, softly } from "../story/director.ts";
import { followSteps } from "../story/steps.ts";
import { Crew } from "./crew.ts";
import { drawSmall, paintSmall } from "./paint.ts";
import { grid, histogram, type Histogram, lines, type Tile } from "./places.ts";
import type { SmallChip } from "./small.ts";

/** The seeds of the adders, and the seed of the multiplier that the start page shows. */
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);
const LARGE_SEED = 3;
/** The size at which each chip is painted once, in layout pixels. The browser scales it from there. */
const PAINTED = 96;
/** A column of the histogram stands for this much wire, in nanometers. */
const COLUMN = 1500;
/** The room for labels above and below the histogram and the threads, in layout pixels. */
const [ABOVE, BELOW] = [30, 54];
/** How long an opened chip takes to build itself again, in milliseconds. */
const REPLAY = 6500;

const page = document.documentElement;
page.dataset["started"] = "true";
await styled();
await chipFonts();

const story = find("#story");
const wall = find("#wall");
const over = find<HTMLCanvasElement>("#over");
const axis = find("#axis");
const colors = chipColors();
const director = new Director();

const chips = new Map<number, SmallChip>();
const tiles = new Map<number, HTMLButtonElement>();
let large: SmallChip | undefined;
let step = "chips";
/** What the wall is sorted by. */
let sortedBy = "number";

const isComplete = () => chips.size === SEEDS.length;
const area = () => ({ width: wall.clientWidth, height: wall.clientHeight });
const micrometers = (nm: number, digits = 1) => `${inMicrometers(nm, digits)} µm`;
const percent = (share: number) => `${Math.round(100 * share)}%`;
/** All adders, the smallest first. Among equals, the seed decides. */
const sorted = (by: (chip: SmallChip) => number): SmallChip[] =>
  [...chips.values()].sort((a, b) => by(a) - by(b) || a.seed - b.seed);
/** The middle of all values. Of an even number, it is halfway between the two in the middle. */
const median = (by: (chip: SmallChip) => number): number => {
  const values = sorted(by).map(by);
  return (
    (values[Math.floor((values.length - 1) / 2)] + values[Math.ceil((values.length - 1) / 2)]) / 2
  );
};

// --- Where the chips stand in each step

const KEYS: Record<string, (chip: SmallChip) => number> = {
  number: ({ seed }) => seed,
  wire: ({ wire }) => wire,
  vias: ({ vias }) => vias,
};
interface Places {
  readonly of: ReadonlyMap<number, Tile>;
  /** All other chips are not needed now, and fade out. */
  readonly histogram?: Histogram;
}
const inOrder = (order: readonly SmallChip[], places: readonly Tile[]) =>
  new Map(order.map(({ seed }, i) => [seed, places[i]]));

function placesNow(): Places {
  const { width, height } = area();
  const room = { width, height: height - ABOVE - BELOW };
  if (isComplete()) {
    const down = ({ x, y, size }: Tile) => ({ x, y: y + ABOVE, size });
    if (step === "luck") {
      const all = [...chips.values()];
      const made = histogram(
        all.map(({ wire }) => wire),
        COLUMN,
        room,
      );
      return { of: inOrder(all, made.tiles.map(down)), histogram: made };
    }
    if (step === "placing") {
      return {
        of: inOrder(
          sorted(({ placed }) => placed),
          lines(chips.size, room).map(down),
        ),
      };
    }
    if (step === "size") return { of: new Map([[1, bothPlaces().adder]]) };
  }
  // While chips still arrive, each one gets the place of its seed.
  const order = isComplete() ? sorted(KEYS[sortedBy]) : sorted(KEYS["number"]);
  const cells = grid(SEEDS.length, 10, { width, height });
  if (!isComplete()) return { of: new Map(order.map(({ seed }) => [seed, cells[seed - 1]])) };
  return { of: inOrder(order, cells) };
}

function setTabStop(stop: HTMLButtonElement): void {
  for (const tile of tiles.values()) tile.tabIndex = tile === stop ? 0 : -1;
}

/** The adder and the multiplier at the same scale: side by side, or one below the other if there is no width. */
function bothPlaces(): { adder: Tile; multiplier: Tile; scale: number } {
  const { width, height } = area();
  const [small, big] = [chips.get(1)!, large ?? { width: 63_020, height: 65_280 }];
  const gap = 28;
  if (width > 520) {
    const scale = Math.min((width - gap) / (small.width + big.width), (0.96 * height) / big.height);
    const [a, b] = [scale * small.width, scale * big.width];
    const left = (width - a - gap - b) / 2;
    const top = (height - scale * big.height) / 2;
    return {
      scale,
      adder: { x: left, y: (height - scale * small.height) / 2, size: a },
      multiplier: { x: left + a + gap, y: top, size: b },
    };
  }
  const scale = Math.min(width / big.width, (height - gap / 2) / (small.height + big.height));
  const left = (width - scale * big.width) / 2;
  return {
    scale,
    adder: { x: left, y: 0, size: scale * small.width },
    multiplier: { x: left, y: scale * small.height + gap / 2, size: scale * big.width },
  };
}

function arrange(): void {
  const { of, histogram: made } = placesNow();
  const canOpen = step === "chips" || step === "faults" || step === "luck";
  for (const [seed, tile] of tiles) {
    const place = of.get(seed);
    tile.classList.toggle("gone", place === undefined);
    tile.disabled = !canOpen || place === undefined;
    if (place === undefined) continue;
    tile.style.transform = `translate(${place.x}px, ${place.y}px) scale(${place.size / PAINTED})`;
  }
  // Only one of them can be reached with the Tab key. The arrow keys lead to the others.
  const hasFocus = [...tiles.values()].find((tile) => tile === document.activeElement);
  setTabStop(hasFocus ?? tiles.get([...of.keys()][0])!);
  drawAxis(made);
  drawOver();
}

// --- The labels of the histogram and of the threads

function label(text: string, x: number, y: number, kind = ""): HTMLElement {
  const made = element("span", text);
  made.className = kind;
  made.style.left = `${x}px`;
  made.style.top = `${y}px`;
  return made;
}
function drawAxis(made?: Histogram): void {
  const { height } = area();
  axis.replaceChildren();
  for (const tile of tiles.values()) tile.classList.remove("end");
  if (made === undefined) return;
  const { first, step: wide, columns, left, cell } = made;
  // Every second or fourth border gets a label, so that all of them are whole numbers and have enough room.
  const every = Math.max(2, 2 ** Math.ceil(Math.log2(48 / cell)));
  for (let k = 0; k <= columns; k++) {
    const value = first + k * wide;
    if (value % (every * wide) !== 0) continue;
    axis.append(label(inMicrometers(value, 0), left + k * cell, height - BELOW + 6));
  }
  const all = sorted(({ wire }) => wire);
  const below = height - 24;
  axis.append(
    label("luckiest", left, below, "tip"),
    label("µm of wire", left + (columns * cell) / 2, below),
    label("unluckiest", left + columns * cell, below, "tip last"),
  );
  for (const { seed } of [all[0], all.at(-1)!]) tiles.get(seed)!.classList.add("end");
}

// --- What is drawn over the wall: the threads, and the multiplier

function drawOver(): void {
  const { context: c, width, height } = prepare(over);
  director.stop();
  if (!isComplete()) return;
  if (step === "placing") {
    const order = sorted(({ placed }) => placed);
    const heads = [...placesNow().of.values()];
    const most = Math.max(...order.map(({ atRandom }) => atRandom));
    const start = heads[0].size + 6;
    const long = (nm: number) => (nm / most) * (width - start - 4);
    const [before, after] = [median(({ atRandom }) => atRandom), median(({ placed }) => placed)];
    axis.append(
      label(`result: ${micrometers(after, 0)}`, start + long(after), height - BELOW + 6, "bright"),
      label(`random: ${micrometers(before, 0)}`, start + long(before), height - BELOW + 6),
    );
    director.play(({ move }) =>
      move(
        2000,
        (share) => {
          c.clearRect(0, 0, width, height);
          c.lineCap = "round";
          order.forEach(({ atRandom, placed }, i) => {
            const y = heads[i].y + heads[i].size / 2;
            // One after the other, each thread shrinks from its random start to its result.
            const own = softly(Math.min(1, Math.max(0, (2000 * share - 450 - 4 * i) / 900)));
            const now = atRandom + (placed - atRandom) * own;
            c.lineWidth = Math.max(1.4, 0.46 * heads[i].size);
            for (const [end, color] of [
              [atRandom, "#45464f"],
              [now, colors.text],
            ] as const) {
              c.strokeStyle = color;
              c.beginPath();
              c.moveTo(start, y);
              c.lineTo(start + long(end), y);
              c.stroke();
            }
          });
        },
        evenly,
      ),
    );
  } else if (step === "size" && large !== undefined) {
    const { adder, multiplier, scale } = bothPlaces();
    const [small, big] = [chips.get(1)!, large].map((chip, i) =>
      drawSmall(c, chip, [adder, multiplier][i], scale, colors),
    );
    director.play(async ({ move }) => {
      await move(
        2200,
        (share) => {
          big.upTo(share);
        },
        evenly,
      );
      // By now the first adder has arrived. It was painted for a smaller size, so a sharp one takes its place.
      small.upTo(1);
    });
  }
}

// --- The chips arrive

const began = performance.now();
let took: number | undefined;
function count(): void {
  const all = [...chips.values()];
  setText("#built", String(all.length));
  // Each check that failed found at least one fault.
  const faulty = all.filter(({ checks }) => checks.failed > 0).length;
  setText("#faulty", String(all.reduce((sum, { checks }) => sum + checks.failed, 0)));
  setText("#seconds", `${((took ?? performance.now() - began) / 1000).toFixed(1)} s`);
  if (!isComplete()) return;
  if (faulty > 0) {
    setText("#verdict", `${faulty} of ${all.length} chips have a fault`);
  }
  const [low, high] = [Math.min, Math.max].map((most) => most(...all.map(({ wire }) => wire)));
  setText("#spread", percent(1 - low / high));
  setText(
    "#saves",
    percent(1 - median(({ placed }) => placed) / median(({ atRandom }) => atRandom)),
  );
  const same = all.filter(
    ({ seed, hash }) => (saved.adder4 as Record<string, string>)[`seed ${seed}`] === hash,
  ).length;
  setText(
    "#same",
    `With it, your browser has built ${same} of ${all.length} chips exactly like the saved ones.`,
  );
}

function arrive(chip: SmallChip): void {
  if (chip.design === "mult8") {
    large = chip;
    const faults = chip.checks.failed === 0 ? "without shorts or torn nets" : "with a fault";
    setText(
      "#giant",
      `Your device built it in ${(chip.milliseconds / 1000).toFixed(1)}\u00a0s, ${faults}.`,
    );
    if (step === "size") arrange();
    return;
  }
  chips.set(chip.seed, chip);
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "tile";
  tile.style.setProperty("--nr", String(chip.seed));
  tile.dataset["state"] = chip.checks.failed > 0 ? "failed" : "passed";
  const words = [`Adder ${chip.seed}`, `${micrometers(chip.wire)} of wire`, `${chip.vias} vias`];
  if (chip.checks.failed > 0) words.push("with a fault");
  tile.setAttribute("aria-label", words.join(", "));
  const picture = document.createElement("canvas");
  paintSmall(picture, chip, PAINTED, colors);
  tile.append(picture);
  tile.addEventListener("click", () => {
    openChip(chip);
  });
  tiles.set(chip.seed, tile);
  wall.append(tile);
  if (isComplete()) {
    took = performance.now() - began;
    wall.dataset["complete"] = "true";
    // From now on, the order of the elements is that of the seeds, also for screen readers.
    for (const seed of SEEDS) wall.append(tiles.get(seed)!);
  }
  count();
  arrange();
}

// --- Sorting, and moving from chip to chip with the arrow keys

const sorters = [...document.querySelectorAll<HTMLButtonElement>("[data-sort]")];
for (const button of sorters) {
  button.addEventListener("click", () => {
    sortedBy = button.dataset["sort"]!;
    for (const other of sorters) other.setAttribute("aria-pressed", String(other === button));
    arrange();
  });
}

const WAYS: Record<string, readonly [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
wall.addEventListener("keydown", (event) => {
  const way = WAYS[event.key];
  const seed = [...tiles].find(([, tile]) => tile === event.target)?.[0];
  if (way === undefined || seed === undefined || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  event.preventDefault();
  const { of } = placesNow();
  const middle = ({ x, y, size }: Tile) => [x + size / 2, y + size / 2] as const;
  const [x0, y0] = middle(of.get(seed)!);
  // The closest chip in this direction. One that lies to the side counts as further away.
  let best: { seed: number; far: number } | undefined;
  for (const [other, tile] of of) {
    const [x, y] = middle(tile);
    const [along, aside] = [
      way[0] * (x - x0) + way[1] * (y - y0),
      way[0] * (y - y0) + way[1] * (x - x0),
    ];
    if (along < 1) continue;
    const far = along + 3 * Math.abs(aside);
    if (best === undefined || far < best.far) best = { seed: other, far };
  }
  if (best === undefined) return;
  const next = tiles.get(best.seed)!;
  setTabStop(next);
  next.focus({ preventScroll: true });
});

// --- Opening one chip: it is built again and shows every step

const dialog = find<HTMLDialogElement>("#open");
const picture = new ChipPicture(find<HTMLCanvasElement>("#large"), colors);
const replay = new Director();
const builder = new Builder();
const studio = find<HTMLAnchorElement>("#to-studio");
const studioAddress = studio.href;

function openChip(chip: SmallChip): void {
  const { seed, wire, vias, milliseconds, checks } = chip;
  setText("#open-title", `Adder ${seed}`);
  const outcome = Object.entries(checks)
    .filter(([, times]) => times > 0)
    .map(([status, times]) => `${times} ${status}`);
  const facts = {
    Wire: micrometers(wire),
    Vias: String(vias),
    "Built in": `${Math.round(milliseconds)} ms`,
    Checks: outcome.join(", "),
  };
  find("#facts").replaceChildren(
    ...Object.entries(facts).flatMap(([name, value]) => [
      element("dt", name),
      element("dd", value),
    ]),
  );
  studio.href = `${studioAddress}?seed=${seed}`;
  find("#large").setAttribute("aria-label", `Adder ${seed} is built again.`);
  dialog.showModal();
  builder.build(seed, {
    onDone: ({ chip: built }) => {
      const run = new ChipRun(built);
      let at = 0;
      const show = () => {
        picture.draw(run, at, false);
      };
      replay.play(async ({ move }) => {
        await move(
          REPLAY,
          (share) => {
            at = run.track.stepAt(share);
            show();
          },
          evenly,
        );
        find("#large").setAttribute("aria-label", `Adder ${seed}, finished. ${run.describe(at)}`);
      });
      redrawOpened = show;
    },
    onFailed: ({ report }) => {
      find("#large").setAttribute("aria-label", `The build stopped. ${report.message}`);
    },
  });
}
let redrawOpened: (() => void) | undefined;
dialog.addEventListener("close", () => {
  replay.stop();
  redrawOpened = undefined;
});
find("#close").addEventListener("click", () => {
  dialog.close();
});
// A click next to the opened chip closes it, too.
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

// --- Start

const crew = new Crew(Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)));
let isShown = false;
/** The story starts with the first chip. Before that, nobody knows whether the engine works here. */
function show(): void {
  if (isShown) return;
  isShown = true;
  page.dataset["ready"] = "true";
  followSteps(story, (name) => {
    step = name;
    arrange();
  });
  // On phones, the browser reports a new size whenever its address bar comes or goes, although the wall keeps its
  // own. Then nothing may start anew.
  const sizeNow = () => [wall.clientWidth, wall.clientHeight, devicePixelRatio].join();
  let size = sizeNow();
  const redraw = () => {
    if (size === sizeNow()) return;
    size = sizeNow();
    arrange();
  };
  new ResizeObserver(redraw).observe(wall);
  addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
  new ResizeObserver(() => redrawOpened?.()).observe(find("#large"));
}
crew.build(
  [
    ...SEEDS.map((seed) => ({ design: "adder4" as const, seed })),
    { design: "mult8", seed: LARGE_SEED },
  ],
  {
    onChip: (chip) => {
      show();
      arrive(chip);
    },
    onDone: () => {
      page.dataset["done"] = "true";
    },
    onFailed: ({ message }) => {
      const stopped = find("#stopped");
      stopped.textContent = `Your device could not build the chips. ${message}`;
      stopped.hidden = false;
      page.dataset["failed"] = "true";
    },
  },
);
