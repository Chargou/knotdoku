# Difficulty and size ladder

> Historical research sample generated before the v1.1 seed-mixer/work-budget scheduler. Files are kept as-is and covered by the repository license.

Generated levels for the D6/D7 size experiment. All files validate as
4-connected and unique, and their ratings match the requested tier.

## D6 method ranking — 11×11, 12 seeds per method

Times in seconds, measured over successful exact-D6 runs. Ranked by median.

| method                              |  D6 success | D6 median | D6 mean | D6 max | D6 std | D7 seen | reliability |
| ----------------------------------- | ----------: | --------: | ------: | -----: | -----: | ------: | ----------- |
| wavy-varied                         |  2/12 (17%) |      0.44 |    0.44 |   0.55 |   0.16 |       0 | often fails |
| connected-varied + old search       |  8/12 (67%) |      0.48 |    0.42 |   0.68 |   0.22 |       0 | mixed       |
| sprawl-extreme                      |  8/12 (67%) |      0.84 |    1.74 |   5.08 |   1.83 |       0 | mixed       |
| maze-varied                         |  7/12 (58%) |      1.01 |    1.10 |   2.49 |   0.79 |       1 | mixed       |
| connected-varied + no warm restarts | 10/12 (83%) |      1.18 |    1.08 |   2.97 |   0.86 |       0 | works       |
| connected-varied                    | 11/12 (92%) |      1.21 |    1.37 |   4.14 |   1.19 |       0 | works       |
| path-varied                         |  6/12 (50%) |      2.17 |    2.61 |   6.25 |   1.87 |       1 | mixed       |
| maze-extreme                        | 10/12 (83%) |      2.37 |    2.50 |   7.85 |   2.27 |       0 | works       |
| spiral-varied                       |  3/12 (25%) |      2.72 |    3.32 |   5.91 |   2.34 |       0 | often fails |
| connected-extreme                   | 10/12 (83%) |      2.75 |    2.32 |   6.59 |   1.95 |       0 | works       |

Median alone is misleading: `wavy-varied` has the lowest median but only 17%
success. The best practical defaults are `connected-varied` (reliable) and
`connected-varied + old search` (fastest successful runs, but flaky).

Reproduce:

```bash
npm run bench:methods -- 11 6 12
```

## D6 size ladder

Each cell is the wall time to produce one exact D6 level, sweeping seeds until
success. A method stops at the first size that exceeds the 60 s budget.

| method                        |              n=9 |       n=10 |       n=11 |       n=12 |       n=13 |                             n=14 |
| ----------------------------- | ---------------: | ---------: | ---------: | ---------: | ---------: | -------------------------------: |
| connected-varied              |           0.14 s |     1.68 s |     0.14 s |    19.96 s |     2.98 s |     **198.4 s** (10-min budget)† |
| connected-varied + old search | 1.03 s (4 seeds) | 2.79 s (5) | 0.15 s (1) | 9.30 s (3) | 2.85 s (1) | **60.6 s** (3 seeds, all failed) |
| maze-extreme                  |           1.33 s | 1.95 s (2) |     8.20 s |     7.16 s |    14.15 s |    **>60 s** (timed out at 70 s) |

† The 60-second ladder stopped at n=14, but a dedicated 10-minute run of
`connected-varied` found a D6 14×14 on seed 2 in **198.4 s (3m18s)**. So the
practical cutoff depends on the budget: n=14 is reachable in ~3 minutes, but not
in 60 seconds.

D6 scaling is not smooth: n=12 and n=13 are heavy-tailed because a single
unlucky seed can dominate. n=9–13 are all comfortably under a minute for at
least one method.

## D7 size ladder

D7 was not found at n=9 or n=10 in 40-sample pool tests, so the ladder starts at
n=11. D7 generation uses pool-and-filter (`generateTargeted` + rate) with
`maxMoves=120`; that budget is important — `maxMoves=150` produced no D7 in 153
tries, while 120 found one on seed 2.

| method           |             n=11 |                             n=12 |
| ---------------- | ---------------: | -------------------------------: |
| pool:maze:varied | 1.03 s (2 seeds) | **>60 s** (50 attempts, best D6) |
| pool:path:varied | 5.98 s (9 seeds) | **>60 s** (36 attempts, best D6) |

D7 **stops being practical at n=12**. Even at n=11 it depends on finding a rare
seed: roughly 2% of targeted levels are D7.

## Parallel seed search

`scripts/parallel-generate.ts` runs independent seed sweeps in `worker_threads`
and returns the first exact-tier result. On a 16-core machine with **8 workers**,
five 14×14 D6 runs over disjoint seed ranges all succeeded within a 120 s budget:

| trial | seed base | winning seed | wall time |
| ----- | --------: | -----------: | --------: |
| 1     |         1 |            3 |    7.45 s |
| 2     |         9 |           12 |   13.55 s |
| 3     |        17 |           18 |   15.68 s |
| 4     |        25 |           31 |   29.73 s |
| 5     |        33 |           34 |   46.39 s |

- success: **5/5**
- median: **15.68 s**
- mean: **22.56 s**
- max: **46.39 s**
- std: **15.62 s**

Compare with the single-threaded 14×14 run, which spent **198.4 s** on seed 2.
The parallel win is not that a single climb got faster — the climb is still
sequential — it is that eight independent climbs run at once, so a lucky seed
wins early. That cuts the heavy tail dramatically.

The five levels are saved in `parallel-n14/`; all validate as unique D6, with
quite different size profiles (max region 28–43).

A **15×15 D6** run with the same 8 workers and a 10-minute budget succeeded on
seed 12 in **283.8 s (4m44s)**, after 2 attempts. It validates as unique D6, with
sizes `[1,1,25,40,3,29,35,4,36,4,18,12,1,14,2]` and max region 40. So with 8
workers the rough picture is:

- 14×14 D6: ~16 s median (5/5)
- 15×15 D6: ~5 min (1/1)
- 16×16: not attempted yet

## Stop conditions

- D6 n=14: the 60-second ladder stopped (two methods exceeded 60 s; one failed
  after 60.6 s). A later 10-minute run succeeded in 198.4 s.
- D7 n=12: both methods exceeded 60 s without finding a D7. Stopped.

The 14×14 D6 level is `ladder-6-n14-rated-connected-varied.kdoku`. It validates
as 4-connected and unique (the DP oracle needs ~1.1M nodes), and rates D6 with
region sizes `[17,21,2,10,11,24,10,7,5,40,8,38,2,1]`.

No maximum (D8.3+) level was found during these runs.

See `manifest.json` for per-level method, seed, time, attempts, and region sizes.
