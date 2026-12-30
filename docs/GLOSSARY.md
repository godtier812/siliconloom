# Glossary

Plain meanings of the terms used in this project.

## Software tools

| Term | Plain meaning |
| --- | --- |
| Git | A program that records every version of a project |
| Repository (repo) | A project folder whose history Git records |
| Commit | One saved snapshot of the project, with a message that says what changed |
| Branch | A separate line of commits, so unfinished work stays apart |
| Remote | A copy of the repo on another computer, such as GitHub |
| Push | Sending your commits to the remote |
| .gitignore | A list of files that Git must pretend not to see |
| README | The first page people read about a project or folder |
| Node | A program that runs JavaScript outside a browser |
| Package | Code that someone published for others to install |
| Package manager | A program that installs packages and keeps track of their versions |
| Lockfile | A list of the exact version of every installed package |
| Linter | A program that reads code and flags banned or risky patterns |
| Workspace | Several packages that live in one repo and can use each other |
| Type | A label that says what kind of value something is, so mistakes show up before the code runs |
| Test runner | A program that runs all the tests and reports which passed |
| Browser engine | The part of a browser that runs JavaScript and draws pages. Chromium, Firefox and WebKit each have their own |
| WebKit | The browser engine that Safari is built on |
| Playwright | A tool that downloads browsers and controls them from code |
| Headless | Running a browser without showing a window |
| Formatter | A program that gives all code the same layout |
| Random number generator | A formula whose outputs look random. The same start always gives the same outputs |
| Seed | The number that starts a random number generator |
| Stream | One independent sequence of random numbers, such as the one for placement |
| Bit | One binary digit, 0 or 1 |
| Double | JavaScript's normal number: 64 bits, about 16 decimal digits |
| Unit in the last digit (ulp) | The gap between a double and the next one. Errors in math functions are measured in it |
| Byte order | Which end of a number is stored first. Big-endian means the highest byte comes first |
| Hash | A short fingerprint of some data. Any change to the data gives a different fingerprint |
| SHA-256 | A published standard hash. Its result is 256 bits, written as 64 hex digits |
| Type tag | A small number in front of some data that says what kind of data it is |
| Format version | A number that says which rules were used to write some data |
| Toy algorithm | A small stand-in that tests the shared tools. It is not part of any chip |
| Rounding | Replacing a number by the nearest whole one. It can hide tiny differences |
| Event log | A recording of every change an algorithm made, in order |
| Replay | Carrying out recorded events again to rebuild what happened |
| Snapshot (keyframe) | A full copy of the state inside a recording, so a jump does not replay everything |
| Checksum | A hash stored next to some data, so damage can be noticed later |
| Canvas | An area of a web page that a program draws on, pixel by pixel |
| SVG | A picture made of shapes instead of pixels, so it stays sharp at any size |
| WebGL | The way a browser draws in 3D with the graphics card |
| Shader | A small program on the graphics card. It decides where a shape goes and which color each pixel gets |
| Median | The middle one of several values: half of them are smaller, and half are larger |
| Histogram | A chart with one column for each range of values. The more values lie in a range, the higher its column |
| Low-power mode | A setting that lets a phone save its battery. Browsers then show fewer pictures per second |
| Pixel density | How many real screen pixels make up one layout pixel. Many phones have 3 |
| Time scrubber | A bar you drag to move through a recording, as in a video player |
| Reduced motion | A setting in the operating system that asks apps and websites to avoid animation |
| Metadata | Hidden text in a page, such as the description that search engines and link previews show |
| Astro | A tool that turns page files into a finished website |
| Content security policy | A list, sent with a web page, of what the page may load and run. The browser blocks everything else |
| Long-term support (LTS) | A version that keeps getting fixes for years |
| GitHub Actions | A GitHub service that runs a project's tests on every push |
| Workflow | A file that tells GitHub Actions what to run, and when |
| Job | One part of a workflow. Each job gets its own fresh computer |
| Runner | The computer that carries out a job |
| Action | A ready-made step that someone published for workflows, such as downloading the repo |
| Secret (GitHub) | A password or key that GitHub stores for workflows. This project has none |

## Chips and algorithms

