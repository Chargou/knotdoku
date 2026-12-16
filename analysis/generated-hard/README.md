# Generated Hard Levels

These are generated research levels, not official bundled levels. They were
produced during the M3a/M3b research phase (before the v1.1 seed-mixer/work-budget
scheduler); the files are kept as historical samples and are covered by the
repository license.

- `*.kdoku`: valid unique levels with pins and metadata comments.
- `manifest.json`: generator parameters and size/rating metrics for this directory.
- Subdirectories group samples by size/purpose:
  - `n9/`, `n10/` — targeted D6 samples
  - `11x11-d6/` — 18 varied-generator D6 11x11 samples
  - `d7/11x11/`, `d7/12x12/` — D7 corpora built by pool search + mutation
  - `ladder/` — D6/D7 method/size experiments and parallel n=14 samples
  - root contains five n=11 samples (four `generated-11-*` and `path-11-D6-wide`).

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

They are not part of the official bundled corpus and should not be added to the
bundled UI without a separate review. Current bundled content is only
`levels/example-5.kdoku`.
