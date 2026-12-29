# Generation Research

This document records generation experiments and risks. It is exploratory, not normative; the normative rules are in `SPEC.md` and `RULES.md`.

**Historical scope note (v1.1.0):** These measurements were collected during the M2/M3 research phase, including comparisons against the earlier translated reference corpus that was removed in v1.1.0 for asset licensing. The production v1.1 scheduling changes (deterministic seed mixer, composite work budgets, hedged random workers, fixed explicit-seed portfolio) are documented in `V1.1_FIXES.md`, `ARCHITECTURE.md`, and `DECISIONS.md`. Measurements below remain the record of why the generator algorithm was chosen.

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

### 4.4 TypeScript prototype results

The current prototype lives in `src/core/generator.ts` and uses the row-band boundary-repair method above. It enumerates valid placements once, indexes placements by cell, and greedily recolors boundary cells while preserving 4-connectivity and the intended solution.

Observed runs (greedy, default max attempts, rate enabled where noted):

|   n | seed | status               | attempts | moves | final rainbow | rating |
| --: | ---: | -------------------- | -------: | ----: | ------------: | ------ |
|   5 |    1 | found                |        2 |    10 |             1 | D0     |
|   5 |    2 | found                |        2 |    11 |             1 | D0     |
|   5 |    3 | found                |        2 |    11 |             1 | D0     |
|   6 |    1 | found                |        2 |    21 |             1 | D1     |
|   6 |    2 | found                |        8 |    74 |             1 | D1     |
|   6 |    3 | found                |        6 |    60 |             1 | D1     |
|   7 |    1 | found                |        4 |    65 |             1 | D1     |
|   7 |    2 | found                |        2 |    32 |             1 | —      |
|   7 |    3 | found                |        1 |    16 |             1 | —      |
|   8 |    1 | found                |       19 |   435 |             1 | D1     |
|   8 |    2 | found                |        1 |    22 |             1 | —      |
|   8 |    3 | found                |        1 |    23 |             1 | —      |
|   9 |    1 | failed (10 attempts) |       10 |   266 |            91 | —      |
|  10 |    1 | failed (5 attempts)  |        5 |   202 |            32 | —      |

Timings on the development machine: n=8 successes ranged from ~20 ms to ~315 ms; the n=9 failure took ~3.8 s; the n=10 failure took ~40 s.

Interpretation:

- The TS prototype reaches unique 8×8 levels reliably enough for research.
- It does **not** yet reach unique 9×9/10×10 levels with the simple greedy strategy. n=10 is especially far from uniqueness and expensive.
- The successful levels rate D0/D1, not medium/hard. Difficulty targeting is a separate problem.
- Tiny regions and local minima remain; region-size penalties and a stronger search are needed.

### 4.5 Fully random non-contiguous partitions

To test whether the row-band method itself biases levels toward triviality, random color partitions were sampled with no connectivity constraint. Two distributions were used:

- **uniform** — each cell gets an i.i.d. random color, retrying if any color is missing;
- **balanced** — a shuffled multiset with exactly `n` cells per color.

Every sample was checked with the exhaustive oracle. Unique samples were rated with `src/core/rating.ts`.

Key results:

|   n | mode     | samples | unique | unique rate | rating distribution of unique levels      |
| --: | -------- | ------: | -----: | ----------: | ----------------------------------------- |
|   5 | uniform  |   5,000 |  1,577 |       31.5% | D0:32, D1:167, D2:16, D3:907, D6:455      |
|   5 | balanced |   5,000 |  1,826 |       36.5% | D2:1, D3:644, D6:1,181                    |
|   6 | uniform  |   5,000 |  1,534 |       30.7% | D0:2, D1:20, D2:5, D3:127, D4:3, D6:1,377 |
|   6 | balanced |   5,000 |  1,242 |       24.8% | D6:1,224, D7:18                           |
|   7 | uniform  |   1,000 |    115 |       11.5% | D1:1, D3:1, D6:91, D7:21, D8.2:1          |
|   7 | balanced |   1,000 |     36 |        3.6% | D7:25, D8.2:11                            |
|   8 | uniform  |   5,000 |     22 |       0.44% | D3:1, D6:14, D7:6, D8.2:1                 |
|   8 | balanced |   5,000 |      0 |          0% | —                                         |
|   9 | uniform  |   5,000 |      1 |       0.02% | D6:1                                      |
|   9 | balanced |   5,000 |      0 |          0% | —                                         |
|  10 | uniform  |   1,000 |      0 |          0% | —                                         |
|  10 | balanced |   1,000 |      0 |          0% | —                                         |

