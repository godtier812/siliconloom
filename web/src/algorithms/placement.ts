/**
 * PLACEMENT PAGE: builds a real chip and shows in five steps how its gates found their places. Every place, every
 * move and every number comes from the recording of that build. Between two places, the gates glide.
 */
import type { GateId, NetId, Nm, Rect } from "@siliconloom/engine";
import { Builder } from "../chip/builder.ts";
import { chipColors, chipFonts } from "../chip/look.ts";
import {
  areaOf,
  type Box,
  cameraBetween,
  cameraFor,
  closeUp,
  MovingChip,
  type Scene as Picture,
  wholeChip,
} from "../chip/moving.ts";
import type { Positions } from "../chip/places.ts";
import { ChipRun, inMicrometers } from "../chip/run.ts";
import { color, find, setText, write } from "../player/dom.ts";
import { styled } from "../player/styled.ts";
import { Director, evenly, type Scene, softly } from "../story/director.ts";
import { STACKED } from "../story/stacked.ts";
import { followSteps } from "../story/steps.ts";
import { between, halfAround, PlacingStory, roomAround } from "./story.ts";

/** How long the whole cooling takes, in milliseconds. */
const COOLING = 9000;
/** From this temperature on, the thermometer counts as hot. */
const HOT: Nm = 5000;

const page = document.documentElement;
page.dataset["started"] = "true";
await styled();
await chipFonts();

const root = find("#story");
const canvas = find<HTMLCanvasElement>("#chip");
const thermometer = find("#thermometer");
const compare = find(".compare");
const line = find("#line");
const colors = { ...chipColors(), hot: color("--hot") };
const chip = new MovingChip(canvas, colors);
const director = new Director();
const isNarrow = matchMedia(STACKED);

let story: PlacingStory;
let step = "start";

// --- What shows now. Every scene starts from here, so nothing ever jumps.

let positions: Positions = [];
let boxes: readonly Box[] = [];
/** How clearly each gate and each net shows, from 0 to 1, how far a gate is lifted, and what is marked in gold. */
let clear: { gates: readonly number[]; nets: readonly number[] };
let lift: ReadonlyMap<number, number> = new Map();
let marked: { gates: ReadonlySet<number>; net?: NetId; strength: number };
let estimate: Nm = 0;
/** The place on the thermometer, from 0, the hottest, to 1. Undefined before the cooling begins. */
let cooled: number | undefined;
/** The line between the random start and the result, from 0 at the left edge of the chip to 1. */
let split: number | undefined;
/** What the camera looks at. Undefined is the whole chip. */
let target: Rect | undefined;

/** Takes away everything that the last scene has added to the chip. */
function forget({ keepsFaded = false } = {}): void {
  const { gates, nets } = story.run.chip.layout.design;
  if (!keepsFaded) clear = { gates: gates.map(() => 1), nets: nets.map(() => 1) };
  marked = { gates: new Set(), strength: 0 };
  [boxes, lift, split] = [[], new Map(), undefined];
}

function camera() {
  const room = roomAround(step, isNarrow.matches);
  const whole = cameraFor(wholeChip(story.run), chip.size, room);
  if (target === undefined) return whole;
  const close = cameraFor(target, chip.size, room);
  return close.scale > 1.06 * whole.scale ? close : whole;
}
/** Moves the camera to a part of the chip, or back to all of it. */
function aim(at?: Rect): (share: number) => void {
  const from = chip.camera;
  target = at;
  return (share) => {
    chip.camera = share >= 1 ? camera() : cameraBetween(from, camera(), share);
  };
}

const pictureOf = (now: Positions): Picture => ({
  positions: now,
  look: (gate) => ({
    alpha: clear.gates[gate],
    lift: lift.get(gate) ?? 0,
    mark: marked.gates.has(gate) ? marked.strength : 0,
  }),
  threads: (net) => ({ alpha: clear.nets[net], isMarked: net === marked.net }),
  boxes,
});

const micrometers = (nm: Nm, digits = 1) => `${inMicrometers(nm, digits)} µm`;
const signed = (nm: Nm) =>
  nm === 0 ? "±0 µm" : `${nm < 0 ? "−" : "+"}${micrometers(Math.abs(nm))}`;

