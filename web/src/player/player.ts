/**
 * Connects a replay to its controls: buttons, keys, mouse, fingers and screen readers. Every page with a
 * timeline uses this. What a step looks like is up to the page.
 */
import { Playback } from "./playback.ts";
import type { Track } from "./track.ts";

/** A finger must move this far sideways before it drags the timeline. */
const SLOP = 8;
/** While a run plays, screen readers hear about it this often, in milliseconds. */
const SPOKEN_EVERY = 1000;

export interface Now {
  readonly step: number;
  /** The place on the timeline, from 0 to 1. */
  readonly share: number;
  readonly playing: boolean;
  /** Whether texts that only screen readers use should change too. While playing, they rarely do. */
  readonly spoken: boolean;
}

export interface PlayerOptions {
  /** The part of the page that holds the timeline and all controls. */
  readonly root: HTMLElement;
  /** Page Up and Page Down on the timeline go this many steps. */
  readonly bigStep: number;
  /** Shows a step, and returns it in words for screen readers. */
  readonly show: (now: Now) => string;
  /** The step for each of the keys 1 to 9, if they do anything on this page. */
  readonly steps?: () => readonly number[];
}

export class Player {
  readonly #options: PlayerOptions;
  readonly #timeline: HTMLElement;
  readonly #handle: HTMLElement;
  readonly #label: HTMLElement;
  readonly #speed: HTMLSelectElement;
  readonly #lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
  #playback: Playback;
  #frame = 0;
  #before = 0;
  #spokenAt = 0;
  /** The pointer that is down, and whether it drags already. A finger may still want to scroll. */
  #pointer: { id: number; startX: number; drags: boolean } | undefined;