Interpretation:

- Random non-contiguous partition uniqueness collapses after 7×7: 11.5% at 7×7, 0.44% at 8×8, effectively 0 at 9×9/10×10.
- Random unique levels are **not trivial**: most rate D6 or D7, some D3/D4/D8.2. This is very different from the row-band prototype, which produced D0/D1 levels.
- The row-band triviality is therefore substantially a **generation-method bias**, not simply the statistical baseline for all color partitions.
- Pure random generation is not a viable path to 10×10 unique levels. It is useful for small-size/hard seeds and as evidence for what a stronger search must avoid: it must force uniqueness without collapsing into near-row-like partitions.

Reproduce with:

```bash
npm run stats:random -- 8 uniform 5000 309
npm run stats:random
```

### 4.6 Connected-growth prototype results

The connected-growth seed is now implemented in `src/core/generator.ts`:

- the intended stars are fixed;
- every color grows from its star with randomized multi-source growth;
- growth weights vary per color, so some regions can be boxed in and remain small;
- no equal-size or minimum-size constraint is applied;
- the existing boundary repair finishes uniqueness.

Observed runs:

|   n | seeds | found                    | ratings    | notes                              |
| --: | ----- | ------------------------ | ---------- | ---------------------------------- |
|   5 | 1–5   | 5/5                      | D0–D1      | several size-1 regions             |
|   6 | 1–5   | 5/5                      | D1         | small regions common               |
|   7 | 1–5   | 5/5                      | D0–D4      | seed 2 was D4                      |
|   8 | 1–5   | 5/5                      | D1–D2      | 6–63 ms                            |
|   9 | 1–3   | 3/3                      | D2, D3, D2 | 0.5–1.2 s                          |
|  10 | 1, 3  | 2/2 found; seed 2 failed | D4, D1     | 14–33 s; failure reached rainbow 2 |

The n=10 runs are still research-grade: one of three seeds failed in 10 attempts after ~45 s, and the successful ones took 14–33 s. But this is a major improvement over row-band, which failed at 9×9 in the same attempt budget.

Region sizes from connected growth vary naturally; observed minima were often 1–3 cells, with maxima around 2–2.3×`n`. This is the desired “small zones possible but not forced” behavior.

### 4.7 Targeted DFS repair

The targeted prototype (`generateTargeted`) avoids enumerating all placements:

1. build a connected-growth seed;
2. ask the exhaustive DFS for one or two alternative rainbow placements;
3. select a cell from an alternative and recolor it to a different adjacent color, which immediately makes that alternative non-rainbow;
4. preserve the intended solution and 4-connectivity;
5. repeat until the oracle reports unique.

This is fast because the uniqueness check is a pruned DFS, not a full placement enumeration. A single unique check on an 11×11 level was ~20–25 ms in the development TypeScript runtime.

Observed targeted-gen runs (development machine):

|   n | seeds | found | time range   | ratings |
| --: | ----- | ----: | ------------ | ------- |
|   8 | 1–5   |   5/5 | 2–46 ms      | D0–D3   |
|   9 | 1–5   |   5/5 | 3–50 ms      | D1–D6   |
|  10 | 1–5   |   5/5 | 12–534 ms    | D1–D6   |
|  11 | 1–5   |   5/5 | 32 ms–1.77 s | D1–D4   |

Examples:

- n=11 seed 4: 32 ms, D1, min region 1, max 23.
- n=11 seed 3: 76 ms, D4, min region 3, max 28.
- n=11 seed 1: 1.77 s, D2, min region 2, max 20.

This is the first method that is plausibly close to the “sub-second 11×11 on a phone” bar for easy/medium levels. It still needs phone/WASM benchmarking and does not yet target maximum difficulty specifically.

### 4.7.1 Growth/seed mode comparison

Targeted repair was run for 10 seeds per mode at n=9, 10, and 11. All runs found a level.

