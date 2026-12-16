# 12x12 D7 corpus

> Historical research sample generated before the v1.1 seed-mixer/work-budget scheduler. Files are kept as-is and covered by the repository license.

Five validated 12x12 levels rated exactly D7. All are 4-connected and unique.

## Method

Two pool seeds came from concurrent 6-worker searches over 10 minutes:

- `pool:path` found one in **63.6 s** (seed 110, 19 attempts);
- `pool:maze` found one in **536.7 s** (seed 2142, 357 attempts).

The other three are mutations around the path seed.

## Levels

| file                                          | sizes                                       | min | median | max |
| --------------------------------------------- | ------------------------------------------- | --: | -----: | --: |
| `mutated-7-n12-s5-01.kdoku`                   | 20, 10, 12, 1, 10, 13, 18, 6, 6, 17, 12, 19 |   1 |     12 |  20 |
| `mutated-7-n12-s5-02.kdoku`                   | 21, 10, 11, 1, 10, 14, 18, 6, 6, 16, 12, 19 |   1 |     12 |  21 |
| `mutated-7-n12-s5-03.kdoku`                   | 22, 9, 11, 1, 10, 15, 17, 5, 6, 16, 13, 19  |   1 |     13 |  22 |
| `parallel-7-n12-pool-maze-varied-s1-w5.kdoku` | 2, 30, 15, 11, 12, 24, 11, 15, 13, 7, 1, 3  |   1 |     12 |  30 |
| `parallel-7-n12-pool-path-varied-s1-w1.kdoku` | 9, 21, 10, 11, 1, 14, 6, 6, 18, 17, 12, 19  |   1 |     12 |  21 |

## Reproduce

```bash
npm run generate:parallel -- 7 12 pool:path:varied 6 600000 analysis/generated-hard/d7/12x12 1
npm run generate:parallel -- 7 12 pool:maze:varied 6 600000 analysis/generated-hard/d7/12x12 1
npm run mutate:level -- analysis/generated-hard/d7/12x12/parallel-7-n12-pool-path-varied-s1-w1.kdoku 7 3 analysis/generated-hard/d7/12x12 3 5
```
