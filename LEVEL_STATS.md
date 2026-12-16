# Level Statistics

Shape/size statistics for bundled levels under `levels/`. This document is
exploratory, not normative.

The earlier translated Meowdoku corpus and its detailed statistics tables were
removed in v1.1.0 for asset licensing (see `DECISIONS.md` D013/D019). Historical
tables remain available in git history; generated research-sample analysis
lives in `analysis/HARD_LEVEL_ANALYSIS.md`.

Reproduce the bundled-level report with:

```bash
npm run stats:corpus
```

## Method

- Every `.kdoku` file in `levels/` is parsed and rated with the current
  solver/rating version.
- Invalid/unrated levels are excluded from aggregates.
- Color size = number of cells in a color.
- A **line** color means every cell of that color shares one row or one column:
  - `line2` = line color of size ≥ 2;
  - `line3` = line color of size ≥ 3;
  - `line4` = line color of size ≥ 4.
- Tetromino checks are exact, up to rotation/reflection (`T`, `L`, `S`, `I`,
  `square`); `single`, `domino`, `trio`, `tetro` are counts by size, not shape.
- The arithmetic mean color size is always exactly `n` because `n` colors
  partition `n × n` cells. Useful statistics are median, minimum, maximum, and
  distribution.

## Current bundled level

| Level       |   n | Rating | Color sizes   | Min | Median | Max | Lines ≥2 | single |
| ----------- | --: | ------ | ------------- | --: | -----: | --: | -------: | -----: |
| `example-5` |   5 | D0     | 5, 8, 1, 6, 5 |   1 |      5 |   8 |        2 |      1 |

Aggregates (`npm run stats:corpus`):

- 1 rated level, 5 colors;
- color size: min 1, max 8, mean 5, median 5;
- per-level smallest color: 1; largest color / n: 1.6;
- 2 line colors (sizes ≥2, ≥3, and ≥4: both are length-5/8 lines);
- one single-cell region; no T/L/S/I/square tetromino shapes.

## Generated research samples

The larger generated sets under `analysis/generated-hard/` are research
samples, not bundled official levels. Their shape/difficulty analysis (including
the finding that region shape alone does not predict D6) is in
`analysis/HARD_LEVEL_ANALYSIS.md` and `RESEARCH.md`.

## Next measurements

- Collect a curated set of self-generated levels before adding an optional
  bundled pack, and report its distribution here.
- Track region-size balance, adjacency complexity, and difficulty mix across
  generated packs.
- Keep `npm run stats:corpus` as the single source for bundled-level stats.