|   n | mode    | median time | max time | rating distribution                      |
| --: | ------- | ----------: | -------: | ---------------------------------------- |
|   9 | uniform |       24 ms |    84 ms | D1:1, D2:4, D3:4, D4:1                   |
|   9 | varied  |       16 ms |   154 ms | D0:1, D1:5, D2:1, D3:2, D6:1             |
|   9 | extreme |       36 ms |   149 ms | D1:7, D3:3                               |
|   9 | wavy    |       27 ms |   139 ms | D1:8, D3:1, D6:1                         |
|  10 | uniform |      113 ms |   804 ms | D0:1, D2:5, D3:3, D6:1                   |
|  10 | varied  |       60 ms |   1.96 s | D0:1, D1:6, D3:1, D4:1, D6:1             |
|  10 | extreme |       84 ms |   876 ms | D0:1, D1:3, D2:2, D3:1, D4:1, D5:1, D6:1 |
|  10 | wavy    |       86 ms |   232 ms | D0:3, D1:5, D2:1, D6:1                   |
|  11 | uniform |      647 ms |   4.40 s | D1:3, D2:2, D3:1, D4:3, D6:1             |
|  11 | varied  |      287 ms |   1.83 s | D0:1, D1:2, D2:2, D3:1, D4:3, D6:1       |
|  11 | extreme |      193 ms |   1.71 s | D1:5, D2:3, D3:1, D4:1                   |
|  11 | wavy    |      223 ms |   1.61 s | D0:1, D1:6, D2:1, D3:2                   |

Observations:

- all four modes are viable; no mode stands out as clearly superior in uniqueness;
- at n=11, `extreme` has the best median (~193 ms), `varied` the best max (~1.8 s), and `uniform` the worst median/max;
- all modes produce small regions naturally (observed minima were 1–3 cells);
- ratings were mostly D1–D4, with a single D6 in several modes; no D7/max appeared in this sample;
- **difficulty targeting is still unsolved**: uniqueness is easy enough, but landing exactly on a requested tier is not.

### 4.7.2 Larger targeted samples and n=12

A larger targeted sample (extreme growth, n=11, 50 seeds) found a unique level for every seed:

- median: **219 ms**
- max: **6.8 s**
- ratings: D0:3, D1:26, D2:16, D3:3, D4:2
- no D5/D6/D7/max in this sample

For n=12, 20 extreme-growth seeds produced 19 unique levels:

- median: **3.07 s**
- max: **16 s**
- one failure after ~18 s
- ratings: D0:1, D1:8, D2:3, D3:3, D4:3, D5:1

This confirms that targeted DFS scales to 12×12, but not yet to sub-second. The n=11 median is compatible with an on-phone target; the tail and n=12 are not.

A small unique-preserving hill-climb experiment started from a D1 n=11 level and reached D4 after ~264 boundary mutations, but not D6. This is promising for a future difficulty-targeting search, but it is not fast enough yet to satisfy the “any difficulty sub-second” bar.

### 4.7.3 Rating-targeted hill climb

`generateRated` implements a first difficulty-targeting prototype:

- generate a targeted unique candidate;
- if its rating is below the requested tier, apply random boundary moves that preserve uniqueness;
- keep moves that improve (or occasionally equal) the rating;
- restart with a new seed/candidate if the budget runs out.

Results with 2–3 candidates and 100–300 hill moves:

|   n | target | result                      |       time |
| --: | -----: | --------------------------- | ---------: |
|   9 |  D3–D5 | D6 on seed 1; seed 2 failed | 0.15–0.6 s |
|  10 |  D3–D5 | D6 on seeds 1–2             | 0.3–0.76 s |
|  11 |  D4–D6 | D6 on seeds 1–2             |  1.5–3.4 s |
|   8 |    max | failed                      |      0.3 s |
|   9 |    max | failed                      |     0.86 s |

Interpretation:

- difficulty targeting up to D6 is now practical in the research prototype, but not sub-second at n=11;
- maximum difficulty (D8.3+) did not appear in the small max-target sample;
- the hill climb is a useful hook, but exact/large-difficulty targeting still needs a stronger objective or a constructive method.

### 4.7.4 Saved hard-level sample

Twelve D4+/D6 generated levels were saved under `analysis/generated-hard/` (four each at n=9, n=10, n=11), plus a larger `analysis/generated-hard/11x11-d6/` set of 18 exact-D6 11×11 levels generated across connected, sprawl, wavy, and maze modes. They are research samples, not official corpus levels, and are intended for shape/difficulty analysis.

### 4.7.5 Maze seed

