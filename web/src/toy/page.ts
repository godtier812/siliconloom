/** TOY PAGE: connects the replay to the controls. No chip stage is involved. */
import { TOY_DOTS, TOY_STEPS } from "@siliconloom/engine";
import saved from "../../../engine/test/expected/toy-results.json";
import { Cloth, type Colors, drawHash, Picture } from "./draw.ts";
import { Playback } from "./playback.ts";
import { count, GROUPS, Replay } from "./replay.ts";
import { parseSeed } from "./seed.ts";

/** Page Up and Page Down on the timeline. */
const BIG_STEP = 100;
/** A finger must move this far sideways before it drags the timeline. */
const SLOP = 8;

const find = <T extends Element = HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page has no ${selector}.`);
  return element;
};
const write = (number: number) => number.toLocaleString("en-US");

const player = find("#player");
const timeline = find("#timeline");
const handle = find("#handle");
const playButton = find<HTMLButtonElement>("#play");
const speedMenu = find<HTMLSelectElement>("#speed");
const seedBox = find<HTMLInputElement>("#seed");
const seedProblem = find("#seed-problem");
const [picture, cloth, square] = ["#picture", "#cloth", "#square"].map((id) =>
  find<HTMLCanvasElement>(id),
);
const counters = [...document.querySelectorAll("[data-count]")];

const look = getComputedStyle(document.documentElement);
const color = (name: string) => look.getPropertyValue(name).trim();
const colors: Colors = {
  background: color("--background"),
  text: color("--text"),
  quiet: color("--thread"),
  groups: ["--far", "--near", "--close", "--there"].map(color),
  pink: color("--pink"),
};
const thePicture = new Picture(picture, colors);
const theCloth = new Cloth(cloth, colors);

const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
const playback = new Playback(TOY_STEPS);
let replay: Replay;

/** How far the first and the last step are from the ends of the timeline. */
const edge = () => parseFloat(getComputedStyle(timeline).getPropertyValue("--edge"));

// --- Showing the current step

let frame = 0;
let before = 0;
let spokenAt = 0;

function show(now = performance.now()): void {
  const { time, playing } = playback;
  const state = replay.stateAt(time);
  const counts = count(replay.groupsIn(state));
  const turn = replay.lastTurn(time);
  const marked = playing || time === TOY_STEPS ? undefined : turn;
  find("#pink").hidden = !thePicture.draw(replay, state, marked).pink;
  const size = theCloth.draw(replay, time, edge());
  const x = edge() + (time / TOY_STEPS) * (timeline.clientWidth - 2 * edge());
  handle.style.transform = `translateX(${x}px)`;

  counters.forEach((counter, group) => (counter.textContent = String(counts[group])));
  const step = `Step ${write(time)} of ${write(TOY_STEPS)}`;
  const there = `${counts[3]} of ${TOY_DOTS} dots have ${GROUPS[3].range} to go.`;
  find("#step").textContent = step;
  find("#there").textContent = there;
  find("#turn").textContent =
    turn === undefined
      ? "No dot has moved yet."
      : `Dot ${turn + 1} had the last turn${marked === undefined ? "." : " (white circle)."}`;
  find("#stitch").textContent =
    `One stitch is about ${size.dotsPerRow} dots, and one column is ${size.stepsPerStitch} steps.`;

  player.dataset.playing = String(playing);
  find("#play-label").textContent = playing ? "Pause" : time === TOY_STEPS ? "Replay" : "Play";
  // Screen readers get a calm version: at most one update per second while playing.
  if (!playing || now - spokenAt > 1000) {
    spokenAt = now;
    timeline.setAttribute("aria-valuenow", String(time));
    timeline.setAttribute("aria-valuetext", `${step}. ${there}`);
    picture.setAttribute(
      "aria-label",
      `${step}. Far from the ring: ${counts[0]} dots. Near: ${counts[1]}. Close: ${counts[2]}. At the ring: ${counts[3]}.`,
    );
  }
}

function run(now: number): void {
  const passed = now - before;
  before = now;
  const { time } = playback;
  playback.advance(passed);
  if (playback.time !== time || !playback.playing) show(now);
  frame = playback.playing ? requestAnimationFrame(run) : 0;
}

function play(options?: { wait: boolean }): void {
  playback.stills = lessMotion.matches;
  playback.speed = Number(speedMenu.value);
  playback.play(options);
  before = performance.now();
  spokenAt = -Infinity; // a new start is worth telling at once
  if (frame === 0) frame = requestAnimationFrame(run);
  show();
}

function pause(): void {
  playback.pause();
  show();
}

function jump(time: number): void {
  playback.jump(time);
  show();
}

function toggle(): void {
  if (playback.playing) pause();
  else play();
}

// --- Runs and their hashes

const savedSeeds = Object.keys(saved)
  .filter((key) => key.startsWith("seed "))
  .map((key) => key.slice("seed ".length));

function verdict({ seed, result }: Replay): { text: string; state: "same" | "different" | "none" } {
  const expected = (saved as Record<string, string | { positions: string; exact: string }>)[
    `seed ${seed}`
  ];
  if (typeof expected !== "object") {
    return { text: `Seed ${seed} has no saved result to compare with.`, state: "none" };
  }
  const different = [
    result.positionsHash !== expected.positions && "the final positions",
    result.exactHash !== expected.exact && "the exact values before rounding",
  ].filter(Boolean);
  return different.length === 0
    ? { text: `Same as the saved result for seed ${seed}.`, state: "same" }
    : {
        text: `Different from the saved result for seed ${seed}: ${different.join(" and ")}!`,
        state: "different",
      };
}

function load(seed: number, options?: { wait: boolean }): void {
  playback.jump(0);
  replay = new Replay(seed);
  seedBox.value = String(seed);
  seedProblem.textContent = "";
  seedBox.removeAttribute("aria-invalid");

  const { positionsHash } = replay.result;
  find("#hash").replaceChildren(
    ...positionsHash.match(/.{8}/g)!.map((part) => {
      const span = document.createElement("span");
      span.textContent = part;
      return span;
    }),
  );
  const { text, state } = verdict(replay);
  find("#verdict").textContent = text;
  find("#verdict").dataset.state = state;
  drawHash(square, positionsHash, colors);

  // Someone who asked for less motion sees the finished run, and starts it only by choice.
  if (lessMotion.matches) jump(TOY_STEPS);
  else play(options);
}

// --- Controls

playButton.addEventListener("click", toggle);
find("#back").addEventListener("click", () => jump(playback.time - 1));
find("#next").addEventListener("click", () => jump(playback.time + 1));
speedMenu.addEventListener("change", () => (playback.speed = Number(speedMenu.value)));

find("#controls").addEventListener("submit", (event) => {
  event.preventDefault();
  const seed = parseSeed(seedBox.value);
  if (seed === undefined) {
    seedBox.setAttribute("aria-invalid", "true");
    seedProblem.textContent = `The seed must be a whole number from 0 to ${write(Number.MAX_SAFE_INTEGER)}, without commas. The run did not change.`;
  } else {
    load(seed);
  }
});

find("#saved-seeds").append(
  ...savedSeeds.map((seed) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = seed;
    button.setAttribute("aria-label", `Run seed ${seed}`);
    button.addEventListener("click", () => load(Number(seed)));
    return button;
  }),
);

// Safari does not focus a button that is clicked, but the keys below need the focus. The browser
// also sends a click, with detail 0, when someone presses Enter in the seed box. That one must
// leave the focus where it is.
player.addEventListener("click", (event) => {
  if (event.detail === 0) return;
  (event.target as Element).closest("button")?.focus({ preventScroll: true });
});

// Keys work while something in the player has the focus. Everywhere else they scroll the page.
player.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target as Element;
  if (target.matches("input, select")) return;
  const onTimeline = target === timeline;
  const { time } = playback;
  const actions: Record<string, (() => unknown) | false> = {
    ArrowLeft: () => jump(time - 1),
    ArrowRight: () => jump(time + 1),
    // On a button, Space presses the button. Holding it down must not switch back and forth.
    " ": onTimeline && (() => event.repeat || toggle()),
    ArrowDown: onTimeline && (() => jump(time - 1)),
    ArrowUp: onTimeline && (() => jump(time + 1)),
    PageDown: onTimeline && (() => jump(time - BIG_STEP)),
    PageUp: onTimeline && (() => jump(time + BIG_STEP)),
    Home: onTimeline && (() => jump(0)),
    End: onTimeline && (() => jump(TOY_STEPS)),
  };
  const action = actions[event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

// --- Dragging the timeline

/** The pointer that is down, and whether it drags already. A finger may still want to scroll. */
let pointer: { id: number; startX: number; drags: boolean } | undefined;

function seek(event: PointerEvent): void {
  const { left, width } = timeline.getBoundingClientRect();
  jump(((event.clientX - left - edge()) / (width - 2 * edge())) * TOY_STEPS);
}

timeline.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return; // Ctrl opens a menu
  const drags = event.pointerType !== "touch";
  pointer = { id: event.pointerId, startX: event.clientX, drags };
  if (drags) {
    timeline.setPointerCapture(event.pointerId); // a finger is captured by itself
    seek(event);
  }
});
timeline.addEventListener("pointermove", (event) => {
  if (event.pointerId !== pointer?.id) return;
  pointer.drags ||= Math.abs(event.clientX - pointer.startX) > SLOP;
  if (pointer.drags) seek(event);
});
timeline.addEventListener("pointerup", (event) => {
  if (event.pointerId !== pointer?.id) return;
  seek(event); // also a tap without any movement
  pointer = undefined;
});
// The browser took the finger over to scroll the page.
timeline.addEventListener("pointercancel", () => (pointer = undefined));

// --- Start

function redraw(): void {
  drawHash(square, replay.result.positionsHash, colors);
  show();
}

try {
  load(1, { wait: true });
  new ResizeObserver(redraw).observe(player);
  addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
  // After "back", a browser may restore the menu without telling the page.
  addEventListener("pageshow", () => (playback.speed = Number(speedMenu.value)));
  lessMotion.addEventListener("change", () => {
    playback.stills = lessMotion.matches;
    if (lessMotion.matches) pause();
  });
  document.documentElement.dataset.ready = "true";
} catch (error) {
  find("#problem").textContent =
    `The toy could not start. ${error instanceof Error ? error.message : String(error)}`;
  throw error;
}
