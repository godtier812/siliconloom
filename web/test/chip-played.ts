/**
 * A second reading of a recorded build, for the page tests. It goes through the raw numbers of the
 * recording from the start, and uses neither the engine's replay nor any code of the page. The meaning of
 * each kind of event is written down in engine/src/chip/recording.ts.
 */
import {
  buildChip,
  type ChipResult,
  inputBits,
  readDesign,
  readFactory,
} from "@siliconloom/engine";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import shown from "../../designs/shown.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };

const design = readDesign(adder4, readFactory(sky130));
const signals = shown.studio.inputs.map((numbers) => inputBits(design, numbers));
const chips = new Map<number, ChipResult>();

/** The adder that the studio builds for a seed. */
export function chipFor(seed: number): ChipResult {
  const known = chips.get(seed);
  if (known !== undefined) return known;
  const chip = buildChip({ design: adder4, factory: sky130, seed, record: true, signals });
  chips.set(seed, chip);
  return chip;
}

export interface PlayedPiece {
  net: number;
  /** 0 for li1, 1 for met1, and so on. For a via, the lower of its two layers. */
  layer: number;
  isVia: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Played {
  stage: "read" | "floorplan" | "place" | "route" | "check" | "signals";
  /** Site and row of each gate, or -1. */
  gates: { site: number; row: number }[];
  /** All metal that exists now. */
  pieces: PlayedPiece[];
  values: number[];
  estimate: number;
  temperature: number;
  moves: number;
  round: number;
}

const STAGES = ["read", "floorplan", "place", "route", "check", "signals"] as const;

/** The state after `time` steps, played from the start. */
export function playedTo(seed: number, time: number): Played {
  const { log, layout } = chipFor(seed);
  const { kinds, starts, values } = log!;
  const state: Played = {
    stage: "read",
    gates: layout.design.gates.map(() => ({ site: -1, row: -1 })),
    pieces: [],
    values: layout.design.nets.map(() => -1),
    estimate: 0,
    temperature: 0,
    moves: 0,
    round: 0,
  };
  for (let i = 0; i < time; i++) {
    const v = [...values.slice(starts[i], starts[i + 1])];
    const kind = kinds[i];
    if (kind === 0) state.stage = STAGES[v[0]];
    else if (kind === 1 || kind === 3) state.gates[v[0]] = { site: v[1], row: v[2] };
    if (kind === 2) [state.temperature, state.estimate] = v;
    if (kind === 3) state.estimate = v[3];
    if (kind === 4) {
      [state.gates[v[0]], state.gates[v[1]]] = [state.gates[v[1]], state.gates[v[0]]];
      state.estimate = v[2];
    }
    if (kind === 3 || kind === 4) state.moves++;
    if (kind === 5) state.round = v[0];
    if (kind === 6) state.pieces = state.pieces.filter(({ net }) => net !== v[0]);
    if (kind === 7 || kind === 8) {
      const [net, , layer, x1, y1] = v;
      const [x2, y2] = kind === 7 ? [v[5], v[6]] : [x1, y1];
      state.pieces.push({ net, layer, isVia: kind === 8, x1, y1, x2, y2 });
    }
    if (kind === 11) state.values[v[0]] = v[1];
  }
  return state;
}

/** The length of wire on met1 to met4, in nanometers. */
export function lengthsOf({ pieces }: Played): number[] {
  const sum = [0, 0, 0, 0];
  for (const { isVia, layer, x1, y1, x2, y2 } of pieces) {
    if (!isVia) sum[layer - 1] += Math.abs(x2 - x1) + Math.abs(y2 - y1);
  }
  return sum;
}

/** The places that several nets use, as "layer x y". */
export function conflictsOf({ pieces }: Played): string[] {
  const users = new Map<string, Set<number>>();
  const use = (net: number, layer: number, x: number, y: number) => {
    if (layer === 0) return; // two nets never share the pin of a gate
    const key = `${layer} ${x} ${y}`;
    users.set(key, (users.get(key) ?? new Set()).add(net));
  };
  for (const { net, layer, isVia, x1, y1, x2, y2 } of pieces) {
    if (isVia) {
      use(net, layer, x1, y1);
      use(net, layer + 1, x1, y1);
      continue;
    }
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x += 460) {
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y += 340) use(net, layer, x, y);
    }
  }
  return [...users].filter(([, nets]) => nets.size > 1).map(([key]) => key);
}

/**
 * Some steps that draw a long upright wire on met2, with the middle of that wire. In this chip nothing lies
 * above met2, so the wire has to show there from that step on, and not before.
 */
export function wireSteps(seed: number): { step: number; x: number; y: number }[] {
  const { kinds, starts, values } = chipFor(seed).log!;
  return [...kinds.keys()].flatMap((i) => {
    if (kinds[i] !== 7) return [];
    const [, , layer, x1, y1, x2, y2] = values.slice(starts[i], starts[i + 1]);
    if (layer !== 2 || Math.abs(y2 - y1) < 3000) return [];
    const at = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    // Not where another wire of met2 lies already, or a via, or the sign for a conflict.
    const state = playedTo(seed, i);
    const isNear = (x: number, low: number, high: number) =>
      Math.abs(x - at.x) < 800 && low - 900 < at.y && high + 900 > at.y;
    const isTaken =
      state.pieces.some(
        (piece) =>
          (piece.isVia ? piece.layer === 1 : piece.layer === 2) &&
          Math.abs(piece.x1 - at.x) < 300 &&
          isNear(piece.x1, Math.min(piece.y1, piece.y2), Math.max(piece.y1, piece.y2)),
      ) ||
      [...conflictsOf(state), ...conflictsOf(playedTo(seed, i + 1))].some((key) => {
        const [, x, y] = key.split(" ").map(Number);
        return isNear(x, y, y);
      });
    return isTaken ? [] : [{ step: i + 1, ...at }];
  });
}

/** The first step of a stage, which announces it, and its last step. */
export function stageOf(seed: number, stage: Played["stage"]): { first: number; last: number } {
  const { kinds, starts, values } = chipFor(seed).log!;
  const marks = [...kinds.keys()].filter((i) => kinds[i] === 0);
  const at = marks.findIndex((i) => STAGES[values[starts[i]]] === stage);
  return { first: marks[at] + 1, last: marks[at + 1] ?? kinds.length };
}