A maze seed builds a random spanning tree on the grid and grows regions along tree edges. This produces longer, more winding connected regions than ordinary multi-source growth. Across five seeds, n=9/10/11 found unique levels; examples included D6 at n=9 (seed 2), D6/D4 at n=10 (seeds 4/5), and D6 at n=11 (seed 5). One n=11 seed took 7.7 s, so it is not uniformly fast. The maze seed is another non-compact geometry worth sampling; the saved hard corpus remains the analysis source.

### 4.7.6 Shape analysis of the hard sample

`scripts/shape-metrics.ts` reports per-level and aggregate `--summary` data for `levels/` plus the saved hard sets (including the 18-level 11×11 D6 set). At the time of this analysis `levels/` still held the former reference corpus; details and tables are in `analysis/HARD_LEVEL_ANALYSIS.md`.

Main result: **there is no usable geometric signature for D6 at n=11.** Region-size histograms, perimeter, leaf/branch ratios, size entropy, adjacency degree, cycle rank, pin spacing and edge/corner pin counts all overlap between easy and hard levels.

The "hard levels have a tiny region" impression is selection bias:

| group                      | P(min ≤ 1) | P(min ≤ 2) | P(2+ one-cell regions) |
| -------------------------- | ---------: | ---------: | ---------------------: |
| generated D0–2 (81 levels) |        91% |        98% |                    57% |
| generated D3–5 (28 levels) |        75% |        86% |                    43% |
| generated D6 (18 levels)   |        72% |        94% |                    33% |

The former reference corpus included an 11×11 D6 level with minimum region size 4 (removed in v1.1.0), and generated `gen11-d6-017` has minimum size 3. Shape-only fitness is therefore not a promising generator objective.

### 4.7.7 Faster rating search

Three changes speed up D6 targeting:

1. **Memoized DP oracle** (`solveExhaustiveFast`): folds identical `(usedColumns, usedColors, lastColumn)` states. It answers uniqueness or collects up to 16 solutions and replaces the DFS in repair and hill climbing.
2. **Best-of-k lookahead**: each hill-climb step evaluates up to `lookahead` boundary moves and applies the best, instead of one random move.
3. **Warm restarts**: if a climb improves the level but misses the target, continue from its best partition rather than discarding it.

Measured on 12 seeds at n=11, target D6 (development machine):

| configuration                                        | found | median |   mean | expected time |
| ---------------------------------------------------- | ----: | -----: | -----: | ------------: |
| old default (1 move, no restarts)                    |  8/12 | 1.46 s | 2.66 s |        ~4.0 s |
| lookahead 6, 30 moves, 2 warm restarts, 3 candidates | 11/12 | 1.19 s | 1.44 s |       ~1.57 s |

With the new defaults across sizes:

|   n | D6 found | median |   mean | expected |
| --: | -------: | -----: | -----: | -------: |
|   9 |    18/20 | 266 ms | 328 ms |  ~364 ms |
|  10 |    15/20 | 937 ms | 1.34 s |  ~1.79 s |
|  11 |    11/12 | 1.22 s | 1.46 s |  ~1.59 s |

This is roughly a 2.5–3× improvement in expected time at n=11, but still not sub-second on the development machine. n=9 D6 is comfortably sub-second.

### 4.7.8 Path, spiral and constructivist experiments

**Hamiltonian-path seed (`path`).** A snake path is randomized with backbite moves, then cut into contiguous segments, one per solution star. This is O(n²) to build and yields long, winding regions. Across 15 seeds at n=11 it found 14/15 unique levels (median 431 ms) and included D4 and D7 samples. One D6 result had region sizes `[18,21,8,12,10,11,17,5,8,5,6]` — minimum size 5, again confirming that hard levels do not need tiny regions.

**Spiral seed (`spiral`).** The same path partitioning on a deterministic spiral. It was clearly worse: 8/15 unique, median 1.1 s, mostly D0–D3. Kept as an optional shape family, not a default.

**Constructive triangular families.** Colourings of the form `max(r, q)` or `min(r, q)`, where `q` is the column’s rank in the solution order, are unique by construction and rated D0, but they are _never connected_. Exhaustive checks over all permutations for n=6, 7, 8 found **zero** connected cases. Row/column permutations cannot repair this because the triangular argument depends on the rank order. A genuinely constructive connected family would need gadget composition, not a simple coordinate formula.

**Connectivizing hard random levels.** Random non-contiguous colorings are a good source of hard levels at tiny sizes:

