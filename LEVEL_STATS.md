# Level Statistics

> **Historical note (v1.1.0):** The translated Meowdoku corpus was removed
> for F-Droid/asset licensing. The statistics below describe that removed
> corpus. The current bundled level is `levels/example-5.kdoku`; generated
> samples live under `analysis/generated-hard/`.

This document records shape/size statistics for the current translated corpus. It is exploratory, not normative.

Reproduce with:

```bash
npm run stats:corpus
```

## Method

- Every `.kdoku` level is parsed and rated with the current solver/rating version.
- Invalid/unrated levels (the known multi-solution `meow7`) are excluded from aggregates.
- Color size = number of cells in a color.
- A **line** color means every cell of that color shares one row or one column:
  - `line2` = line color of size ≥ 2;
  - `line3` = line color of size ≥ 3;
  - `line4` = line color of size ≥ 4.
- Tetromino checks are exact, up to rotation/reflection:
  - `T`, `L`, `S`, `I`, `square`.
  - `single`, `domino`, `trio`, `tetro` are counts by size, not shape.
- Note: the arithmetic mean color size is always exactly `n` because `n` colors partition `n × n` cells. The useful statistics are median, minimum, maximum, and distribution.

## Current hard levels

The current `D4+` corpus is small: three levels, all rated `D6`.

| Level          |   n | Rating | Color sizes                         | Min | Median | Max | Lines ≥2 |   T |   L | Single |
| -------------- | --: | ------ | ----------------------------------- | --: | -----: | --: | -------: | --: | --: | -----: |
| `meow231`      |   8 | D6     | 9, 11, 9, 9, 9, 5, 11, 1            |   1 |      9 |  11 |        0 |   0 |   0 |      1 |
| `meow7correct` |  11 | D6     | 26, 27, 8, 4, 7, 5, 6, 13, 6, 8, 11 |   4 |      8 |  27 |        0 |   0 |   1 |      0 |
| `meowg2`       |   8 | D6     | 14, 6, 8, 16, 5, 3, 4, 8            |   3 |      7 |  16 |        1 |   1 |   0 |      0 |

There are currently no `D4` or `D5` cluster-rated corpus levels; the hard sample is entirely forced-contradiction (`D6`).

For a slightly larger band, `D3+` adds:

| Level   |   n | Rating | Color sizes                       | Min | Median | Max | Lines ≥2 |   T |   L | Square |
| ------- | --: | ------ | --------------------------------- | --: | -----: | --: | -------: | --: | --: | -----: |
| `meow1` |  10 | D3     | 7, 16, 15, 3, 25, 6, 15, 2, 5, 6  |   2 |    6.5 |  25 |        1 |   0 |   0 |      0 |
| `meow5` |  10 | D3     | 14, 10, 9, 23, 16, 5, 4, 12, 5, 2 |   2 |    9.5 |  23 |        2 |   0 |   0 |      1 |

## Aggregates

All rated levels (12 levels, 112 colors):

- color size: median 8, min 1, max 27;
- per-level smallest color: mean 2.0, median 2;
- per-level largest color / n: mean 2.16;
- colors in at least one line: 15 (13.4%), present in 9/12 levels (75%);
- line of size ≥3: 10 (8.9%), present in 7/12 levels (58%);
- T tetromino: 5 (4.5%), present in 4/12 levels (33%);
- L: 1, I: 1, square: 1; S: 0.

`D3+` (5 levels, 47 colors):

- color size: median 8, min 1, max 27;
- per-level smallest color: mean 2.4, median 2;
- per-level largest color / n: mean 2.13;
- line ≥2: 4 colors, present in 3/5 levels;
- line ≥3: 2 colors, present in 2/5 levels;
- T: 1, L: 1, square: 1; no I/S.

`D4+` (3 levels, 27 colors):

- color size: median 8, min 1, max 27;
- per-level smallest color: mean 2.67, median 3;
- per-level largest color / n: mean 1.94;
- line ≥2: 1 color, present in 1/3 levels;
- T: 1, L: 1; no square/I/S.

## Observations and caveats

- The hard sample is too small to establish a shape signature. Three D4+ levels cannot distinguish a real pattern from coincidence.
- **No single “hard shape” is dominant.** In D4+, one level has a large region plus a single cell (`meow231`), one has an L tetromino and a huge region (`meow7correct`), and one has both a line and a T tetromino (`meowg2`).
- **Lines are common across the corpus but not especially common in the hard sample.** 75% of all levels have at least one line color of size ≥2; only one of three D4+ levels does. The sample is too small to call this a trend.
- **T tetrominoes are not frequent.** They appear in 4/12 levels overall and 1/3 hard levels. L, I, and square shapes are rare; S is absent.
- Hard levels do tend to have **a large region relative to n** and at least one small region, but the spread is wide (e.g. 27 cells in an 11×11 level).
- The rating is driven by contradictions/deep search, not by a simple local color shape. A shape census is not enough to predict difficulty.

## Next measurements

- Collect more D4+ contiguous levels before drawing shape conclusions.
- Compare against random unique D4+ levels (non-contiguous) to separate “hardness shapes” from “connected-region shapes”.
- Record region adjacency graphs, boundary complexity, and size skew (max/n, min/n) rather than only individual polyomino names.
- Track whether any pattern is over-represented in hard levels versus an unrated or easier control corpus.