function draw(): void {
  const { run, coolings, start, end } = story;
  if (split === undefined) {
    chip.draw(run, pictureOf(positions));
  } else {
    const { scale, left, bottom } = chip.frame;
    const { x2, y2 } = wholeChip(run);
    const at = left + split * scale * x2;
    const scenes = [start, end].map((at) => pictureOf(story.positionsAt(at)));
    chip.drawSplit(run, [scenes[0], scenes[1]], at);
    const places = { left, right: left + scale * x2, top: bottom - scale * y2, bottom, line: at };
    for (const [name, value] of Object.entries(places)) {
      compare.style.setProperty(`--${name}`, String(name === "bottom" ? value + 34 : value));
    }
    const percent = Math.round(100 * split);
    line.setAttribute("aria-valuenow", String(percent));
    line.setAttribute("aria-valuetext", `The random start covers ${percent}% of the chip.`);
  }
  setText("#estimate", estimate === 0 ? "–" : `${inMicrometers(estimate, 0)} µm`);
  const most = Math.max(coolings[0].estimate, estimate);
  find(".yarn").style.setProperty("--share", String(estimate / most));
  drawHeat();
}
function drawHeat(): void {
  const { coolings } = story;
  const { index } = story.coolingAt(cooled ?? 0);
  const { temperature } = coolings[index];
  thermometer.style.setProperty("--share", String(1 - index / (coolings.length - 1)));
  thermometer.setAttribute("aria-valuenow", String(coolings.length - 1 - index));
  thermometer.setAttribute(
    "aria-valuetext",
    `${micrometers(temperature, temperature < 1000 ? 2 : 1)}. Wire estimate ${micrometers(estimate)}.`,
  );
  setText("#moves", write(story.run.replay.momentAt(story.coolingAt(cooled ?? 0).step).moves));
}
/** The picture in words, for people who cannot see it. */
function say(words: string): void {
  canvas.setAttribute("aria-label", `The chip. ${words} Wire estimate ${micrometers(estimate)}.`);
}

/** Lets some gates and nets show clearly, and all others fade. */
function fade(
  gates: ReadonlySet<number>,
  nets: ReadonlySet<number>,
  others: readonly [number, number],
) {
  const from = clear;
  const mix = (a: number, b: number, share: number) => a + (b - a) * share;
  return (share: number) => {
    clear = {
      gates: from.gates.map((one, id) => mix(one, gates.has(id) ? 1 : others[0], share)),
      nets: from.nets.map((one, id) => mix(one, nets.has(id) ? 1 : others[1], share)),
    };
  };
}

/** Glides from whatever shows now to a step of the recording, with the whole chip in view. */
async function settle({ move }: Scene, at: number, milliseconds: number): Promise<void> {
  const [from, to] = [positions, story.positionsAt(at)];
  const [before, after] = [estimate, story.estimateOf(to)];
  const see = fade(new Set(), new Set(), [1, 1]);
  forget({ keepsFaded: true });
  const look = aim();
  await move(milliseconds, (share) => {
    look(share);
    see(share);
    positions = between(from, to, share);
    estimate = Math.round(before + (after - before) * share);
    draw();
  });
}

// --- 1. The gates come down at random places, in the order of the recording

async function start({ move }: Scene): Promise<void> {
  const [each, fall] = [95, 480]; // milliseconds from one gate to the next, and for the way down
  const { order } = story;
  const goal = story.positionsAt(story.start);
  forget();
  cooled = undefined;
  const look = aim();
  const time = each * (order.length - 1) + fall;
  await move(
    time,
    (share) => {
      look(softly(Math.min(1, 3 * share)));
      const down = order.map((_, i) =>
        softly(Math.min(1, Math.max(0, (share * time - each * i) / fall))),
      );
      const wayOf = new Map(order.map((gate, i) => [gate, down[i]]));
      positions = goal.map((one, id) => (wayOf.get(id as GateId)! > 0 ? one : undefined));
      clear = { ...clear, gates: goal.map((_, id) => wayOf.get(id as GateId)!) };
      lift = new Map(order.flatMap((gate, i) => (down[i] < 1 ? [[gate, 2 * (1 - down[i])]] : [])));
      estimate = story.estimateOf(positions);
      draw();
    },
    evenly,
  );
  say("All gates stand at random places.");
}

// --- 2. The box around a net

/** All nets, the one with the largest box first. */
function netsBySize(): { net: NetId; ends: number }[] {
  const at = story.positionsAt(story.start);
  const size = (net: NetId) => halfAround(story.boxAt(at, net));
  return story.run.chip.layout.design.nets
    .map(({ id, sinks }) => ({ net: id, ends: 1 + sinks.length }))
    .sort((a, b) => size(b.net) - size(a.net) || a.net - b.net);
}
let shownNet: NetId | undefined;

