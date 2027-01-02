# Limits

What is real, what is simplified, and what is left out.

**A chip from SiliconLoom cannot be manufactured yet.** Some metal is closer together than the factory allows, nothing brings power to the gates, and no DRC or LVS has run. DRC asks whether the factory can make the drawing, and LVS asks whether the drawing matches the design.

## Real

Only results that an outside tool has confirmed go here. There are none yet.

What comes straight from the official SKY130 files, without being checked by such a tool: the size and function of three gates, the exact shapes of their pins, the width of the wires on four metal layers, and the pads of the vias.

## Simplified

- **Spacing.** The router keeps different nets from touching. It does not know how much space the factory wants between them, and in nearly every chip some metal is too close. Very small pieces of metal can also be smaller than allowed. The checker lists spacing as "not run". Planned for M4.
- **Power.** Space for the power rails is kept free along every row. Nothing connects the rails to a supply, and they have gaps where no gate stands. Planned for M4.
- **One direction for each layer.** Wires never turn on a layer. Real routers also use short pieces across.
- **Taps and pads.** The gates of this library need extra cells, called taps, that tie the silicon below them to the supply. SiliconLoom places none. There are no pads either, which would join the chip with the world outside.
- **Lines of met3 and met4.** The factory suggests lines that run halfway between those of the lower layers. SiliconLoom moves them, so that vias on all layers line up.
- **Speed.** Nobody has measured how fast a chip would be. No gate gets stronger when it has to drive a long wire. Planned for M3.
- **Signals** are simulated with the gates and nets of the design. They run only if the checker has found that the finished metal joins exactly these. Changes are shown level by level, as if every gate took equally long and wires took no time. Real chips have delays, and brief wrong values on the way to the right one.
- **The recording** holds every change, but not every try. Moves that the placer turned down do not appear in it.
- **Two values.** Logic is 0 or 1. Only a pin that no wire reaches has an unknown value.
- **Three kinds of gates,** each in one size: AND, OR and XOR with two inputs.
- **Two small designs,** with 20 and 320 gates. Larger ones have not been tried.
- **Ports.** They sit at fixed places along the top and bottom edge, in the order of the design.
- **Clock.** The two designs have none. When designs with a clock come, it will be routed as one ordinary wire until M6.
- **One set of factory conditions** for timing, no crosstalk between wires, and no antenna check. This stays so for a while.

The engine's `sin` and `cos` accept angles from -524288 to 524288 only, and `exp` accepts inputs up to about 709.78. The event log stores 32-bit whole numbers only.

## Where results are tested

The same tests run in Node, Chromium, Firefox and WebKit, and every chip has to come out the same in all four. That is less than "every browser":

- **Playwright's WebKit is not exactly Safari.** Its makers [build it from the newest WebKit source code](https://playwright.dev/docs/browsers), often before those changes reach Safari, and add their own patches. A pass there makes the same result in Safari likely, but does not show it.
- Playwright's Firefox is also a patched build. Its Chromium is a small build without a window, not the Chrome that people install.
- All four run on two kinds of computer only: macOS with an ARM processor, and Ubuntu 24.04 with an x64 processor, on GitHub. Both match the same saved results. Nothing has run on Windows.
- GitHub's computers have no graphics card. A browser that cannot draw in 3D there leaves out the tests of the opening shot, as Firefox does. Chromium has to run them.
- Some tests ask the browser to draw flat pictures without a graphics card: those that compare two drawings pixel by pixel, and those for the placement page and the page about the project. WebKit on GitHub's computers only imitates a card. With it, WebKit smooths some edges a little differently from one drawing to the next, and can stand still for seconds when a test asks for many pictures in a row.

**Checked by hand in Safari and Chrome.** On December 25, 2026, the owner opened the toy page in Safari 26.5 and Chrome 159.0.8154.112, on macOS 26.5.1 with an ARM processor. Both said that seed 1 matches the saved result, which covers the final positions and the exact values before rounding. This was one seed in one version of each browser. The full tests have not run in either.

The page has its own limits:

- On a real phone, only one thing was tried. On December 25, 2026, the owner swiped up on the cloth with a finger: the page scrolled, and the step stayed the same. The phone, its system and its browser were not noted. The pages that tell a story while they scroll came later, and nobody has tried them on a real phone or in Safari yet.
- In Safari on a computer, only the check above was made. The tests use screens of phone size in the three test browsers. A real swipe runs in Chromium only, because Playwright cannot swipe in the other two.
- Nobody has tried it with a screen reader. The tests only check the names and values that a screen reader would read.
- All commands have run on macOS. On Ubuntu, only those in `.github/workflows/checks.yml` have run. On Windows, `pnpm build`, `pnpm preview`, `pnpm dev` and `pnpm check` probably fail, because they set a variable in a way that its usual command line does not understand.

## What the pages about chips simplify

- **Vias are drawn as round knots.** Real pads are rectangles, and the checker uses the real sizes. Positions, lengths and the width of wires are to scale.
- **Gates are drawn as patches** with their real width and place. The metal inside them is left out.
- **Loose threads** join the middles of pins in a straight line with a little sag. A wire can end at other points of a pin and never runs diagonally.
- **For a few gates, the name covers a piece of wire,** because no free place is left inside the gate.
- **The cloth rounds.** One stitch stands for some micrometers of wire, and a white one for several conflicts. The caption below it says how many.
- **The side view in the lesson** shows one net rolled out flat. Lengths are to scale, heights are not.

- **On the page about placement, gates glide.** The recording only knows where a gate is before and after a move. While the chip cools down, thousands of moves pass in nine seconds, so the picture shows the place of each gate at the end of every temperature and skips what lies between.

- **On the page about the project,** the order in which the threads are pulled in is made up. The wires are those of a real chip. The floors of the tilted chip are pulled apart, and its wires are drawn a little wider than they are.
- **On the results page,** the small chips show their gates and wires without vias, and thin wires are drawn wider than they are.

## What the opening shot simplifies

- **The gates make far more moves than the shot shows.** It takes their places at some temperatures, and between them the gates glide in a low bow.
- **Heights are stretched,** and while the wires grow, the layers move apart. On a real chip they lie close together.
- **Thin wires are drawn wider than they are,** or they would vanish on most screens.
- **The soft light around the wires** is only for the eye. It does not stand for a current or for heat. Slow computers leave it out while the shot plays.
- **The arcs** are loose threads, not wires. They join the pins that still have to be connected. An arc goes once its net gets its first metal, and does not return when the router takes that metal out again.
- **Smoothness** was measured on one computer only, see `bench/results.json`. Nobody has measured it on a phone.

## What the toy page simplifies

- **The cloth rounds the counters.** One stitch stands for 10 or 20 dots, and one column for 25 steps or more, depending on the size of the screen. A group with very few dots may not show at all.
- **The dots stop near the ring, not on it.** Every turn covers a part of the way that is left, and the run ends after a fixed number of steps. For some seeds, a few dots are still more than 2% away at the end.
- **The four groups, from far to at the ring, are the page's choice.** The engine knows nothing about them. "At the ring" means at most 2% of the ring's radius away, not exactly on it.
- **The pink thread is only a drawing aid.** On larger screens, it joins dots that are close to the ring, in their order around it. The algorithm makes no connections.
- **Colors can look alike.** With some kinds of color blindness, two neighboring colors are close. The counters therefore have names, and in the picture the distance to the ring shows the same thing as the color.

## Not modeled

Aging, electromigration, package effects, statistical variation and layout-dependent effects. They are [ideas](IDEAS.md), not plans. The owner decides about them after M6.
