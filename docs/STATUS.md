# Status

Updated December 25, 2026. Current milestone: **M0, skeleton**.

## What works

- Git ignores the local notes in `private/`.
- The folder plan, working rules and project documents are in place.
- The tools are installed at exact versions. An install with a Node version outside 26.15.1 to 26.x is refused.
- The linter refuses random numbers, inexact math and clock reads in `engine/src`. The type checker refuses the page, timers and files there. Tests check each of these guards.
- Seeded random numbers work, in `engine/src/core/random.ts`. They match the generator's published outputs, each stage can have its own stream, and picks from a range are even. So far this is tested in Node only.
- `exp`, `log`, `sin` and `cos` work, in `engine/src/core/math.ts`. On every input in a table of correct answers they are off by less than one unit in the last digit. Run `pnpm math:errors` for the worst cases. Raw results are saved for comparing browsers, which is planned for step 7.
- Hashing works, in `engine/src/core/hash.ts`. A result has exactly one form in bytes, and its SHA-256 matches the published test values and Node's own version.
- The event log works, in `engine/src/core/eventlog.ts`. A jump to any time gives the same state as playing from the start, and a damaged or cut-off log is refused. Run `pnpm log:measure` for memory and jump times.
- A toy algorithm works, in `engine/src/toy/`: settling dots. It is not a chip stage. It uses the random streams, all four math functions, the hash and the event log together. Its hashes are saved for comparing browsers. Run `pnpm toy:show` to see its results.

No chip stage exists yet. To check the project, run `pnpm install --frozen-lockfile`, then `pnpm check`, then `pnpm test`.

## What is broken

Nothing known.

## Next step

**M0 step 7:** run the same tests in Chromium, Firefox and WebKit.

## M0 steps

- [x] 1. Repo, ignore rule, folders and documents
- [x] 2. Tools
- [x] 3. Seeded random numbers
- [x] 4. Repeatable math, with saved raw results
- [x] 5. Hashing and the event log
- [x] 6. Toy algorithm: settling dots
- [ ] 7. The same tests in Chromium, Firefox and WebKit
- [ ] 8. One page with a time scrubber
- [ ] 9. GitHub Actions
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
