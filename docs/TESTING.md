# Testing Strategy

The solver/generator is the highest-risk part of the project; testing is organized around a fast exhaustive oracle and differential checks against the human solver.

**Current status (v1.1.1):** 144 tests across 15 files pass (`npm test`). Core tests run under Node; UI tests run with `jsdom`. Fixtures live in `tests/fixtures/` and bundled levels in `levels/`.

## 1. Test layers

### 1.1 Unit tests

- Level parser, validator, and serializer (`tests/core/level.test.ts`, `validation.test.ts`, `serialize.test.ts`).
- Save-state parser/validator and bundle matching (`tests/core/save.test.ts`).
- Cell/unit model and derived invariants.
- Win/conflict checks.
- Each solver rule: preconditions, action, soundness, no-op/termination (`tests/core/solver.test.ts`, `d8.test.ts`).
- Rating/ordering (`tests/core/rating.test.ts`).

### 1.2 Property and differential tests

For random boards and reachable states:

- **Soundness**: any cell crossed by a technique is not a pin in any solution consistent with the state.
- **Forced placement soundness**: any cell placed by a forced rule is a pin in every solution consistent with the state.
- **Termination**: the escalating solver reaches a fixed point or a defined result in finite steps.
- **No-op immunity**: a technique that produces no state change is not counted as progress.
- **Uniqueness equivalence**: for generated levels, a complete sound solve implies uniqueness; a multi-solution level cannot be fully solved.

Current differential tests cover solver step soundness on the example/synthetic levels, generated fixtures in `tests/fixtures/`, and exhaustive-oracle agreement on bundled/generated/multi-solution fixtures. Broader randomized property coverage remains a possible expansion.

Small sizes make exhaustive solution enumeration practical:

| n   | valid placements |
| --- | ---------------: |
| 4   |                2 |
| 5   |               14 |
| 6   |               90 |
| 7   |              646 |
| 8   |            5,242 |
| 9   |           47,622 |
| 10  |          479,306 |
| 11  |        5,296,790 |
| 12  |       63,779,034 |

A valid placement is a permutation `σ` with `|σ(r+1) − σ(r)| > 1`. The table is the pre-color solution space; color uniqueness reduces it further.

### 1.3 Differential checks

Run the human solver and the exhaustive oracle on the same levels and states:

- If the human solver fully solves, the oracle must report `unique` (when established).
- If the oracle reports `multiple`, the human solver must not fully solve without an unsound step.
- Any disagreement is a soundness/completeness bug.

Differential coverage spans D0–D1, cluster tiers, D3/D6/D7, and D8 direct/rating tests. Larger randomized differential sweeps remain optional future work.

### 1.4 Golden/fixture tests

Curated fixtures in `tests/fixtures/` cover:

- D1, D3, and D6 unique generated levels (8×8, generated deterministically with seed 1);
- a deliberately under-constrained multi-solution 5×5 fixture;
- the bundled `levels/example-5.kdoku` (D0).

Direct tests also cover each rule's minimal/no-op/contradiction cases, D2.2/D4.2/D5.2 completed-line exclusions, D3/D6/D7 differences, D8.1/D8.2 boundaries and D8.3+ classification, and format parsing/validation errors.

### 1.5 Generator tests

`tests/core/generator.test.ts` covers row-band, connected-growth, wavy/extreme growth modes, targeted DFS, rated search, uniqueness, determinism, rating attachment, and unsupported sizes. It also covers:

- `deriveSeed` determinism and disjointness (no x/x+1009-style arithmetic overlap);
- deterministic `maxWork` abort behavior and work metrics;
- generator status/rating outputs.

Worker scheduling and client behavior (`tests/ui/generate-client.test.ts`) cover explicit-seed lowest-index success with early finish, deterministic cancel/continue of the in-flight explicit round, seed-mode strategy assignments, worker termination, and the single-attempt worker protocol. Difficulty-range acceptance is unit-tested in `tests/core/difficulty.test.ts`; generator work accounting (`workBreakdown`) is covered in `tests/core/generator.test.ts`. `npm run bench:generation` provides the consistency/phase/shape benchmark harness. Cancellation/failure contract tests and broader multi-seed production sweeps remain to be expanded.

### 1.6 UI tests

`tests/ui/app.test.ts` and `tests/ui/session.test.ts` cover:

- place/cross/undo/redo/restart and primary/secondary mode;
- keyboard-only completion and cursor movement;
- conflict highlighting and win detection;
- hint display, including the D6 ghost contradiction overlay and hint fallback;
- auto-apply tier selection, grouped undo, D0 cap, crossings-only behavior;
- incremental in-place board updates and hint fallback;
- drag/stroke painting with auto applied once at pointer-up and one undo step;
- solve celebration overlay appearing, surviving later renders, and cleanup;
- file loading and parse errors (bundled picker and bundle/raw file paths);
- save/resume, autosave localStorage, and save bundle validation;
- colorblind motifs and region labels;
- wrong-pin checking and generation progress/cancel/continue requests;
- generation client progress/cancel/continue behavior.