async function showNets(scene: Scene): Promise<void> {
  cooled = undefined;
  await settle(scene, story.start, 600);
  // Three of different sizes. Nets with only two ends are boxes too, but they look less like one.
  const wide = netsBySize().filter(({ ends }) => ends > 2);
  const tour = [wide[1], wide[Math.floor(wide.length / 2)], wide[0]];
  for (const { net } of scene.isStill ? tour.slice(-1) : tour) {
    await showNet(scene, net);
    await scene.wait(1500);
  }
}
async function showNet({ move }: Scene, net: NetId): Promise<void> {
  shownNet = net;
  const { driver, sinks } = story.run.chip.layout.design.nets[net];
  const own = new Set([driver, ...sinks].flatMap((end) => ("gate" in end ? [end.gate] : [])));
  const box = story.boxAt(positions, net);
  const half = halfAround(box);
  const look = aim(closeUp([box], 1500, 9500));
  const see = fade(own, new Set([net]), [0.32, 0.14]);
  const sofar = { rect: box, color: colors.gold, isFilled: true };
  await move(650, (share) => {
    look(share);
    see(share);
    marked = { gates: own, net, strength: share };
    boxes = [{ ...sofar, alpha: share }];
    draw();
  });
  await move(900, (share) => {
    boxes = [{ ...sofar, half: share, label: micrometers(half * share) }];
    draw();
  });
  find("#half").innerHTML = `Here it is <b>${micrometers(half)}</b>.`;
  say(
    `A box surrounds the ${own.size} gates of one net. Half the way around is ${micrometers(half)}.`,
  );
}
find("#next-net").addEventListener("click", () => {
  const all = netsBySize().map(({ net }) => net);
  const next = shownNet === undefined ? 0 : (all.indexOf(shownNet) + 1) % all.length;
  director.play((scene) => showNet(scene, all[next]));
});
/** The gate under the pointer, in the step in which gates can be chosen. */
function gateUnder(event: MouseEvent): GateId | undefined {
  if (step !== "net") return undefined;
  const { left, top } = canvas.getBoundingClientRect();
  const found = chip.gateAt(story.run, positions, event.clientX - left, event.clientY - top);
  return found as GateId | undefined;
}
canvas.addEventListener("pointermove", (event) => {
  canvas.classList.toggle("points", gateUnder(event) !== undefined);
});
canvas.addEventListener("click", (event) => {
  const gate = gateUnder(event);
  if (gate === undefined) return;
  const { nets } = story.run.chip.layout.design;
  const { id } = nets.find(({ driver }) => "gate" in driver && driver.gate === gate)!;
  director.play((scene) => showNet(scene, id));
});

// --- 3. Real moves

let lastMove = 0;

