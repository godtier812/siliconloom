# SiliconLoom

A chip compiler for the browser, in early development: it places and wires a small chip on your own device, and you can replay every change.

**[Open the website](https://godtier812.github.io/siliconloom/)**, or go straight to [the studio](https://godtier812.github.io/siliconloom/studio/) and build a chip.

![Loose threads tie hundreds of gates together while the gates find their places. Then blue and red wires grow between them, and the camera rises until the whole chip is in view.](docs/pictures/opening.gif)

*Replay of a real build: an 8 x 8 multiplier. The layers are pulled apart so that you can see them.*

In the studio, you build a smaller chip yourself. Twenty logic gates find their places, wires grow between them, and separate code checks the result. Then a simulation adds two numbers with the finished chip. Every change is recorded, so you can drag to any moment. The same seed gives the same chip in Node, Chromium, Firefox and WebKit, down to the last byte.

**A chip from SiliconLoom cannot be manufactured yet.** The table says why.

## What is real, what is simplified

| Part | Real | Simplified or missing |
| --- | --- | --- |
| Gates | The size, pins and logic of three gates, from the official files of the SKY130 factory process | Only these three, each in one size |
| Wires | The width of the wires on four metal layers, and the vias between them | Some metal is closer together than the factory allows |
| Checks | Separate code in this project looks at the finished metal and finds missing, overlapping and misplaced gates, shorts and torn nets | No outside tool has checked anything |
| Power | Space for the power rails | Nothing connects them to a supply |
| Speed | | Nobody has measured how fast a chip would be |
| Input | Two designs, given as lists of gates | Reading Verilog is planned |

[LIMITS.md](docs/LIMITS.md) has the full list.

## Results so far

Medians over many seeds:

| | 4-bit adder | 8 x 8 multiplier |
| --- | --- | --- |
| Gates | <!--=adder4.gates-->20 | <!--=mult8.gates-->320 |
| Seeds | <!--=adder4.seeds.last-->100 | <!--=mult8.seeds.last-->20 |
| Wire estimate, gates at random places | <!--=adder4.seeds.wire_estimate_at_start_um.median-->431 µm | <!--=mult8.seeds.wire_estimate_at_start_um.median-->19,809 µm |
| Wire estimate, gates placed | <!--=adder4.seeds.wire_estimate_um.median-->204 µm | <!--=mult8.seeds.wire_estimate_um.median-->3,578 µm |
| Wire, as drawn | <!--=adder4.seeds.wire_um.median-->193 µm | <!--=mult8.seeds.wire_um.median-->3,907 µm |
| Vias between layers of metal | <!--=adder4.seeds.vias.median-->63 | <!--=mult8.seeds.vias.median-->1,052 |
| Chips with a failed check | <!--=adder4.seeds.with_a_failed_check-->0 | <!--=mult8.seeds.with_a_failed_check-->0 |

Nobody has compared these chips with the work of professional tools yet. [bench/results.json](bench/results.json) holds all numbers, with the machine and the version they were measured with.

## How a chip is built

```text
list of gates  >  floorplan  >  place  >  route  >  check  >  signals
```

- **Floorplan:** chooses the size of the chip, its rows, and where the signals enter and leave.
- **Place:** gives every gate a place in the rows, with short wires, by simulated annealing.
- **Route:** draws the wires with A* search. Nets that want the same place settle it by rising prices.
- **Check:** judges the finished metal. It shares no code with the stages before it.
- **Signals:** if the check has passed, a simulation sends numbers through the chip.

[How it works](docs/HOW_IT_WORKS.md) explains this in plain words. Reading Verilog, simplifying the logic, a clock, measuring speed and writing a real chip file are planned.

## Run it yourself

You need [Node](https://nodejs.org) 26.15.1 or a later version 26, and [pnpm](https://pnpm.io/installation).

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

Then open <http://localhost:4321/siliconloom/> in your browser. Press Ctrl+C in the terminal to stop.

## Read more

- [Status](docs/STATUS.md): what works today and what comes next
- [Decisions](docs/DECISIONS.md): what was chosen, and why
- [Glossary](docs/GLOSSARY.md): plain meanings of the terms
- [Contributing](CONTRIBUTING.md): how to report a problem or try a change

## License and credits

Created by Ashrith Repaka. Licensed under [Apache 2.0](LICENSE).

The gates and layers come from the open SKY130 files by The SkyWater PDK Authors. The math functions are translated from Sun Microsystems' fdlibm, and Three.js draws the 3D view. [CREDITS.md](docs/CREDITS.md) lists all work of others that this project uses, with its licenses.
