/** PLACEMENT PAGE: replays only the stage that gives the gates their places. */
import type { Nm } from "@siliconloom/engine";
import { Builder, type Built } from "../chip/builder.ts";
import { ChipCloth } from "../chip/cloth.ts";
import { ChipPicture } from "../chip/draw.ts";
import { chipColors, chipFonts, clothColors } from "../chip/look.ts";
import { ChipRun, inMicrometers } from "../chip/run.ts";
import { find, setText, write } from "../player/dom.ts";
import { type Now, Player } from "../player/player.ts";
import { SeedBox } from "../player/seed.ts";
import { styled } from "../player/styled.ts";
import { EvenTrack } from "../player/track.ts";

/** How long the stage takes at normal speed, in milliseconds. */
const DURATION = 9000;

const page = document.documentElement;
page.dataset["started"] = "true";
await styled();
await chipFonts();

const root = find("#player");
const timeline = find("#timeline");
const picture = new ChipPicture(find<HTMLCanvasElement>("#picture"), chipColors());
const cloth = new ChipCloth(find<HTMLCanvasElement>("#cloth"), clothColors());
/** The page asks how often a move stays that makes the wires this much longer. */
const example: Nm = Number(find("#chance").dataset["longer"]);

let run: ChipRun;
let track = new EvenTrack(1, DURATION);
/** Placing begins after this step of the whole recording. */
let before = 0;

const edge = () => parseFloat(getComputedStyle(timeline).getPropertyValue("--edge"));

function show({ step, share, playing, spoken }: Now): string {
  const at = before + step;
  const { estimate, temperature, moves } = run.replay.momentAt(at);
  picture.draw(run, at, !playing);
  const { estimatePerStitch } = cloth.draw(
    run,
    share,
    edge(),
    (place) => before + track.stepAt(place),
  );
  setText(
    "#about-cloth",
    `The height of the cloth is the wire estimate, and one stitch stands for ${inMicrometers(estimatePerStitch)} µm. Drag it to replay.`,
  );

  const isCooling = temperature > 0; // before that, the gates only get their random places
  setText("#estimate", isCooling ? `${inMicrometers(estimate)} µm` : "–");
  setText(
    "#temperature",
    isCooling ? `${inMicrometers(temperature, temperature < 1000 ? 2 : 1)} µm` : "–",
  );
  const percent = 100 * Math.exp(-example / temperature);
  setText("#chance", isCooling ? (percent < 1 ? "under 1%" : `${Math.round(percent)}%`) : "–");
  setText("#moves", write(moves));

  const where = `Step ${write(step)} of ${write(track.length)}`;
  const what = step === 0 ? "The empty chip." : run.describe(at);
  setText("#step", where);
  setText("#there", what);
  if (spoken) find("#picture").setAttribute("aria-label", `Picture of the chip. ${what}`);
  return `${where}. ${what}`;
}

const player = new Player(track, { root, bigStep: 100, show });

function showBuilt({ chip }: Built, options?: { wait: boolean }): void {
  run = new ChipRun(chip);
  const { start, end } = run.replay.stages.find(({ stage }) => stage === "place")!;
  before = start;
  track = new EvenTrack(end - start, DURATION);
  find("#stopped").hidden = true;
  page.dataset["ready"] = "true";
  player.load(track, options);
}

const builder = new Builder();
function build(seed: number, options?: { wait: boolean }): void {
  seedBox.show(seed);
  builder.build(seed, {
    onStage: () => undefined,
    onDone: (built) => {
      showBuilt(built, options);
    },
    onFailed: ({ report }) => {
      const stopped = find("#stopped");
      stopped.textContent = `The build stopped. ${report.message}`;
      stopped.hidden = false;
    },
  });
}
const seedBox = new SeedBox("The chip", (seed) => {
  build(seed);
});

const redraw = () => {
  if (page.dataset["ready"] !== undefined) player.redraw();
};
new ResizeObserver(redraw).observe(root);
addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
build(1, { wait: true });