async function showWayOut(scene: Scene): Promise<void> {
  const { step: first } = story.wayOut;
  cooled = shareOf(first);
  setText("#change", "");
  await settle(scene, first - 1, 800);
  await scene.wait(250);
  await showMove(scene, first);
  if (scene.isStill) return; // the button shows the second one
  await scene.wait(1800);
  await showMove(scene, first + 1);
}
/** The place on the thermometer that belongs to a step. */
function shareOf(at: number): number {
  const index = story.coolings.findLastIndex((cooling) => cooling.step <= at);
  return (Math.max(0, index) + 0.5) / story.coolings.length;
}
async function showMove({ move }: Scene, at: number): Promise<void> {
  lastMove = at;
  cooled = shareOf(at);
  const { gates, change } = story.moveAt(at)!;
  const { layout } = story.run.chip;
  const [from, to] = [at - 1, at].map((one) => story.positionsAt(one));
  const [before, after] = [at - 1, at].map((one) => story.run.replay.momentAt(one).estimate);
  const nets = [...new Set(gates.flatMap((gate) => story.netsOf(gate)))];
  const places = gates.flatMap((gate) =>
    [from, to].map((one) => areaOf(layout.design.gates[gate].cell, one[gate]!)),
  );
  const boxesAt = (now: Positions) => nets.map((net) => story.boxAt(now, net));
  const old = boxesAt(from).map((rect) => ({ rect, color: colors.quiet, isDashed: true }));
  const now = change > 0 ? colors.hot : colors.gold;
  const verdict = find("#change");
  verdict.textContent = "";
  delete verdict.dataset["way"];

  positions = from;
  estimate = before;
  marked = { gates: new Set(gates), strength: 0 };
  const look = aim(closeUp(places, 2600, 9000));
  const see = fade(new Set(gates), new Set(nets), [0.42, 0.2]);
  await move(550, (share) => {
    look(share);
    see(share);
    lift = new Map(gates.map((gate) => [gate, share]));
    marked = { ...marked, strength: share };
    boxes = old.map((box) => ({ ...box, alpha: 0.75 * share }));
    draw();
  });
  await move(1050, (share) => {
    positions = between(from, to, share, gates.length > 1 ? 0.2 : 0);
    estimate = Math.round(before + (after - before) * share);
    boxes = [
      ...old.map((box) => ({ ...box, alpha: 0.75 - 0.35 * share })),
      ...boxesAt(positions).map((rect) => ({ rect, color: now, alpha: share })),
    ];
    draw();
  });
  verdict.dataset["way"] = change > 0 ? "longer" : "shorter";
  verdict.innerHTML = `<b>${signed(change)}</b> ${verdictOn(at, change)}`;
  say(
    `${gates.length > 1 ? "Two gates have swapped places" : "A gate has moved"}: ${signed(change)}.`,
  );
  await move(350, (share) => {
    lift = share < 1 ? new Map(gates.map((gate) => [gate, 1 - share])) : new Map();
    draw();
  });
}
function verdictOn(at: number, change: Nm): string {
  const { step: first, alone } = story.wayOut;
  if (at === first + 1) return `Shorter. Alone, this move would have cost ${signed(alone)}.`;
  if (change < 0) return "Shorter, so it stays.";
  if (change === 0) return "No change, so it stays.";
  const { temperature } = story.run.replay.momentAt(at);
  return temperature >= HOT
    ? "Longer, but it stays: the chip is still hot."
    : "Longer, but it stays: a little heat is left.";
}
find("#next-move").addEventListener("click", () => {
  const next = story.nextMove(lastMove);
  director.play((scene) => showMove(scene, next));
});

// --- 4. Cooling

const coolingButton = find("#cooling");
/** Shows the chip at the end of a temperature. `follow` says how much of the way there the gates go at once. */
function coolTo(share: number, follow = 1): void {
  const { index, step: at } = story.coolingAt(share);
  cooled = share;
  lastMove = at;
  positions = between(positions, story.positionsAt(at), follow);
  estimate = story.run.replay.momentAt(at).estimate;
  draw();
  coolingButton.textContent =
    director.isPlaying && step === "cool"
      ? "Pause"
      : index === story.coolings.length - 1
        ? "Play again"
        : "Play";
}
async function cool({ move }: Scene, from: number): Promise<void> {
  let last = from;
  await move(
    COOLING * (1 - from),
    (share) => {
      const now = from + (1 - from) * share;
      // The gates follow the recording as fast as an eye can. In the end they stand where it says.
      const follow = 1 - 0.55 ** (((now - last) * COOLING) / 17);
      last = now;
      coolTo(now, share < 1 ? follow : 1);
    },
    evenly,
  );
  say("It is cold, and all gates have their final places.");
}
async function coolAll(scene: Scene): Promise<void> {
  cooled = 0;
  await settle(scene, story.start, 700);
  await cool(scene, 0);
}
coolingButton.addEventListener("click", () => {
  if (director.isPlaying) {
    director.stop();
    coolTo(cooled ?? 0);
  } else if (cooled === undefined || story.coolingAt(cooled).index === story.coolings.length - 1) {
    director.play(coolAll);
  } else {
    const from = cooled;
    director.play((scene) => cool(scene, from));
  }
});
director.onChange = () => {
  if (step === "cool") coolTo(cooled ?? 0, 0);
};

