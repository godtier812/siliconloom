/** The engine's front door: everything the website may use is exported here. */
export {
  buildChip,
  type BuildOptions,
  type ChipResult,
  type ChipStats,
  hashOfChip,
} from "./chip/build.ts";
export { ChipReplay, type Moment, type Piece, type Stage, STAGES } from "./chip/recording.ts";
export { readDesign } from "./core/design.ts";
export { EngineError, type ErrorReport, reportOf } from "./core/errors.ts";
export { type EventLog, type LogEvent, Player } from "./core/eventlog.ts";
export { readFactory } from "./core/factory.ts";
export type * from "./core/types.ts";
export { inputBits, simulateWithCuts, UNKNOWN } from "./simulate/logic.ts";
export { checkLayout } from "./verify/check.ts";
export {
  applyToyEvent,
  runToy,
  TOY_DOTS,
  TOY_RADIUS,
  TOY_STEPS,
  type ToyResult,
} from "./toy/settling-dots.ts";