  constructor(track: Track, options: PlayerOptions) {
    const find = <T extends HTMLElement>(selector: string): T => {
      const element = options.root.querySelector<T>(selector);
      if (!element) throw new Error(`The player has no ${selector}.`);
      return element;
    };
    this.#options = options;
    this.#playback = new Playback(track);
    this.#timeline = find("#timeline");
    this.#handle = find("#handle");
    this.#label = find("#play-label");
    this.#speed = find<HTMLSelectElement>("#speed");
    find("#play").addEventListener("click", () => {
      this.toggle();
    });
    find("#back").addEventListener("click", () => {
      this.jump(this.step - 1);
    });
    find("#next").addEventListener("click", () => {
      this.jump(this.step + 1);
    });
    const readSpeed = () => {
      this.#playback.speed = Number(this.#speed.value);
    };
    this.#speed.addEventListener("change", readSpeed);
    // After "back", a browser may restore the menu without telling the page.
    addEventListener("pageshow", readSpeed);
    this.#lessMotion.addEventListener("change", () => {
      this.#playback.stills = this.#lessMotion.matches;
      if (this.#lessMotion.matches) this.pause();
    });
    this.#listenToKeys();
    this.#listenToPointers();
  }

  get step(): number {
    return this.#playback.time;
  }

  /** Starts a new run. Someone who asked for less motion sees its end, and plays it only by choice. */
  load(track: Track, options?: { wait: boolean }): void {
    this.#playback = new Playback(track);
    this.#timeline.setAttribute("aria-valuemax", String(track.length));
    if (this.#lessMotion.matches) this.jump(track.length);
    else this.play(options);
  }

  play(options?: { wait: boolean }): void {
    this.#playback.stills = this.#lessMotion.matches;
    this.#playback.speed = Number(this.#speed.value);
    this.#playback.play(options);
    this.#before = performance.now();
    this.#spokenAt = -Infinity; // a new start is worth telling at once
    if (this.#frame === 0) this.#frame = requestAnimationFrame(this.#run);
    this.redraw();
  }

  pause(): void {
    this.#playback.pause();
    this.redraw();
  }

  toggle(): void {
    if (this.#playback.playing) this.pause();
    else this.play();
  }

  jump(step: number): void {
    this.#playback.jump(step);
    this.redraw();
  }

  redraw(at = performance.now()): void {
    const { time: step, share, playing, track } = this.#playback;
    const spoken = !playing || at - this.#spokenAt > SPOKEN_EVERY;
    const words = this.#options.show({ step, share, playing, spoken });
    this.#moveHandle();
    this.#options.root.dataset["playing"] = String(playing);
    this.#label.textContent = playing ? "Pause" : step === track.length ? "Replay" : "Play";
    if (!spoken) return;
    this.#spokenAt = at;
    this.#timeline.setAttribute("aria-valuenow", String(step));
    this.#timeline.setAttribute("aria-valuetext", words);
  }

  /** How far the first and the last step are from the ends of the timeline. */
  #edge(): number {
    return parseFloat(getComputedStyle(this.#timeline).getPropertyValue("--edge"));
  }

  #moveHandle(): void {
    const edge = this.#edge();
    const x = edge + this.#playback.share * (this.#timeline.clientWidth - 2 * edge);
    this.#handle.style.transform = `translateX(${x}px)`;
  }

  #run = (now: number): void => {
    const { time } = this.#playback;
    this.#playback.advance(now - this.#before);
    this.#before = now;
    if (this.#playback.time !== time || !this.#playback.playing) this.redraw(now);
    else this.#moveHandle(); // between two steps, nothing else changes
    this.#frame = this.#playback.playing ? requestAnimationFrame(this.#run) : 0;
  };

  /** Keys work while something in the player has the focus. Elsewhere they scroll the page. */
  #listenToKeys(): void {
    const { root, bigStep } = this.#options;
    // Safari does not focus a button that is clicked, but the keys need the focus. The browser also
    // sends a click, with detail 0, when someone presses Enter in a text box. That one must leave the
    // focus where it is.
    root.addEventListener("click", (event) => {
      if (event.detail === 0) return;
      (event.target as Element).closest("button")?.focus({ preventScroll: true });
    });
    root.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as Element;
      if (target.matches("input, select")) return;
      const onTimeline = target === this.#timeline;
      const { step } = this;
      const go = (to: number) => () => {
        this.jump(to);
      };
      const actions: Record<string, (() => void) | false> = {
        ArrowLeft: go(step - 1),
        ArrowRight: go(step + 1),
        // On a button, Space presses the button. Holding it down must not switch back and forth.
        " ":
          onTimeline &&
          (() => {
            if (!event.repeat) this.toggle();
          }),
        ArrowDown: onTimeline && go(step - 1),
        ArrowUp: onTimeline && go(step + 1),
        PageDown: onTimeline && go(step - bigStep),
        PageUp: onTimeline && go(step + bigStep),
        Home: onTimeline && go(0),
        End: onTimeline && go(this.#playback.track.length),
      };
      const numbered = /^[1-9]$/.test(event.key)
        ? this.#options.steps?.()[Number(event.key) - 1]
        : undefined;
      const action = numbered === undefined ? actions[event.key] : go(numbered);
      if (!action) return;
      event.preventDefault();
      action();
    });
  }

  #listenToPointers(): void {
    const timeline = this.#timeline;
    const seek = (event: PointerEvent) => {
      const { left, width } = timeline.getBoundingClientRect();
      const edge = this.#edge();
      this.#playback.seek((event.clientX - left - edge) / (width - 2 * edge));
      this.redraw();
    };
    timeline.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0 || event.ctrlKey) return; // Ctrl opens a menu
      const drags = event.pointerType !== "touch";
      this.#pointer = { id: event.pointerId, startX: event.clientX, drags };
      if (drags) {
        timeline.setPointerCapture(event.pointerId); // a finger is captured by itself
        seek(event);
      }
    });
    timeline.addEventListener("pointermove", (event) => {
      if (event.pointerId !== this.#pointer?.id) return;
      this.#pointer.drags ||= Math.abs(event.clientX - this.#pointer.startX) > SLOP;
      if (this.#pointer.drags) seek(event);
    });
    timeline.addEventListener("pointerup", (event) => {
      if (event.pointerId !== this.#pointer?.id) return;
      seek(event); // also a tap without any movement
      this.#pointer = undefined;
    });
    // The browser took the finger over to scroll the page.
    timeline.addEventListener("pointercancel", () => (this.#pointer = undefined));
  }
}