| Term | Plain meaning |
| --- | --- |
| Verilog | A language that describes hardware instead of a list of steps |
| Netlist | A graph: logic gates are nodes and wires are edges |
| Gate | A tiny circuit that computes one bit from others, such as "both inputs are 1" |
| Transistor | A tiny electric switch. Every gate is made of several |
| Pin | The spot on a gate where a wire connects |
| Port | The spot where a signal enters or leaves the chip |
| Net | One electrical connection that joins two or more pins |
| Nanometer (nm) | A millionth of a millimeter. All positions in the engine are whole nanometers |
| Micrometer (µm) | 1,000 nanometers, or a thousandth of a millimeter |
| Standard cell | A pre-drawn gate, like a stamp you place on the chip |
| Row | A strip of the chip that holds gates side by side. All gates are equally tall, so they fit into rows |
| Site | The smallest step by which a gate can move sideways in its row, 460 nm in SKY130 |
| PDK | A factory's rulebook and cell library. SKY130 is a free one |
| LEF | A text format that lists the outlines, pins and metal rules that a layout program needs |
| Manufacturing grid | The smallest step the factory can draw, 5 nm in SKY130. Every coordinate is a multiple of it |
| Metal layer | One level of wires. SKY130 has a thin layer inside the gates, li1, and five above it, met1 to met5 |
| Truth table | A list of a gate's output for every combination of its inputs |
| Carry | The 1 that moves to the next place when a sum is too large for one digit |
| Logic level | How many gates a value has passed on its longest way from an input port |
| Loop (in logic) | Gates that feed each other in a circle. Their values may never settle |
| Synthesis | Turning code into gates |
| Floorplan | The size of the chip, its rows, and where its ports sit |
| Density | How much of the rows the gates fill. The rest leaves room for wires |
| Placement | Choosing where every gate sits |
| Routing | Drawing the metal wires between gates without shorts |
| Via | A vertical connection between two metal layers |
| Contact | The plug between a wire on met1 and a gate's pin on li1. This project counts it as the lowest via |
| Tap | An extra cell that ties the silicon below the gates to the supply |
| Crosstalk | A signal on one wire that disturbs the wire next to it |
| Antenna check | While a chip is made, a long wire can collect charge and damage a gate. This check looks for such wires |
| Electromigration | Metal that slowly moves along with the current, until a wire breaks |
| Aging | Transistors that get slower over the years |
| Package (of a chip) | The case around a chip, with the connections that lead out of it |
| Statistical variation | Small differences between transistors that were meant to be the same |
| Layout-dependent effect | A change in how a transistor works because of what lies next to it |
| Pad | The wider spot of metal around a via, on the layer above and the layer below |
| Landing point | A grid point where a contact fits completely inside a gate's pin |
| Power rail | A strip of metal along the edge of a row that brings power to its gates |
| Timing analysis | Finding the slowest path, which limits clock speed |
| Slack | Spare time before the clock ticks. Negative slack means too slow |
| Skew | The difference in clock arrival between two places |
| Flip-flop | A one-bit memory that updates when the clock ticks |
| DRC | Design rule check: can the factory make this? |
| LVS | Layout versus schematic: does the drawing match the design? |
| SAT solver | A program that decides whether a logic formula can ever be true |
| GDSII | The file format that chip factories accept |
| HPWL | Half-perimeter wire length, a quick estimate: for each net, half the way around the box that holds its pins. This project also calls it the wire estimate |
| Simulated annealing | A search that also accepts some bad steps, many at first and fewer later, so it does not get stuck early. Named after slowly cooling metal |
| Temperature (in annealing) | The number that sets how bad a step may be and still be accepted. It falls over time |
| Congestion | Too many wires wanting the same space |
| Routing grid | The points where wires can run and turn, the same on every layer |
| A* (A star) | A search for the cheapest path that looks first where an estimate of the remaining way is best |
| Routing round | One pass over all nets that still conflict with others |
| Rip up | Take out all metal of a net, so that it can be routed again |
| Short | Two nets that touch although they should not, so their signals mix |
| Open | A net that does not reach all of its pins |
| Checker | The part of the engine that judges a finished chip without trusting the stages that made it |
| Planted fault | A mistake put in on purpose, to see whether the checks notice it |
| Tapeout | Sending the final file to the factory |
| WebAssembly | A way to run fast compiled code in a browser |
| Web Worker | A separate thread in the browser, so heavy work does not freeze the page |
| Instancing | Drawing many copies of one shape in a single command |
