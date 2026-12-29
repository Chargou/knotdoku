# Pack generation tooling

Offline, resumable tooling for pre-generating curated level packs. Raw staging
files live under `.pack-staging/` (git-ignored); only curated `*.kdokupack`
files under `levels/packs/` and the report in `analysis/PACKS_2026.md` are
committed.

## Scripts

- `scripts/pack-runner.ts` — calibration and generation driver using
  `node:worker_threads`. Jobs are deterministic seeds with deterministic work
  budgets; progress is appended immediately to `jobs.jsonl`, and resuming reuses
  completed jobs. Supports pool quotas and per-bucket quotas.
- `scripts/pack-worker.ts` — worker entry point. Supports rated generation,
  targeted pool search, and uniqueness-preserving mutation jobs, and classifies
  results into D3–D4, exact D6, exact D7, D8+ research, or outlier buckets.
- `scripts/pack-config.ts` — bucket list, modes, work-budget factors, quotas.
- `scripts/pack-curate.ts` — validates uniqueness, connectivity, pins, and
  exact rating, deduplicates canonical partitions (color relabeling + 8 grid
  symmetries), and writes the pool packs.
- `scripts/curate-the100.ts` — selects the ordered 100-level progression from
  dedicated candidates, including the largest D7 finale(s).
- `scripts/pack-d8.ts` — preserves any accidental D8.1/D8.2/max results under
  `analysis/generated-hard/d8/` with provenance metadata.
- `scripts/pack-report.ts` — final cross-pack validation, duplicate check,
  progression check, and shape/diversity report.

## Calibration summary (2026-12-29)

Calibration used deterministic seeds and the same worker implementation as
generation. Times are per job (including failures).

### Tricky (exact D3–D4 via `targetTier: 3`, `maxScore: 4`)

| size | jobs | accepted | mean ms | p50 ms | p90 ms |
| ---: | ---: | -------: | ------: | -----: | -----: |
|    8 |   64 |       53 |      76 |     55 |    197 |
|    9 |   64 |       56 |     155 |     75 |    356 |
|   10 |   64 |       50 |     356 |    285 |    686 |
|   11 |   64 |       47 |    1020 |    832 |   2047 |
|   12 |   64 |       39 |    3393 |   3022 |   6510 |

### D6 (exact D6, rated strategy)

| size | jobs | accepted | mean ms | p50 ms | p90 ms |
| ---: | ---: | -------: | ------: | -----: | -----: |
|    9 |   32 |       22 |     361 |    383 |    598 |
|   10 |   32 |       14 |     766 |    927 |   1122 |
|   11 |   32 |       13 |    2007 |   1941 |   3155 |
|   12 |   32 |       15 |    6114 |   6021 |   9805 |
|   13 |   32 |       11 |   17291 |  15259 |  30492 |
|   14 |   32 |        6 |   80587 |  70068 | 135233 |

### D7 (exact D7, rated strategy)

48 samples per size:

| size | accepted | mean ms | p50 ms | p90 ms |
| ---: | -------: | ------: | -----: | -----: |
|   11 |        1 |    3943 |   4032 |   5051 |
|   12 |        5 |   10853 |  10509 |  16193 |
|   13 |        1 |   23076 |  18554 |  46414 |

An initial targeted pool-search probe (`generateTargeted`, 48 samples per size)
produced no D7 at 11/12/13, so rated search with the work budget was retained
for D7 buckets.

### The 100 candidates

Dedicated buckets use lower/upper rating windows to produce a smooth
progression. Small-size samples were effectively instant (sizes 5–7) and
tricky ranges (8–9) were ~0.1 s/job; hard buckets were 1–3 s/job.

## Generation and curation commands

```bash
# Main pools (resumable; add/modify --bucket-quotas as needed)
npx tsx scripts/pack-runner.ts generate --workers=12 \
  --stage=.pack-staging/pools --bucket-quotas=... \
  --buckets=tricky-8,...,d7-13

# The 100 candidate pool and finale searches
npx tsx scripts/pack-runner.ts generate --workers=2 \
  --stage=.pack-staging/the100 --buckets=t100-5,... --bucket-quotas=...
npx tsx scripts/pack-runner.ts generate --workers=2 \
  --stage=.pack-staging/the100-finale --buckets=t100-13,t100-14 --bucket-quotas=...

# Curate and validate
npx tsx scripts/pack-curate.ts --pack=tricky --stage=.pack-staging/pools \
  --outdir=levels/packs --target=tricky-8=220,...
npx tsx scripts/pack-curate.ts --pack=d6-d7 --stage=.pack-staging/pools \
  --outdir=levels/packs --target=...
npx tsx scripts/pack-curate.ts --pack=outliers --stage=.pack-staging/outliers \
  --outdir=levels/packs
npx tsx scripts/curate-the100.ts \
  --stages=.pack-staging/the100,.pack-staging/the100-finale --outdir=levels/packs

# Preserve D8+ research accidents and produce the final report
npx tsx scripts/pack-d8.ts --stages=.pack-staging/pools,.pack-staging/the100,.pack-staging/the100-finale,.pack-staging/outliers
npx tsx scripts/pack-report.ts --packdir=levels/packs --report=analysis/PACKS_2026.md
```

The generator has no wall-clock cutoffs or hidden round caps; all job limits
are deterministic work budgets. The runner's optional `--budget-seconds` is an
operational scheduling limit for the offline process only and does not affect
which levels are accepted.

## Final results (2026-12-29 run)

- **Tricky 8–12:** 1,000 levels (D3: 823, D4: 177; sizes 220/220/200/190/170 for 8–12).
- **Hard & Expert 9–14:** 333 levels (250 exact D6, 83 exact D7; sizes 9:55, 10:55, 11:75, 12:100, 13:43, 14:5).
- **The 100:** 100 ordered levels from 5×5 to 14×14, ending with a 13×13 exact D7 and a 14×14 exact D7.
- **Outliers:** 2 fresh levels — a 15×15 exact D6 and a 16×16 D5. Larger-size probes (17–24) did not yield additional levels in the time budget, and the historical 15×15 D6 fallback was not needed.
- **D8+ research:** no accidental D8.1/D8.2/max levels were produced; the reserved directory is `analysis/generated-hard/d8/`.
- **Verification:** all 1,435 packed levels re-validated (unique, 4-connected, pins match, exact rating), with zero canonical duplicates across packs. See `analysis/PACKS_2026.md`.

## Bundled release

The curated packs generated by this workflow ship by default in Knotdoku 1.2.0
and are loaded through the in-app main menu and Level Packs browser.