Current UI tests use `jsdom` for mounted app tests and pure session tests for move/undo/win logic. Real-device touch/screen-reader/contrast checks are manual/physical-device work; the v1.1.0 physical-phone pass covered the reported input/rendering/generation issues, and a formal accessibility audit is deferred until an issue is reported.

## 2. Oracles

### 2.1 Exhaustive oracle

The primary oracle counts solutions over row permutations with adjacency/color pruning, with a memoized DP fast path in `solveExhaustiveFast`. It returns:

- `unique`;
- `none`;
- `multiple`;
- `unknown` if a cap is reached.

Use it for:

- level validation;
- generation pre-filtering;
- differential tests;
- maximum-difficulty work.

It is not a player-facing difficulty or hint mechanism.

### 2.2 Brute-force reference

For small `n`, an independent brute-force enumerator can verify the oracle and rule engine. This is test-only code and is not part of the player experience.

### 2.3 Human solver

The human solver is the source of truth for difficulty and hints. Its full solve is a uniqueness certificate when sound and when it never accepts a hypothesis-found solution.

## 3. Rule-specific checks

- **D0.1**: only one candidate; placement; no false placements.
- **D0.2/D0.3**: crossings only; no candidate/pin conflict.
- **D1.1/D1.2**: do not cross the color's own candidates; line/color completion conditions.
- **D1.3**: `x` adjacent to every candidate and not itself a candidate; no-op when `C(U)` empty.
- **D2.1/D2.2**: 2-line clusters; only incomplete lines/colors; D2.2 must not count completed lines.
- **D4.1/D4.2**: 3-line clusters; same preconditions, X=3.
- **D5.1/D5.2**: 4+-line clusters; same preconditions, X≥4.
- **D3**: no forced placements in the temporary closure.
- **D6**: full D0 closure; forced placements allowed.
- **D7**: crossing-only D0–D5; no forced placements.
- **D8.X**: at most X guessed placements per branch, including the root hypothesis; forced placements excluded; all branches must contradict; a solution-found branch is not a contradiction; a capped result is `unknown`.
- **D8.∞**: exhaustive; reports `unique/none/multiple/unknown`.

Solver tests cover D0–D8 on the example and generated fixtures, direct cluster construction, D8.1/D8.2/D8.3 contradictions, hint stepping, contradiction handling, and small differential soundness checks against the exhaustive oracle.

## 4. Rating tests

- `src/core/rating.ts` with `RATING_VERSION`.
- Example -> D0; generated fixtures -> expected D1/D3/D6; multi-solution fixture -> unrated.
- Capped/unknown D8 search -> unknown, not maximum.
- Fixed solver version + fixed level -> fixed rating.
- Capped solver at `k` solves a rating-`k` level; capped solver at `k−1` does not, for test fixtures.
- `D8.2` failure + unique => maximum (requires D8.3+).
- `unknown` is never labeled maximum or multiple.
- Changing the technique set changes the rating version; old ratings are not silently reused.

## 5. Format tests

- Valid levels with/without `pins`.
- Wrong row/column count.
- Wrong number of colors.
- Color characters outside `0-9`/`A-Z` (lowercase normalized).
- Disconnected regions with `connected4` vs `any`.
- Pins: wrong count, duplicate unit, adjacency, wrong color, invalid shape.
- `n=1` trivial, `n=2/3` unsolvable, `n=4` allowed-but-not-official, `n=5` official, large `n` warning.
- Comments/blank lines/whitespace tolerance.
- Save-state: invalid characters, wrong dimensions, level-hash mismatch, unsupported versions rejected (no migration); conflicting in-progress pins allowed. Imported level pins validated.
- Fuzzing the text parser; no crashes, no `eval`.

## 6. Reference corpus and fixtures

Local (git-ignored) reference images in `data/lvl_img_meow/` and `data/ui-reference/` are not shipped and are not used by the bundled app. Current tests use:

- bundled `.kdoku` levels under `levels/` (currently only `example-5.kdoku`);
- self-generated fixtures under `tests/fixtures/` (`generated-d1-8`, `generated-d3-8`, `generated-d6-8`, `multi-solution-5`);
- `tests/core/corpus.test.ts` validates every bundled level as unique and rejects the multi-solution fixture.

The earlier translated Meowdoku corpus was removed in v1.1.0 for asset licensing; do not ship third-party assets. Use local reference screenshots only for reference/testing and keep them ignored.

## 7. CI commands

Run locally and in CI:

```text
npm run typecheck
npm run lint
npm run test
npm run build
npm run format:check
```

`vitest.config.ts` keeps `passWithNoTests: true` for historical partial-milestone checkouts; the current suite has 15 test files / 144 tests. CI also builds Linux, Windows, and Android packages (see `.github/workflows/build.yml`).

## 8. Definition of done for solver/generator work

- All rules documented in `RULES.md`.
- Every rule has soundness and no-op tests.
- Differential tests pass against the oracle.
- Rating is deterministic and versioned.
- Maximum classification is correct.
- No false eliminations/placements in property tests.
- Hints use the human solver and never the exhaustive oracle at lower difficulties.
- Explicit-seed generation remains deterministic and independent of wall-clock/hardware scheduling.