|   n | unique / 120 random | tiers among unique |
| --: | ------------------: | ------------------ |
|   6 |                  23 | 22×D6, 1×D2        |
|   7 |                   3 | 2×D6, 1×D7         |
|   8 |                   0 | —                  |
|   9 |                   0 | —                  |

A greedy region-connectivization pass (recolour shortest paths between components, protecting stars) failed on all 169 tested n=7 D6/D7 candidates: it either oscillated between disconnecting colours or exhausted its budget. Even a successful pass would remove the scattering that caused the difficulty. This confirms method 7 is diagnostic only.

**D7 and max rarity.** Pool-and-filter over 50 targeted n=11 levels found about one D7 each for `maze` and `path` (~2%). Connected growth produced no D7 in 500 samples at n=8 and 500 at n=9. No maximum (D8.3+) level appeared in:

- 500 connected n=8 and 500 connected n=9 levels;
- 6,000 random non-contiguous n=7 levels;
- 60 mixed n=11 and 14 mixed n=12 levels;
- any bundled/reference level sampled before the corpus removal.

The current bounded-search D8.2 is strong enough that ordinary generation does not produce levels requiring D8.3+. Maximum difficulty therefore remains an open constructive problem.

**Quality-diversity collection.** `scripts/collect-diverse.ts` runs the rated generator across seed modes and keeps at most one level per `(mode, small-region bucket, large-region bucket)` cell. It produced 8 diverse D6 levels at n=9 in 2.9 s and 10 at n=11 in 48 s (with a few slow path/maze seeds). This is the practical pool/filter + diversity path until a stronger search or construction exists.

**Evolutionary prototype.** A small mutation-only population (6 individuals, 8 generations, 1–3 boundary moves per child) reached only D4 in 54 evaluations at n=11. Single boundary moves break uniqueness often enough that the population spends most of its budget on rejected children and did not outperform the lookahead hill climb. A stronger evolutionary version would need a crossover or a cheaper surrogate fitness; the quality-diversity collector is the practical version of this idea.

### 4.7.9 Method ranking and size ladder

`scripts/benchmark-methods.ts` ranks seed families and search settings on 11×11 D6 (12 seeds each). `scripts/run-size-ladder.sh` then tries the best methods at increasing sizes, stopping when a generation cannot finish within 60 s. Full tables are in `analysis/generated-hard/ladder/README.md`.

D6 ranking highlights (median of successful exact-D6 runs):

| method                              | success | median |    max |    std | reliability |
| ----------------------------------- | ------: | -----: | -----: | -----: | ----------- |
| connected-varied + old search       |    8/12 | 0.48 s | 0.68 s | 0.22 s | mixed       |
| sprawl-extreme                      |    8/12 | 0.84 s | 5.08 s | 1.83 s | mixed       |
| maze-varied                         |    7/12 | 1.01 s | 2.49 s | 0.79 s | mixed       |
| connected-varied + no warm restarts |   10/12 | 1.18 s | 2.97 s | 0.86 s | works       |
| connected-varied                    |   11/12 | 1.21 s | 4.14 s | 1.19 s | works       |
| maze-extreme                        |   10/12 | 2.37 s | 7.85 s | 2.27 s | works       |

`wavy-varied` has the lowest median (0.44 s) but only 2/12 success, so median alone is misleading. The practical defaults are `connected-varied` for reliability and `connected-varied + old search` for fastest successful runs.

Size ladder (wall time to produce one exact level, sweeping seeds):

| target               |    n=9 |   n=10 |   n=11 |    n=12 |    n=13 |        n=14 |
| -------------------- | -----: | -----: | -----: | ------: | ------: | ----------: |
| D6, connected-varied | 0.14 s | 1.68 s | 0.14 s | 19.96 s |  2.98 s |       >60 s |
| D6, old search       | 1.03 s | 2.79 s | 0.15 s |  9.30 s |  2.85 s | 60.6 s fail |
| D6, maze-extreme     | 1.33 s | 1.95 s | 8.20 s |  7.16 s | 14.15 s |       >60 s |
| D7, pool maze        |      — |      — | 1.03 s |   >60 s |       — |           — |
| D7, pool path        |      — |      — | 5.98 s |   >60 s |       — |           — |

