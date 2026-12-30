# Changelog

What changed in each release. Nothing has been released yet.

## Unreleased

- Add the folder plan and the project documents.
- Add pinned tools, strict type checking, and lint rules that keep engine results repeatable.
- Add seeded random numbers with a separate stream for each stage.
- Add `exp`, `log`, `sin` and `cos` built from basic arithmetic, a table of correct answers, and saved raw results.
- Add a hash for results: SHA-256 over one exact form in bytes.
- Add an event log with a snapshot every 1024 events by default. It can jump to any time, and it refuses damaged recordings.
- Add a toy algorithm, settling dots, that uses all of these together. It is not a chip stage.
- Run the engine tests in Chromium, Firefox and WebKit too, against the same saved results.
- Add a command that counts how often the built-in math functions differ between Node and those browsers, and saves the counts in `bench/results.json`.
- Add a page that shows the toy: play, pause, step, drag to any step, speed, seed, and whether its hash matches the saved result.
- Add a GitHub Actions workflow that runs every check and test on each push, on Ubuntu 24.04.
- Add SKY130 factory data for three gates and four metal layers, made by a script from the official files.
- Add two designs as lists of gates: a 4-bit adder and an 8 x 8 multiplier. Work out what a design computes.
- Add a floorplan with rows and ports.
- Add a checker that judges finished metal and shares no code with the other stages.
- Add placement by simulated annealing, and routing by A* search with rising prices for shared places.
- Add one function that builds a whole chip, with its checks, a hash and a recording of every step.
- Add a command that measures chips and saves the numbers in `bench/results.json`.
- Add the studio, a page that builds the adder and replays every step.
- Add pages for the results, the limits and the credits, a page that explains placement, and a first lesson. The start page shows the finished multiplier.
- Move the toy to a page of its own.
- Show the multiplier building itself in 3D on the start page, drawn with Three.js from the recording of a real build.
- Add a moving picture to the README and a picture for link previews, both made by a script from the real page.
- Publish the website from `main`, after every check there has passed.
- Keep the 3D view on the start page sharp on phones in low-power mode.
- Remove the page about limits and the credits from the website. Both documents stay in the repo, and a new page holds all licenses that the website needs.
- Show the studio with fewer words: longer texts open on click. An address such as `/studio/?seed=17` opens a certain chip.
- Tell the page about placement as a story: the chip stays on the screen, and five steps show the random start, the box around a net, real moves, the cooling and the result. Math, code and numbers open on click.
- Show the results as pictures: the page builds 100 chips on the visitor's device and lines them up as charts. A click opens a chip, and all tables open on click. Rows for what nobody has measured are gone until they are real.
- Show what the project is with two pictures: a real chip that is woven, then tilts and shows its floors, and the road from code to a finished chip, with every planned step marked.
- Lead from the start page to each other page with a picture of a real chip, and show about 40 words at most for each part of every page.
