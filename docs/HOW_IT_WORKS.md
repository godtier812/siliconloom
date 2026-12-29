# How it works

A chip design starts as a list of logic gates and of the connections between them. Someone has to decide where on the chip every gate goes, and draw metal wires for every connection without letting two of them touch. SiliconLoom does this in the browser. This page explains how, for readers who know algorithms and not chips.

The website shows the same things with real chips. The studio replays every change of a whole build, a lesson takes a finished chip apart, and a page about placement goes deeper than this one, with the real code.

## What goes in

- **A design.** The smaller example adds two 4-bit numbers. It has <!--=adder4.gates-->20 gates and <!--=adder4.nets-->29 nets. A *gate* computes one bit from two others, such as "both are 1". A *net* is one connection: a single gate or input sets its value, and any number of gates read it. The larger example multiplies two 8-bit numbers with <!--=mult8.gates-->320 gates.
- **Factory data.** SKY130 is a real factory process whose rules are public. From its official files come the sizes of the gates, the exact spots where a wire can reach each pin, and the width of the wires on each metal layer. A gate is like a rubber stamp: its shape is fixed, and all gates are equally tall, so they line up in rows.
- **A seed.** It starts the random numbers. The same seed always gives the same chip.

## How the gates find their places

First the *floorplan* sets the size of the chip. Gates fill at most <!--=engine/src/floorplan/floorplan.ts#DENSITY-->55 percent of the rows, which leaves room to move them and to draw wires.

A good placement keeps connected gates close together. To compare two placements quickly, the placer does not draw any wire. It takes the box around all pins of a net, and counts half the way around it. The sum over all nets is the *wire estimate*.

The gates start at random. Then the placer tries <!--=engine/src/place/place.ts#MOVES_PER_GATE-->4,000 small moves per gate: one gate goes into free space, or two gates of the same width swap places. A move that shortens the estimate always stays. A move that makes it longer by *d* stays with probability e^(-*d*/*T*). *T* is called the temperature. It is high at first, so even bad moves often stay and the search can leave a dead end. Then it falls, and in the end almost only improvements remain. This method is called *simulated annealing*.

Only the nets of the moved gates are counted again, which makes a move cheap. For the adder, the estimate falls from <!--=adder4.seeds.wire_estimate_at_start_um.median-->431 to <!--=adder4.seeds.wire_estimate_um.median-->204 µm in the median of <!--=adder4.seeds.last-->100 seeds.

## How the wires avoid each other

Wires run on four metal layers above the gates. On met1 and met3 they run sideways, on met2 and met4 up and down. A *via* connects one layer with the next. The router sees all of this as a graph: every crossing of two grid lines on every layer is a node.

Each net grows like a tree. The A* algorithm looks for the cheapest path from the tree so far to the closest pin that is still missing, then to the next one. A via costs as much as a longer piece of wire, because it takes up space on two layers.

The hard part is that nets want the same places. The router first lets them share. After each round, every shared place gets more expensive, and only the nets in conflict are routed again. A net with an easy detour soon takes it, and a net without one stays. The router also remembers where conflicts were before. Without that memory, two nets can chase each other back and forth forever. The adder needs <!--=adder4.seeds.routing_rounds.median-->3 rounds in the median and <!--=adder4.seeds.routing_rounds.high-->5 at most.

The finished wires can be a little shorter than the estimate: <!--=adder4.seeds.wire_um.median-->193 µm in the median for the adder. The estimate measures from the middle of each pin, and a wire may end at any grid point inside it. For a net with four or more ends, the estimate is usually too small. That is why the wires of the multiplier come out longer than estimated.

## How the checker works

A bug in the router could hide itself if the router checked its own work. So a separate part of the engine judges the finished chip. A test makes sure that it shares nothing with the other parts except the format of the data. It draws every wire, pad, pin and power rail as a rectangle. Then a line sweeps across the chip and finds all rectangles that touch.

- Two different nets touch, even at a corner: that is a *short*.
- A net falls into two pieces: that is an *open*.
- The checker also looks for missing, misplaced and overlapping gates, and for wires off the grid.

To find out whether the checker itself can be trusted, tests plant hundreds of random faults in finished chips. It has to report each one, with the right net or gate.

Only then do signals run. A simulation gives the inputs some values and works out the rest, gate by gate, from the design. That stands for the finished chip, because the checker has just found that its metal joins the same pins. If any check fails, no signals run.

## Why the browsers that we test build the same chip

Browsers may disagree about the last digit of functions such as `Math.exp`. One different digit can flip one decision, and then everything after it changes. So the engine works with whole nanometers, uses its own versions of these functions, and takes random numbers from a published generator that needs only whole numbers. Ties are always decided by number. No decision ever depends on a clock.

A SHA-256 hash turns the finished chip into a short fingerprint. Tests build the same chips in Node, Chromium, Firefox and WebKit and compare the fingerprints with saved ones.

## What is not real yet

The logic, the sizes of the gates, the positions of their pins and the widths of the wires are real. The chip still cannot be manufactured: some metal is closer together than the factory allows, nothing brings power to the gates, and no outside tool has checked the result. Reading Verilog, measuring speed and writing a real chip file are planned. [LIMITS.md](LIMITS.md) has the full list.