D6 remains practical through n=13 under a 60 s budget. At n=14 the 60 s ladder stopped, but a dedicated 10-minute run of `connected-varied` found a D6 14×14 on seed 2 in **198.4 s (3m18s)**. So n=14 is reachable in ~3 minutes, just not in one minute. D7 is practical only at n=11 and becomes impractical at n=12. The times are heavy-tailed and non-monotonic because a single unlucky seed can dominate; n=12/n=13 D6 is faster than n=14 because some seeds solve quickly, not because the search scales smoothly.

The 14×14 run exposed a validator issue: the default DFS-based uniqueness check gave `unknown` at its 10M-node budget, while the memoized DP oracle proved the same level unique in ~1.1M nodes. Validation and rating now use `solveExhaustiveFast`, so deep-but-regular levels are verified instead of falsely reported as unknown.

D7 is sensitive to the repair budget: `maxMoves=120` found D7 on maze seed 2, while `maxMoves=150` found none in 153 tries. This is another sign that rare high-tier levels are seed/structure-dependent rather than smoothly searchable.

### 4.7.10 Parallel seed search

The search is embarrassingly parallel across seeds, although a single hill climb is sequential. `scripts/parallel-generate.ts` uses `worker_threads` to run independent seed sweeps and returns the first exact-tier level. On a 16-core machine with 8 workers, five 14×14 D6 runs all succeeded within a 120 s budget:

| trials |  median |    mean |     max |     std |
| ------ | ------: | ------: | ------: | ------: |
| 5/5    | 15.68 s | 22.56 s | 46.39 s | 15.62 s |

The single-threaded 14×14 run took 198.4 s on seed 2. The parallel run does not make one climb faster; it runs eight climbs at once, so a lucky seed wins early. The heavy tail is tamed by restarts rather than by parallelising a single search. CPU usage rises from one core (under 10% of a 16-core machine) to roughly half the machine with 8 workers.

This makes larger sizes practical: 14×14 D6 is a ~16 s median job with 8 workers, and 15×15 D6 succeeded in 283.8 s (seed 12, 2 attempts) under a 10-minute budget. The 16×16 boundary has not been tested. It does not change the maximum-difficulty picture, which is still a construction/search-structure problem.

### 4.7.11 D7 mutation and the 11×11 D7 corpus

D7 is not smoothly searchable by pool-and-filter. At n=11 the two known D7 seeds (maze seed 2, path seed 9) reproduce quickly, but subsequent 8-worker sweeps over thousands of levels found no new D7. D7 is strongly seed/structure-specific at this size.

Mutation works much better. Taking a known D7 and applying one uniqueness-preserving boundary move stayed D7 in **245/300** probes. A short random walk therefore generates D7 variants cheaply. `scripts/mutate-level.ts` implements this and produced the 11×11 D7 corpus in seconds:

- 2 pool seeds + 9 mutations, 11 levels kept after removing one near-duplicate (Hamming distance 0.008);
- all validate as 4-connected and unique D7;
- 11 distinct size profiles, with max regions from 23 to 31.

The mutation neighborhood is D7-rich because the hard structure is local: small boundary changes usually preserve the contradiction pattern that makes the level D7.

At 12×12, concurrent 6-worker pool searches found D7 seeds: `pool:path` in **63.6 s** (seed 110, 19 attempts) and `pool:maze` in **536.7 s** (seed 2142, 357 attempts). Mutating the path seed produced three more, giving five validated 12×12 D7 levels. D7 at 12×12 is feasible only with parallel pool search — the single-threaded 60 s run found none.

On maximum difficulty: across connected generation, random non-contiguous sampling, targeted hill climbing and D7 mutation, **no D8.3+ level has appeared**. The evidence is consistent with maximum being either nonexistent for these sizes or extraordinarily rare. The solver will keep supporting it, but it should not be planned as a generated content tier. D7 is the practical ceiling.

### 4.8 Conclusion

Uniqueness repair and difficulty targeting are now practical up to D6, with D7 available through pool-and-filter:

- targeted repair produces unique 5×5–11×11 levels (12×12 sometimes) in ~0.1–0.5 s at n=11;
- connected growth, maze, sprawl and path seeds all produce unique levels; path seeds add the most shape diversity;
- D6 targeting with the DP oracle, best-of-k lookahead and warm restarts has a ~1.2 s median / ~1.6 s expected time at n=11, and is sub-second at n=9;
- D7 appears in roughly 2% of targeted n=11 levels (`maze` and `path`), so pool-and-filter is the practical route; hill-climbing toward D7 is slow and unreliable;
- maximum difficulty (D8.3+) did not appear in thousands of generated or random samples. Reaching it requires a constructive gadget or a stronger search, not more shape tuning;
- shape metrics do not predict D6; the small-region pattern is selection bias (`analysis/HARD_LEVEL_ANALYSIS.md`);
- triangular colour families are unique by construction but disconnected, and greedy connectivization of hard random levels fails; neither is a production path;
- `collect:diverse` provides the current quality-diversity/pool-filter tool for varied hard samples.

