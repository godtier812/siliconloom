# Limits

No chip stage exists yet, so there is nothing to claim. This page lists what is confirmed, what is simplified and what is left out.

## Real

Only results that an outside tool has confirmed go here. None yet.

## Simplified

Planned simplifications for the first versions:

- Logic has two values, 0 and 1. There is no "unknown" value.
- The clock is routed as one ordinary wire until M6.
- Timing uses one set of factory conditions.
- No crosstalk between wires, and no antenna check.
- Small designs only.

Already true today: the engine's `sin` and `cos` accept angles from -524288 to 524288 only, and `exp` accepts inputs up to about 709.78. The event log stores 32-bit whole numbers only.

## Where results are tested

The same tests run in Node, Chromium, Firefox and WebKit. That is less than "every browser":

- **Playwright's WebKit is not exactly Safari.** Its makers [build it from the newest WebKit source code](https://playwright.dev/docs/browsers), often before those changes reach Safari, and add their own patches. A pass there makes the same result in Safari likely, but does not show it.
- Playwright's Firefox is also a patched build. Its Chromium is a small build without a window, not the Chrome that people install.
- All four run on two kinds of computer only: macOS with an ARM processor, and Ubuntu 24.04 with an x64 processor, on GitHub. Both match the same saved results. Nothing has run on Windows.

**Checked by hand in Safari and Chrome.** On December 25, 2026, the owner opened the toy page in Safari 26.5 and Chrome 159.0.8154.112, on macOS 26.5.1 with an ARM processor. Both said that seed 1 matches the saved result, which covers the final positions and the exact values before rounding. This was one seed in one version of each browser. The full tests have not run in either.

The page has its own limits:

- On a real phone, only one thing was tried. On December 25, 2026, the owner swiped up on the cloth with a finger: the page scrolled, and the step stayed the same. The phone, its system and its browser were not noted.
- In Safari on a computer, only the check above was made. The tests use screens of phone size in the three test browsers. A real swipe runs in Chromium only, because Playwright cannot swipe in the other two.
- Nobody has tried it with a screen reader. The tests only check the names and values that a screen reader would read.
- All commands have run on macOS. On Ubuntu, only those in `.github/workflows/checks.yml` have run. On Windows, `pnpm build`, `pnpm preview`, `pnpm dev` and `pnpm check` probably fail, because they set a variable in a way that its usual command line does not understand.

## What the toy page simplifies

- **The cloth rounds the counters.** One stitch stands for 10 or 20 dots, and one column for 25 to 250 steps, depending on the size of the screen. A group with very few dots may not show at all.
- **The dots stop near the ring, not on it.** Every turn covers a part of the way that is left, and the run ends after a fixed number of steps. For some seeds, a few dots are still more than 2% away at the end.
- **The four groups, from far to at the ring, are the page's choice.** The engine knows nothing about them. "At the ring" means at most 2% of the ring's radius away, not exactly on it.
- **The pink thread is only a drawing aid.** On larger screens, it joins dots that are close to the ring, in their order around it. The algorithm makes no connections.
- **Colors can look alike.** With some kinds of color blindness, two neighboring colors are close. The counters therefore have names, and in the picture the distance to the ring shows the same thing as the color.

## Not modeled

Aging, electromigration, package effects, statistical variation and layout-dependent effects. There are no plans to model them.
