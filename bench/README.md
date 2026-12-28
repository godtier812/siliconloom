# bench

`results.json` holds published numbers, and only scripts write it:

- `pnpm chips:measure` builds the adder and the multiplier, and saves their size, wires, checks and run times, with the commit and the machine. A value that nobody has measured yet is `null`.
- `pnpm shot:measure` plays the opening shot in three browsers and saves the time from one picture to the next, with the graphics card.
- `pnpm math:compare` counts how often the built-in math functions differ between Node and three browsers.

Planned for M7: comparisons with professional tools.
