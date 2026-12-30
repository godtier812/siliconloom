# Status

Updated December 30, 2026. Current milestone: **M1.5, show, don't tell**. It comes between M1 and M2, and makes the website explain itself with pictures and motion.

## What works

- The folder plan and the project documents are in place.
- The tools are installed at exact versions. An install with a Node version outside 26.15.1 to 26.x is refused.
- The linter refuses random numbers, inexact math, clock reads, functions that depend on a language, `eval`, and imports from outside `engine/src` in every file there. The type checker refuses the page, timers and files. Tests check each of these guards.
- Seeded random numbers work, in `engine/src/core/random.ts`. They match the generator's published outputs, each stage can have its own stream, and picks from a range are even.
- `exp`, `log`, `sin` and `cos` work, in `engine/src/core/math.ts`. On every input in a table of correct answers they are off by less than one unit in the last digit. Run `pnpm math:errors` for the worst cases. Their raw results are saved, and every place must match them exactly.
- Hashing works, in `engine/src/core/hash.ts`. A result has exactly one form in bytes, and its SHA-256 matches the published test values and Node's own version.
- The event log works, in `engine/src/core/eventlog.ts`. A jump to any time gives the same state as playing from the start, and a damaged or cut-off log is refused. Run `pnpm log:measure` for memory and jump times.
- Gates and nets have IDs that the type checker keeps apart, and all positions are whole nanometers, in `engine/src/core/types.ts`. Errors that the engine raises on purpose carry a code, a plain sentence and the place, in `engine/src/core/errors.ts`.
- The factory data is in `pdk/sky130/`: sizes, pins and functions of three gates, and the rules for four metal layers and their vias. `pnpm pdk:make` makes it from the official SKY130 files.
- Two designs exist as lists of gates, in `designs/`: a 4-bit adder with 20 gates and an 8 x 8 multiplier with 320. The engine works out what a design computes, in `engine/src/simulate/`. Tests try all 512 sums and all 65,536 products. A design that cannot be built is refused, with the name of the gate, pin or net.
- The floorplan stage works, in `engine/src/floorplan/`: it chooses the size of the chip, its rows, and where its ports sit.
- The independent checker works, in `engine/src/verify/`. It compares the metal of a finished chip with its design, and reports missing, misplaced and overlapping gates, illegal wires, shorts and opens.
- The placer works, in `engine/src/place/`: it gives every gate a place by simulated annealing. For seeds 1 to 100, the checker finds no overlap and no misplaced gate in the adder, and the wire estimate stays within limits that were set before.
- The router works, in `engine/src/route/`: it joins the pins of every net on four metal layers. For the adder with seeds 1 to 100 and the multiplier with three seeds, the independent checker finds no short, no open and no illegal wire. It noticed all of 400 faults that a test planted at random in ten finished adders.
- One function builds a whole chip, in `engine/src/chip/`: it runs all stages and returns the layout, the results of the checks, a hash and, if asked, a recording of every change. Signals run only through a chip whose checks have passed. The recording never changes the result, and its last moment equals the finished chip.
- The website is live at <https://godtier812.github.io/siliconloom/>. GitHub publishes it from `main`, and only after every check has passed there.
- The studio page works, at `/studio/`. It builds the adder on the visitor's device and replays how it came about: play, pause, step, drag to any moment, jump to a stage, change the speed and the seed, all with the keyboard too. It shows live numbers, the result of every check, the time of each stage and the hash. An address such as `/studio/?seed=17` opens a certain chip. If the engine crashes, it names the stage and offers a report to copy. Tests drive the page in three browsers. They compare playing to a random step with jumping there, pixel by pixel, and the drawn metal with a second reading of the recording.
- **Every page shows before it tells.** Each part starts with a picture, an animation or something to try, and has about 40 words at most. Longer texts open on click. A test counts the words of every part and measures what comes first, on a desktop screen and on a phone.
- The first lesson works, at `/learn/what-a-chip-is/`: take a chip apart, watch its wires grow, and take out a via to see what stops working.
- The page about placement works, at `/algorithms/placement/`. It tells in five steps how the gates find their places, with one chip that stays on the screen: the random start, the box around a net, two real moves, the cooling, and the result next to the start. Tests compare its numbers, the places of the gates and both halves of the last picture with a second reading of the recording. The math and the real code open on click.
- The results page works, at `/results/`. The visitor's device builds 100 adders and a multiplier there. The chips line up as charts, and a click opens one. Everything in `bench/results.json` that somebody has measured opens on click. Tests compare the charts with the engine, and every table with the file.
- The page about the project works, at `/about/`: the wires of a real chip are pulled in like threads, then the chip tilts and shows its floors. A road leads from code to a finished chip. Steps that work have a picture, and all others say "planned".
- `/licenses/` holds the full text of every license that the site needs.
- Without JavaScript, or if the engine cannot start, every page still shows its texts, and all pages but the studio and the toy also show still pictures of real chips. Tests open every page in three browsers and follow every link under the final address.
- The start page shows the multiplier building itself in 3D, from its recording: gates find their places, wires grow, conflicts clear, and a signal runs to the outputs. It can be skipped, replayed and turned. Where 3D is missing, a still picture of the same chip shows. Below, a picture of a real chip leads to each other page. Tests compare the drawn pixels with a second reading of the recording, block 3D, take the graphics context away, and keep the size budgets. `pnpm shot:measure` measures how smoothly it plays. On phones in low-power mode, it keeps all of its pixels.
- `pnpm pictures:make` makes a moving picture for the README and a still one for link previews from the real start page. A test fails if they show another chip than the website.
- A toy algorithm works, in `engine/src/toy/`: settling dots. It is not a chip stage. It uses the random streams, all four math functions, the hash and the event log together. Its hashes are saved too. Run `pnpm toy:show` to see its results.
- A page shows the toy, at `/toy/`: play, pause, step, drag to any step, change the speed and the seed, all with the keyboard too. It shows the run's hash and says whether it matches the saved one. Tests drive the built page in Chromium, Firefox and WebKit, and compare playing to a random step with jumping there, pixel by pixel. They also check at several steps that the picture shows what the recording says and nothing else. To open it, run `pnpm build`, then `pnpm preview`.
- The same engine tests pass in Node, Chromium, Firefox and WebKit, against the same saved results. Only the tests that need Node itself stay out of the browsers. [LIMITS.md](LIMITS.md) says what this does not cover, such as Safari itself. `pnpm math:compare` counts how often the built-in math functions, which the engine avoids, differ between the four. It saves the counts in `bench/results.json`, and the page reads them from there.
- `bench/results.json` holds the numbers of two finished chips, the adder and the multiplier, and of many other seeds. `pnpm chips:measure` writes them. A test builds both chips again and compares them with the file.
- [HOW_IT_WORKS.md](HOW_IT_WORKS.md) explains the whole path from gates to wires. A test compares its numbers, and those in the README, with their sources.
- GitHub Actions runs every check and test on each push, on Ubuntu 24.04 with an x64 processor. The same saved results match there. On a temporary branch, one test was broken on purpose, and GitHub reported the failure.

