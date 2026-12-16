# 11x11 D7 corpus

> Historical research sample generated before the v1.1 seed-mixer/work-budget scheduler. Files are kept as-is and covered by the repository license.

Eleven validated 11x11 levels rated exactly D7. All are 4-connected and unique.

## Method

Two levels came from an 8-worker pool search over many seeds (`maze` and `path`).
The rest came from mutating those levels: a single boundary move that preserves
connectivity and uniqueness stays D7 about 82% of the time (245/300 in a probe),
so a short random walk produces new D7 variants cheaply.

Near-duplicates were filtered by pairwise Hamming distance; one pair one cell
apart was removed.

## Levels

| file                                          | sizes                                  | min | median | max |
| --------------------------------------------- | -------------------------------------- | --: | -----: | --: |
| `mutated-7-n11-s1-01.kdoku`                   | 23, 13, 10, 6, 3, 11, 5, 10, 14, 22, 4 |   3 |     10 |  23 |
| `mutated-7-n11-s1-02.kdoku`                   | 22, 13, 10, 6, 4, 11, 4, 10, 14, 23, 4 |   4 |     10 |  23 |
| `mutated-7-n11-s1-04.kdoku`                   | 22, 13, 10, 6, 5, 11, 4, 10, 14, 22, 4 |   4 |     10 |  22 |
| `mutated-7-n11-s1-05.kdoku`                   | 23, 13, 9, 6, 4, 12, 4, 10, 13, 23, 4  |   4 |     10 |  23 |
| `mutated-7-n11-s2-01.kdoku`                   | 23, 9, 13, 6, 4, 8, 4, 7, 29, 11, 7    |   4 |      8 |  29 |
| `mutated-7-n11-s2-02.kdoku`                   | 23, 9, 13, 6, 4, 8, 4, 7, 30, 10, 7    |   4 |      8 |  30 |
| `mutated-7-n11-s2-03.kdoku`                   | 24, 8, 13, 6, 4, 8, 4, 7, 31, 10, 6    |   4 |      8 |  31 |
| `mutated-7-n11-s2-04.kdoku`                   | 24, 7, 13, 7, 4, 8, 4, 7, 31, 10, 6    |   4 |      7 |  31 |
| `mutated-7-n11-s2-05.kdoku`                   | 23, 7, 14, 7, 4, 8, 4, 7, 31, 10, 6    |   4 |      7 |  31 |
| `parallel-7-n11-pool-maze-varied-s1-w1.kdoku` | 10, 24, 3, 12, 6, 4, 12, 10, 14, 22, 4 |   3 |     10 |  24 |
| `parallel-7-n11-pool-path-varied-s9-w0.kdoku` | 22, 8, 8, 28, 7, 9, 6, 4, 4, 11, 14    |   4 |      8 |  28 |

## Reproduce

```bash
# pool seeds
npm run generate:parallel -- 7 11 pool:maze:varied 8 120000 analysis/generated-hard/d7/11x11 1
npm run generate:parallel -- 7 11 pool:path:varied 8 120000 analysis/generated-hard/d7/11x11 9
# mutations around a seed
npm run mutate:level -- analysis/generated-hard/d7/11x11/parallel-7-n11-pool-maze-varied-s1-w1.kdoku 7 5 analysis/generated-hard/d7/11x11 3 1
npm run mutate:level -- analysis/generated-hard/d7/11x11/parallel-7-n11-pool-path-varied-s9-w0.kdoku 7 5 analysis/generated-hard/d7/11x11 3 2
```
