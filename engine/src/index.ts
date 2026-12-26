/** The engine's front door: everything the website may use is exported here. */
export { type EventLog, type LogEvent, Player } from "./core/eventlog.ts";
export {
  applyToyEvent,
  runToy,
  TOY_DOTS,
  TOY_RADIUS,
  TOY_STEPS,
  type ToyResult,
} from "./toy/settling-dots.ts";
