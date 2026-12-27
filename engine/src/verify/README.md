# verify

Judges a finished chip by its metal, sharing no code with the other stages beyond plain data types.

- `metal.ts` draws every wire, pad, contact, pin and power rail as a rectangle.
- `geometry.ts` finds the rectangles that touch.
- `check.ts` turns that into results: same gates as the design, gate positions, overlaps, illegal wires, shorts and opens. Spacing, DRC and LVS are listed as "not run".