## 5. Search-strategy candidates

1. **Solution-first + boundary repair** (current direction).
2. **Solution-first + random connected growth + repair** (more diverse seeds).
3. **Local search with a composite objective**: uniqueness, target tier, region size balance, connectivity.
4. **Separate pool/filter**: generate many unique levels quickly, then rate and select; this may be easier than exact targeting in one search.
5. **SAT/CP formulation** for region assignment with uniqueness constraints (research fallback; connectivity is the hard part).
6. **Curated generated packs** for common size/difficulty combinations, especially on mobile/offline (deferred; current app generates levels in-app and bundles only the example).

## 6. Fast exhaustive oracle

The uniqueness question can be answered by:

- a row-permutation DFS with bitmasks and adjacency/color pruning;
- stopping at two solutions for uniqueness;
- reporting `none/unique/multiple/unknown`.

This is the same decision problem as D8.∞, implemented as an optimized exhaustive mode. It is used for validation and pre-filtering, not as a player hint or difficulty tier. For 10×10 the raw placement space is ~479k, which is manageable; for larger n it grows quickly.

## 7. Open research questions

Resolved by the current prototype/integration: unique 10×10+ repair, seed/repair choices past the default, rating-targeted search, pool-and-filter for D7, and practical timing for 11+ sizes. Remaining questions:

- Can D8.3+ (maximum difficulty) be constructed or found reliably at all?
- Can n=11 D6 generation become sub-second on a phone, and can n=12+ D7 become practical?
- What region-size/aesthetic constraints are compatible with uniqueness and D6 targeting without hurting generation reliability?
- How should phone/emulator feedback refine the v1.1 work-budget and hedge constants?
- Is a CP/SAT fallback needed for very large experimental sizes?
- Would reusing solver analysis between high-tier auto-apply steps materially help D4–D7 on large boards?

## 8. Reference levels and current bundled content

Local reference screenshots in `data/lvl_img_meow/` (and UI references in `data/ui-reference/`) are git-ignored, not shipped, and not used by the app. They remain useful for visual/colorblind calibration only. The translated Meowdoku corpus that was derived from them was removed in v1.1.0 for asset licensing.

Current project-owned content:

- `levels/example-5.kdoku` — only bundled level (D0 example).
- `tests/fixtures/` — generated D1/D3/D6 fixtures and a multi-solution fixture.
- `analysis/generated-hard/` — saved generated research samples and manifests.

See `LEVEL_STATS.md`, `analysis/HARD_LEVEL_ANALYSIS.md`, and `analysis/generated-hard/` READMEs for current data.

## 9. Consistency profiling after v1.1.1

The production generator now includes an opt-in phase profiler and
`npm run bench:generation` reports per-size/difficulty median, mean, p90/p99,
max, >10×-median outlier rate, phase shares, deterministic work breakdown, and
shape distribution metrics.

Baseline profiling on a desktop Node run (n=9/11 Tricky/Hard) showed the
memoized uniqueness oracle and solver scoring dominated wall time; the original
work counter charged solver work only as one unit per step, undercounting
contradiction/propagation/analysis work. The work counter now charges weighted
solver internals and reports raw breakdown fields.

Low-risk hot-path optimizations (invariant-preserving) reduced the same
benchmark run from ~71s to ~43s total, with n=11 Tricky median dropping from
~2.5s to ~1.0s and n=11 Hard median from ~8.3s to ~4.6s while preserving shape
metrics. The remaining hot path is the memoized oracle, solver `buildAnalysis`,
and solver/hill-climb scoring; further optimization should be profile-driven.
Random scheduling now runs up to four hedged workers with difficulty-specific
seed-mode portfolios, and explicit-seed selection is deterministic
lowest-stream-index early finish. Budget-shape experiments (0.5×/1×/2×)
remain noisy at small sample sizes; the default stays 1× until phone profiling
and larger samples justify a change.
