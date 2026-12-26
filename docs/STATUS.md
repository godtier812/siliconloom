# Status

Updated December 25, 2026. Current milestone: **M0, skeleton**.

## What works

- Git ignores the local notes in `private/`.
- The folder plan, working rules and project documents are in place.
- The tools are installed at exact versions. An install with a different Node version is refused.
- The linter refuses random numbers, inexact math and clock reads in `engine/src`. The type checker refuses the page, timers and files there. Tests check each of these guards.

The engine itself is still empty. To check the project, run `pnpm install --frozen-lockfile`, then `pnpm check`, then `pnpm test`.

## What is broken

Nothing known. The pinned Node version, 26.5.0, is behind the newest 26 release. See D-09 in `DECISIONS.md`.

## Next step

**M0 step 3, seeded random numbers:** write `engine/src/core/random.ts`, an integer-only generator with a separate stream for each stage.

## M0 steps

- [x] 1. Repo, ignore rule, folders and documents
- [x] 2. Tools
- [ ] 3. Seeded random numbers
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
