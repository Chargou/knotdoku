# Generation Research

This document records generation experiments and risks. It is exploratory, not normative. The normative rules are in `SPEC.md` and `RULES.md`.

## 1. Why generation is the hardest part

A level is defined entirely by its color partition: there are no given pins. Therefore:

- uniqueness depends on the colors, not on clues;
- difficulty is a property of the color partition and the solver;
- a randomly generated valid partition is usually **not** unique;
- generate-and-reject is unlikely to scale to the supported 10×10 target.

## 2. Valid placements before colors

One pin per row/column with no touching is a permutation `σ` of columns by row with `|σ(r+1) − σ(r)| > 1`. Counts:

| n   | valid placements |
| --- | ---------------: |
| 1   |      1 (trivial) |
| 2   |                0 |
| 3   |                0 |
| 4   |                2 |
| 5   |               14 |
| 6   |               90 |
| 7   |              646 |
| 8   |            5,242 |
| 9   |           47,622 |
| 10  |          479,306 |
| 11  |        5,296,790 |
| 12  |       63,779,034 |

A puzzle is unique iff exactly one of these placements uses each color once (a **rainbow placement**). The intended solution is one of them.

Consequences:

- Small `n` has very few solutions; large `n` explodes.
- A 10×10 puzzle needs its color partition to eliminate 479,305 of 479,306 candidate placements. This is the central generation challenge.

## 3. Uniqueness experiments

These were quick prototypes, not production measurements. They used 4-connected regions unless noted.

### 3.1 Random 4-connected partitions

- Balanced growth: unique rate ≈0.9% at n=5; 0/1000 at n=6; 0/500 at n=7.
- More unbalanced growth: 13% at n=5; 0.7% at n=6; 0/500 at n=7.
- At n=8+, no unique samples in the small runs.

### 3.2 Random non-contiguous colorings

- 43% at n=5;
- 12% at n=6;
- 0.4% at n=7;
- 0/2000 at n=8.

Non-contiguous colors are somewhat easier to make unique but are visually worse and still rare at n≥7. They are not a free win.

### 3.3 Interpretation

“Generate a random connected partition and test it” is not viable for the 10×10 target. Even at n=7 the acceptance rate is far too low for comfort. The color partition must be actively designed/repaired for uniqueness.

## 4. Row-band repair prototype

### 4.1 Idea

Start from a deliberately weak, solution-rich partition:

- color row `r` with color `r`;
- choose an intended valid placement; every valid placement is automatically rainbow because each row is one color.

Then **add constraints by deforming region boundaries**:

1. pick a non-pin boundary cell;
2. recolor it to an orthogonally adjacent different color;
3. preserve 4-connectivity of the source region;
4. preserve the intended solution (never recolor a pin cell);
5. recompute or incrementally update the number of rainbow placements;
6. target exactly one rainbow placement.

This is the reverse of Sudoku clue removal: start with a full solution and a weak partition, then add constraints until unique.

### 4.2 Simple greedy results

A greedy best-move prototype (no restarts, no annealing):

| n   | unique successes / starts |
| --- | ------------------------: |
| 5   |                   35 / 50 |
| 6   |                   24 / 50 |
| 7   |                    4 / 50 |
| 8   |                    0 / 20 |

At n=7 a success took roughly 15–17 moves and milliseconds in Python. With random restarts, n=7 is practical. n=8 needs a stronger search, and n=10 is the real target.

### 4.3 Problems observed

- **Tiny regions.** One n=7 success had region sizes `[1, 4, 4, 5, 8, 11, 16]`. A one-cell color is a free given pin and lowers difficulty. The greedy objective does not penalize this.
- **Unbalanced blobs.** Large regions and snake shapes are aesthetically weak and may make rating/connectivity worse.
- **Uniqueness is not difficulty.** Row-band derivatives can be easy. A unique level is not automatically medium/hard; the generator needs a rating filter or a second objective.
- **Diversity.** Starting from rows may bias shapes/difficulty. Try multiple seeds (rows, columns, diagonal bands, random solution-rich partitions).

### 4.4 Conclusion

Uniqueness repair is promissory, not finished:

- use it as the M3a research direction;
- add region-size/balance penalties and difficulty objectives;
- test restarts/annealing/local search;
- benchmark 8×8 and 10×10;
- do not assume the 10×10 target is solved by the greedy prototype.

## 5. Search-strategy candidates

1. **Solution-first + boundary repair** (current direction).
2. **Solution-first + random connected growth + repair** (more diverse seeds).
3. **Local search with a composite objective**: uniqueness, target tier, region size balance, connectivity.
4. **Separate pool/filter**: generate many unique levels quickly, then rate and select; this may be easier than exact targeting in one search.
5. **SAT/CP formulation** for region assignment with uniqueness constraints (research fallback; connectivity is the hard part).
6. **Precomputed packs** for common size/difficulty combinations, especially on mobile/offline.

## 6. Fast exhaustive oracle

The uniqueness question can be answered by:

- a row-permutation DFS with bitmasks and adjacency/color pruning;
- stopping at two solutions for uniqueness;
- reporting `none/unique/multiple/unknown`.

This is the same decision problem as D8.∞, implemented as an optimized exhaustive mode. It is used for validation and pre-filtering, not as a player hint or difficulty tier. For 10×10 the raw placement space is ~479k, which is manageable; for larger n it grows quickly.

## 7. Open research questions

- Can boundary repair reliably reach unique 10×10 levels?
- What seed/repair combination gives the best uniqueness acceptance rate?
- How to target a specific difficulty without destroying uniqueness?
- What region-size/aesthetic constraints are compatible with uniqueness?
- When is a pool-and-filter strategy better than exact search?
- What is the practical failure/time curve for 11+ sizes?
- Is a CP/SAT fallback needed for very large experimental sizes?

## 8. Reference levels

The Meowdoku images in `data/lvl_img_meow/` include at least one 8×8 and several 10×10 levels. They are reference/test material, not shipped assets. They are useful for:

- checking the 8×8/10×10 solver path;
- calibrating the visual/region design;
- comparing human difficulty labels once translated.
