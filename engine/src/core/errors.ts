/**
 * Errors that the engine raises on purpose, because it cannot build what it was given. Each has a code
 * for programs, a plain sentence for people and, if known, the place.
 */
import type { Point } from "./types.ts";

export type ErrorCode =
  | "bad-data"
  | "loop"
  | "no-driver"
  | "no-gates"
  | "no-path"
  | "no-reader"
  | "no-room"
  | "same-name"
  | "too-many-rounds"
  | "two-drivers"
  | "unconnected-pin"
  | "unknown-cell"
  | "unknown-pin";

/** What the error is about, by name, and where on the chip it is. */
export interface ErrorPlace {
  readonly gate?: string;
  readonly pin?: string;
  readonly net?: string;
  readonly port?: string;
  readonly at?: Point;
}

export class EngineError extends Error {
  override readonly name = "EngineError";
  readonly code: ErrorCode;
  readonly place: ErrorPlace | undefined;

  constructor(code: ErrorCode, message: string, place?: ErrorPlace) {
    super(message);
    this.code = code;
    this.place = place;
  }
}

/** An error as plain data. A worker can send this to the page, but a sent Error loses its own fields. */
export interface ErrorReport {
  readonly code: ErrorCode | "engine-mistake";
  readonly message: string;
  readonly place?: ErrorPlace;
}

/** Describes anything that was thrown. Whatever is not an EngineError is a mistake in the engine. */
export function reportOf(thrown: unknown): ErrorReport {
  if (thrown instanceof EngineError) {
    const { code, message, place } = thrown;
    return place === undefined ? { code, message } : { code, message, place };
  }
  const message = thrown instanceof Error ? thrown.message : String(thrown);
  return { code: "engine-mistake", message: `The engine made a mistake: ${message}` };
}
