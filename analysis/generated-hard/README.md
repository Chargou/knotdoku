# Generated Hard Levels

These are generated research levels, not official bundled levels.

- `*.kdoku`: valid unique levels with pins and metadata comments.
- `manifest.json`: generator parameters and size/rating metrics for this directory.
- Subdirectories group samples by size:
  - `n9/`
  - `n10/`
  - `11x11-d6/` — 18 varied-generator D6 11x11 samples
  - root currently contains four n=11 samples.

Generation command:

```bash
npm run collect:hard -- <size> <minimum-tier> <count> <output-dir> [max-seeds]
```

Example:

```bash
npm run collect:hard -- 11 4 4 analysis/generated-hard 20
```

These levels were produced with targeted unique generation plus rating-targeted
hill climbing/annealing. They are intended for shape, size-distribution, and
difficulty-pattern analysis.

They are not part of the official level corpus and should not be added to the
bundled UI without a separate review.
