# Status

Updated December 27, 2026. Current milestone: **M0, skeleton**.

## What works

- Git ignores the local notes in `private/`.
- The folder plan, working rules and project documents are in place.
- The tools are installed at exact versions. An install with a Node version outside 26.15.1 to 26.x is refused.
- The linter refuses random numbers, inexact math, clock reads, functions that depend on a language, `eval`, and imports from outside `engine/src` in every file there. The type checker refuses the page, timers and files. Tests check each of these guards.
- Seeded random numbers work, in `engine/src/core/random.ts`. They match the generator's published outputs, each stage can have its own stream, and picks from a range are even.
- `exp`, `log`, `sin` and `cos` work, in `engine/src/core/math.ts`. On every input in a table of correct answers they are off by less than one unit in the last digit. Run `pnpm math:errors` for the worst cases. Their raw results are saved, and every place must match them exactly.
- Hashing works, in `engine/src/core/hash.ts`. A result has exactly one form in bytes, and its SHA-256 matches the published test values and Node's own version.
- The event log works, in `engine/src/core/eventlog.ts`. A jump to any time gives the same state as playing from the start, and a damaged or cut-off log is refused. Run `pnpm log:measure` for memory and jump times.
- A toy algorithm works, in `engine/src/toy/`: settling dots. It is not a chip stage. It uses the random streams, all four math functions, the hash and the event log together. Its hashes are saved too. Run `pnpm toy:show` to see its results.
- A page shows the toy, in `web/`: play, pause, step, drag to any step, change the speed and the seed, all with the keyboard too. It shows the run's hash and says whether it matches the saved one. Tests drive the built page in Chromium, Firefox and WebKit, and compare playing to a random step with jumping there, pixel by pixel. They also check at several steps that the picture shows what the recording says and nothing else. To open it, run `pnpm build`, then `pnpm preview`.
- The same engine tests pass in Node, Chromium, Firefox and WebKit, against the same saved results. Only the tests that need Node itself stay out of the browsers. [LIMITS.md](LIMITS.md) says what this does not cover, such as Safari itself. `pnpm math:compare` counts how often the built-in math functions, which the engine avoids, differ between the four. It saves the counts in `bench/results.json`, and the page reads them from there.
- GitHub Actions runs every check and test on each push, on Ubuntu 24.04 with an x64 processor. The same saved results match there. On a temporary branch, one test was broken on purpose, and GitHub reported the failure.

No chip stage exists yet. To check the project, run `pnpm install --frozen-lockfile`, then `pnpm check`, then `pnpm test`. For the browsers, run `pnpm exec playwright install --only-shell chromium firefox webkit` once, then `pnpm test:browsers` and `pnpm test:page`.

## What is broken

Nothing known.

## Next step

**M0 step 10:** the finish line, described below. It has started:

- Done: every check passed in a fresh copy of the GitHub repo, before the fixes named here. Bugs planted in the random numbers, the math, the event log and the toy each made a test fail. A review by a second AI helper found eleven problems, and all of them are now fixed.
- Missing: the owner explains what each folder is for.

## M0 steps

- [x] 1. Repo, ignore rule, folders and documents
- [x] 2. Tools
- [x] 3. Seeded random numbers
- [x] 4. Repeatable math, with saved raw results
- [x] 5. Hashing and the event log
- [x] 6. Toy algorithm: settling dots
- [x] 7. The same tests in Chromium, Firefox and WebKit
- [x] 8. One page with a time scrubber
- [x] 9. GitHub Actions
- [ ] 10. Finish line

**M0 is finished when** the toy algorithm gives the same hash in Node and three browsers, and the owner can explain what each folder is for.

## Milestones

| Milestone | Planned result |
| --- | --- |
| M0 | Skeleton: repeatable math, event log, tests, one page |
| M1 | First chip: place and route a fixed 4-bit adder |
| M2 | Code to gates: a Verilog subset, simplified and proved unchanged |
| M3 | Timing, linked views, share links |
| M4 | Real chip files that pass outside checks. Version 1.0 |
| M5 | Live chip, algorithm race, lessons, tour |
| M6 | Clock tree, voltage drop, heat, a tiny processor |
| M7 | Comparisons with professional tools |
| M8 | One large extra at a time |
