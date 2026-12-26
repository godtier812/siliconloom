# Status

Updated December 25, 2026. Current milestone: **M0, skeleton**.

## What works

- Git ignores the local notes in `private/`.
- The folder plan, working rules and project documents are in place.
- The tools are installed at exact versions. An install with a Node version outside 26.15.1 to 26.x is refused.
- The linter refuses random numbers, inexact math and clock reads in `engine/src`. The type checker refuses the page, timers and files there. Tests check each of these guards.
- Seeded random numbers work, in `engine/src/core/random.ts`. They match the generator's published outputs, each stage can have its own stream, and picks from a range are even. So far this is tested in Node only.

No chip stage exists yet. To check the project, run `pnpm install --frozen-lockfile`, then `pnpm check`, then `pnpm test`.

## What is broken

Nothing known.

## Next step

**M0 step 4, repeatable math:** write `engine/src/core/math.ts` with `exp`, `log`, `sin` and `cos`, built only from basic arithmetic.

## M0 steps

- [x] 1. Repo, ignore rule, folders and documents
- [x] 2. Tools
- [x] 3. Seeded random numbers
- [ ] 4. Repeatable math
- [ ] 5. Hashing, saved expected hashes and the event log
- [ ] 6. Toy algorithm: settling dots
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
