# Limits

No chip stage exists yet, so there is nothing to claim. This page lists what is confirmed, what is simplified and what is left out.

## Real

Only results that an outside tool has confirmed go here. None yet.

## Simplified

Planned simplifications for the first versions:

- Logic has two values, 0 and 1. There is no "unknown" value.
- The clock is routed as one ordinary wire until M6.
- Timing uses one set of factory conditions.
- No crosstalk between wires, and no antenna check.
- Small designs only.

Already true today: the engine's `sin` and `cos` accept angles from -524288 to 524288 only, and `exp` accepts inputs up to about 709.78. The event log stores 32-bit whole numbers only.

## Not modeled

Aging, electromigration, package effects, statistical variation and layout-dependent effects. There are no plans to model them.
