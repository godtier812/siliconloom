# engine/test

Automatic tests. Today they check the seeded random numbers, the math, the hash, the event log, the factory data, the designs and their logic, the floorplan, the independent checker, the placer, the router, the whole build with its recording, the toy algorithm and the guards that keep engine code repeatable. Results that every browser must match are saved in `expected/`. `pnpm test` runs all of them in Node. `pnpm test:browsers` runs them in Chromium, Firefox and WebKit, except files named `*.node.test.ts`, which need Node.
