/** TOY PAGE: connects the replay to the controls. No chip stage is involved. */
import { TOY_DOTS, TOY_STEPS } from "@siliconloom/engine";
import saved from "../../../engine/test/expected/toy-results.json";
import { drawHash } from "../player/canvas.ts";
import { color, find, showHash, write } from "../player/dom.ts";
import { type Now, Player } from "../player/player.ts";
import { SeedBox } from "../player/seed.ts";
import { styled } from "../player/styled.ts";
import { EvenTrack } from "../player/track.ts";
import { Cloth, type Colors, Picture } from "./draw.ts";
import { count, GROUPS, Replay } from "./replay.ts";

await styled();

/** At normal speed the whole run takes 8 seconds. */
const TRACK = new EvenTrack(TOY_STEPS, 8000);

const root = find("#player");
const timeline = find("#timeline");
const [picture, cloth, square] = ["#picture", "#cloth", "#square"].map((id) =>
  find<HTMLCanvasElement>(id),
);
const counters = [...document.querySelectorAll("[data-count]")];

const colors: Colors = {
  background: color("--background"),
  text: color("--text"),
  quiet: color("--thread"),
  groups: ["--far", "--near", "--close", "--there"].map(color),
  pink: color("--pink"),
};
const thePicture = new Picture(picture, colors);
const theCloth = new Cloth(cloth, colors);

let replay: Replay;

// --- Showing the current step

/** How far the first and the last step are from the ends of the timeline. */
const edge = () => parseFloat(getComputedStyle(timeline).getPropertyValue("--edge"));

function show({ step: time, playing, spoken }: Now): string {
  const state = replay.stateAt(time);
  const counts = count(replay.groupsIn(state));
  const turn = replay.lastTurn(time);
  const marked = playing || time === TOY_STEPS ? undefined : turn;
  find("#pink").hidden = !thePicture.draw(replay, state, marked).pink;
  const size = theCloth.draw(replay, time, edge());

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
  if (spoken) {
    picture.setAttribute(
      "aria-label",
      `${step}. Far from the ring: ${counts[0]} dots. Near: ${counts[1]}. Close: ${counts[2]}. At the ring: ${counts[3]}.`,
    );
  }
  return `${step}. ${there}`;
}

const player = new Player(TRACK, { root, bigStep: 100, show });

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
  replay = new Replay(seed);
  seedBox.show(seed);

  const { positionsHash } = replay.result;
  showHash(positionsHash);
  const { text, state } = verdict(replay);
  find("#verdict").textContent = text;
  find("#verdict").dataset.state = state;
  drawHash(square, positionsHash, colors);
  player.load(TRACK, options);
}

// --- Controls

const seedBox = new SeedBox("The run", (seed) => {
  load(seed);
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

// --- Start

function redraw(): void {
  drawHash(square, replay.result.positionsHash, colors);
  player.redraw();
}

try {
  load(1, { wait: true });
  new ResizeObserver(redraw).observe(root);
  addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
  document.documentElement.dataset.ready = "true";
} catch (error) {
  find("#problem").textContent =
    `The toy could not start. ${error instanceof Error ? error.message : String(error)}`;
  throw error;
}
