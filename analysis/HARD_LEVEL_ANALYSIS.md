# Hard-level shape analysis

Research note for the generated 11×11 D6 sample. These levels are research
samples, not official/bundled content.

> **Historical note (v1.1.0):** This analysis originally included rows from the
> translated reference corpus that was bundled at the time. That corpus was
> removed in v1.1.0 for asset licensing; those rows are kept below as
> historical measurements and labelled "former reference". Current bundled
> content is only `levels/example-5.kdoku`; generated sets remain in
> `analysis/generated-hard/`.

## Data

- `analysis/generated-hard/11x11-d6/` — 18 generated 11×11 levels, all exactly D6.
- `analysis/generated-hard/` — earlier D4+/D6 samples at n=9/10/11 (including root/path samples).
- Former reference corpus (removed in v1.1.0) — 11 levels at n=8/10/11, including one known multi-solution fixture excluded from rating.
- A 113-level generated baseline at 11×11 across the same seed/growth modes,
  rated D0–D6, used only for comparison.

Reproduce the per-level metrics:

```bash
npm run stats:shape
```

Aggregate table:

```bash
npm run stats:shape -- --summary
```

## Aggregate metrics

| group                 | levels | ratings             | min size (median) | max size (median) | <=3 cells (median) | perimeter/cell | leaf ratio | size entropy |
| --------------------- | -----: | ------------------- | ----------------: | ----------------: | -----------------: | -------------: | ---------: | -----------: |
| former reference n=10 |      6 | D1:1 D2:3 D3:2      |                 2 |              24.5 |                  2 |           2.01 |       0.24 |         2.04 |
| former reference n=11 |      3 | D2:1 D6:1 unrated:1 |                 4 |                26 |                  0 |           1.72 |       0.16 |         2.20 |
| former reference n=8  |      2 | D6:2                |                 2 |              13.5 |                  1 |           1.98 |       0.20 |         1.95 |
| hard corpus n=10      |      4 | D4:1 D6:3           |                 2 |                28 |                3.5 |           1.67 |       0.21 |         1.96 |
| hard corpus n=11      |      4 | D4:1 D6:3           |                 1 |              24.5 |                  2 |           1.72 |       0.19 |         2.17 |
| hard corpus n=9       |      4 | D6:4                |                 1 |              25.5 |                2.5 |           1.84 |       0.18 |         1.85 |
| hard n=11 D6          |     18 | D6:18               |                 1 |                30 |                  3 |           1.74 |       0.19 |         2.07 |

## Finding 1: tiny regions are not a hard-level signature

The first visual impression is that hard levels contain one or two very small
colors. That is true, but it is also true of easy levels.

For the generated 11×11 baseline:

| group            | P(min ≤ 1) | P(min ≤ 2) | P(min ≤ 3) | P(two or more 1-cell colors) | P(3+ regions of size ≤ 3) |
| ---------------- | ---------: | ---------: | ---------: | ---------------------------: | ------------------------: |
| D0–2 (81 levels) |        91% |        98% |        99% |                          57% |                       54% |
| D3–5 (28 levels) |        75% |        86% |        89% |                          43% |                       43% |
| D6 (18 levels)   |        72% |        94% |       100% |                          33% |                       61% |

Tiny regions are _more_ common in easy levels, not less. They are a natural
side effect of multi-source connected growth, not a difficulty lever.

Concrete counterexamples:

- former reference 11×11 D6 level (removed in v1.1.0) — sizes `[26, 27, 8, 4, 7, 5, 6, 13, 6, 8, 11]`, no region below size 4;
- `analysis/generated-hard/path-11-D6-wide.kdoku` — generated 11×11 D6, sizes `[18, 21, 8, 12, 10, 11, 17, 5, 8, 5, 6]`, minimum size 5;
- `analysis/generated-hard/11x11-d6/gen11-d6-017-...` — generated D6 with minimum size 3.

## Finding 2: shape metrics barely separate the classes

The medians for perimeter/cell, leaf ratio, size entropy, adjacency degree,
cycle rank, pin spacing, edge/corner pins, and row/column spans are essentially
identical between D0–2, D3–5 and D6 at n=11. The distributions overlap almost
completely.

The only weak signals in the generated D6 sample are:

- slightly larger maximum region (median 30 vs 28 for easy), and
- slightly more levels with three or more regions of size ≤ 3 (61% vs 54%).

Both differences are small, and with 18 hard samples they are not reliable
enough to use as a generator objective. The user-visible small-color pattern is
selection bias: hard levels are inspected individually and the small colors are
memorable.

## Finding 3: there is no single geometry to target

D6 levels in the sample have very different shapes:

- compact blobs with one giant region (`[37, 5, 6, 3, 2, 22, 21, 4, 7, 1, 13]`);
- balanced medium regions (`[12, 11, 9, 3, 10, 12, 7, 15, 6, 25, 11]`);
- long maze/sprawl shapes with several 1-cell regions
  (`[3, 30, 5, 6, 8, 1, 1, 11, 33, 11, 12]`).

The common factor is not geometry but the existence of a near-solution that the
human solver can only eliminate by a contradiction. That is a property of the
candidate sets, not of widths, perimeters or region-size histograms.

## Implication for generation

A shape-only fitness is unlikely to work. The useful directions are:

1. search on solver traces (which rules fire, how deep contradiction goes);
2. best-of-k / warm-restart local search over partitions with a uniqueness
   oracle;
3. constructive or CP-based methods if exact high tiers must be guaranteed.

The generator now implements (2) and a memoized uniqueness oracle, and keeps
the non-compact seeds (sprawl, maze) available for diversity.