/** Goes to a place on the thermometer by hand. */
function heatTo(share: number): void {
  director.stop();
  forget();
  target = undefined;
  chip.camera = camera();
  coolTo(Math.min(1, Math.max(0, share)));
  say("The gates at this temperature.");
}
listenToSlider(thermometer, (event) => {
  const { left, top, width, height } = thermometer.getBoundingClientRect();
  // On phones it lies on its side, with the hot end on the right.
  heatTo(isNarrow.matches ? 1 - (event.clientX - left) / width : (event.clientY - top) / height);
});
thermometer.addEventListener("keydown", (event) => {
  const { length } = story.coolings;
  const { index } = story.coolingAt(cooled ?? 0);
  const to: Record<string, number> = {
    ArrowUp: index - 1,
    ArrowRight: index - 1,
    ArrowDown: index + 1,
    ArrowLeft: index + 1,
    PageUp: index - 20,
    PageDown: index + 20,
    End: 0,
    Home: length - 1,
  };
  if (!(event.key in to) || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  heatTo((Math.min(length - 1, Math.max(0, to[event.key])) + 0.5) / length);
});

// --- 5. The random start and the result, side by side

async function result(scene: Scene): Promise<void> {
  cooled = 1;
  await settle(scene, story.end, 500);
  const sweep = (from: number, to: number, milliseconds: number) =>
    scene.move(milliseconds, (share) => {
      split = from + (to - from) * share;
      draw();
    });
  await sweep(1, 0.2, 1300);
  await sweep(0.2, 0.5, 900);
  say("On the left the random start, and on the right the result.");
}
function splitAt(share: number): void {
  director.stop();
  positions = story.positionsAt(story.end);
  estimate = story.coolings.at(-1)!.estimate;
  split = Math.min(1, Math.max(0, share));
  draw();
}
listenToSlider(compare, (event) => {
  const { scale, left } = chip.frame;
  const inside = event.clientX - compare.getBoundingClientRect().left - left;
  splitAt(inside / (scale * wholeChip(story.run).x2));
});
line.addEventListener("keydown", (event) => {
  const now = split ?? 0.5;
  const to: Record<string, number> = {
    ArrowLeft: now - 0.04,
    ArrowDown: now - 0.04,
    ArrowRight: now + 0.04,
    ArrowUp: now + 0.04,
    Home: 0,
    End: 1,
  };
  if (!(event.key in to) || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  splitAt(to[event.key]);
});

/** Calls `drag` while a mouse or a finger drags an element, and once for a click or a tap. */
function listenToSlider(element: HTMLElement, drag: (event: PointerEvent) => void): void {
  let pointer: { id: number; x: number; drags: boolean } | undefined;
  element.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    // A finger may still want to scroll the page.
    const drags = event.pointerType !== "touch" || getComputedStyle(element).touchAction === "none";
    pointer = { id: event.pointerId, x: event.clientX, drags };
    if (drags) {
      element.setPointerCapture(event.pointerId);
      drag(event);
    }
  });
  element.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer?.id) return;
    pointer.drags ||= Math.abs(event.clientX - pointer.x) > 8;
    if (pointer.drags) drag(event);
  });
  element.addEventListener("pointerup", (event) => {
    if (event.pointerId !== pointer?.id) return;
    drag(event);
    pointer = undefined;
  });
  element.addEventListener("pointercancel", () => (pointer = undefined));
}

// --- Going through the steps

const SCENES: Record<string, (scene: Scene) => Promise<void>> = {
  start,
  net: showNets,
  swap: showWayOut,
  cool: coolAll,
  result,
};
function enter(name: string): void {
  step = name;
  // Whatever the visitor sees first, the gates have to be somewhere.
  if (positions.length === 0) positions = story.positionsAt(story.start);
  director.play(SCENES[name]);
}

let seed = 1;
const builder = new Builder();
function build(next: number, onDone: () => void): void {
  builder.build(next, {
    onDone: ({ chip: built }) => {
      seed = next;
      story = new PlacingStory(new ChipRun(built));
      const { coolings } = story;
      const [first, last] = [coolings[0].estimate, story.run.chip.stats.estimate];
      setText("#before", `Start: ${micrometers(first, 0)}`);
      setText("#after", `Result: ${micrometers(last, 0)}`);
      setText("#saved", `${Math.round(100 * (1 - last / first))}%`);
      shownNet = undefined;
      find("#stopped").hidden = true;
      onDone();
    },
    onFailed: ({ report }) => {
      const stopped = find("#stopped");
      stopped.textContent = `The build stopped. ${report.message}`;
      stopped.hidden = false;
      page.dataset["failed"] = "true";
    },
  });
}
find("#another").addEventListener("click", () => {
  build(seed + 1, () => {
    director.play(start);
  });
});

build(seed, () => {
  forget();
  page.dataset["ready"] = "true";
  chip.camera = camera();
  followSteps(root, enter);
  const redraw = () => {
    if (director.isPlaying) return; // the next picture knows the new size
    chip.camera = camera();
    draw();
  };
  new ResizeObserver(redraw).observe(canvas);
  addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
});