To check the project, run `pnpm install --frozen-lockfile`, then `pnpm check`, then `pnpm test`. For the browsers, run `pnpm exec playwright install --only-shell chromium firefox webkit` once, then `pnpm test:browsers` and `pnpm test:page`.

## What is broken

Nothing that is known. What has not been tested, and what is simplified, is in [LIMITS.md](LIMITS.md).

## Next step

The owner looks at the new pages. If they are approved, the branch `m1.5-show-dont-tell` goes into `main`, and GitHub publishes them. After that comes M2, which is planned. A content security policy for the website is left for later.

## M1.5 tasks

- [x] Take the limits, the credits and everything "not built yet" or "not measured yet" off the website
- [x] The page about placement, as a story with one chip
- [x] The results page, with 100 chips built live
- [x] The page about the project, with a woven chip and the road from code to chip
- [x] About 40 words for each part, on all pages
- [x] A sharp 3D view on phones in low-power mode
- [x] Ideas to decide on after M6, and more time for the five slowest tests
- [ ] The owner's approval, and the merge into `main`

## M1, closed

The owner closed M1 on December 28, 2026.

- [x] 1. Close M0 and start M1
- [x] 2. Shared types, IDs, units and errors
- [x] 3. Factory data
- [x] 4. Designs and logic simulation
- [x] 5. Floorplan
- [x] 6. The independent checker, before the placer and the router
- [x] 7. Placer (simulated annealing)
- [x] 8. Router (A* with negotiated conflicts)
- [x] 9. The whole build: recorded, repeatable, measured
- [x] 10. The studio page
- [x] 11. The other pages
- [x] 12. Documents
- [x] 13. The 3D opening shot
- [x] 14. GIF and still image
- [x] 15. Proof, explanation, audit

**M1 was finished when** all of these were true:

- [x] Seeds 1 to 100 give zero overlaps, shorts and opens, judged by the independent checker from the metal shapes.
- [x] Node, Chromium, Firefox and WebKit give the same hash, with the recording on or off.
- [x] The site is live, and the README has a GIF, the link and a table of what is real and what is simplified.
- [x] An audit of the site and the repo has no open finding ranked Critical or High.
- [x] `docs/HOW_IT_WORKS.md` exists.
- [x] Nothing public claims more than what works. An audit looked for such claims, and those that it found are corrected.

## M0, closed

The owner closed M0 on December 27, 2026. Its toy algorithm gives the same hash in Node, Chromium, Firefox and WebKit.

Before that, every check passed in a fresh copy of the GitHub repo. Bugs planted in the random numbers, the math, the event log and the toy each made a test fail. A review found eleven problems, and all of them were fixed.

## Milestones

| Milestone | Planned result |
| --- | --- |
| M0 | Skeleton: repeatable math, event log, tests, one page |
| M1 | First chip: place and route a fixed 4-bit adder |
| M1.5 | Show, don't tell: a website that explains itself with pictures and motion |
| M2 | Code to gates: a Verilog subset, simplified and proved unchanged |
| M3 | Timing, linked views, share links |
| M4 | Real chip files that pass outside checks. Version 1.0 |
| M5 | Live chip, algorithm race, lessons, tour |
| M6 | Clock tree, voltage drop, heat, a tiny processor |
| M7 | Comparisons with professional tools |
| M8 | One large extra at a time |
