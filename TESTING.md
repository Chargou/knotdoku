# Testing Strategy

The solver/generator is the highest-risk part of the project; testing is organized around a fast exhaustive oracle and differential checks against the human solver.

## 1. Test layers

### 1.1 Unit tests

- Level parser and validator.
- Save-state parser and validator.
- Cell/unit model and derived invariants.
- Win/conflict checks.
- Each solver rule: preconditions, action, soundness, no-op/termination.
- Rating/ordering.

### 1.2 Property tests

For random boards and reachable states:

- **Soundness**: any cell crossed by a technique is not a pin in any solution consistent with the state.
- **Forced placement soundness**: any cell placed by a forced rule is a pin in every solution consistent with the state.
- **Termination**: the escalating solver reaches a fixed point or a defined result in finite steps.
- **No-op immunity**: a technique that produces no state change is not counted as progress.
- **Uniqueness equivalence**: for generated levels, a complete sound solve implies uniqueness; a multi-solution level cannot be fully solved.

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

### 1.3 Differential tests

Run the human solver and the exhaustive oracle on the same levels and states:

- If the human solver fully solves, the oracle must report `unique`.
- If the oracle reports `multiple`, the human solver must not fully solve without an unsound step.
- Any disagreement is a soundness/completeness bug.

Differential tests are required for D0–D1 first, then the cluster tiers D2/D4/D5, then D3/D6/D7, then D8.

### 1.4 Golden tests

Store small, curated fixtures for:

- each rule's minimal positive case;
- each rule's non-applicable/no-op case;
- each contradiction type;
- D2.2/D4.2/D5.2 with a completed line (must not fire);
- D3 vs D6 vs D7 differences;
- D8.1/D8.2 boundary and D8.3+ classification;
- format parsing/validation errors.

### 1.5 Generator tests

Generator tests cover row-band, connected-growth, wavy/extreme growth modes, and targeted-DFS generators; unique 5×5/7×7/8×8/9×9/11×11 output; small-region emergence; determinism; rating attachment; rating-targeted hill-climb output; and unsupported sizes. For production generation, expand to many seeds and options:

- output is unique (oracle);
- output has the requested size and connectivity;
- output rating matches the target policy;
- determinism for a fixed seed + version;
- cancellation/continue behavior;
- no UI blocking (worker);
- region-size/quality metrics;
- explicit failure when no level is found within budget.

### 1.6 UI tests (M1b)

- place/cross/undo/redo/restart;
- primary/secondary mode switch;
- keyboard-only completion;
- conflict highlighting and win detection;
- hint display, including the D3/D6/D7 ghost contradiction overlay;
- auto-apply tier selection and grouped undo;
- file loading and parse errors (level picker and bundle path tested; raw file parse path remains);
- save/resume and migrations (bundle and localStorage autosave tested; migrations later);
- colorblind motifs and region labels; ✅
- crossings-only auto-apply and wrong-pin checking; ✅
- reduced motion, focus, touch targets, and real-device touch gestures (later).

Current tests use `jsdom` for the mounted UI and pure session tests for move/undo/win logic.

## 2. Oracles

### 2.1 Exhaustive oracle

The primary oracle counts solutions over row permutations with adjacency/color pruning. It returns:

- `unique`;
- `none`;
- `multiple`;
- `unknown` if a cap is reached.

Use it for:

- M1 level validation;
- generation pre-filtering;
- differential tests;
- maximum-difficulty work.

It is not a player-facing difficulty or hint mechanism.

### 2.2 Brute-force reference

For small `n`, an independent brute-force enumerator can verify the oracle and the rule engine. This is test-only code; it may be less optimized.

### 2.3 Human solver

The human solver is the source of truth for difficulty and hints. Its full solve is also a uniqueness certificate when it is sound and never accepts a hypothesis-found solution.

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

Solver tests cover D0–D8 on the example and generated fixtures, direct cluster construction, D8.1/D8.2/D8.3 contradictions, hint stepping, contradiction handling, and a small differential soundness check against the exhaustive oracle.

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
- Color characters outside base36.
- Disconnected regions with `connected4` vs `any`.
- Pins: wrong count, duplicate unit, adjacency, wrong color, invalid shape.
- `n=1` trivial, `n=2/3` unsolvable, `n=4` allowed-but-not-official, `n=5` official, large `n` warning.
- Comments/blank lines/whitespace tolerance.
- Save-state: invalid characters, wrong dimensions, level-hash mismatch, invalid pins.
- Fuzzing the text parser; no crashes, no `eval`.

## 6. Reference corpus

Local (git-ignored) reference images in `data/lvl_img_meow/` are not shipped
and are not used by the bundled app. Current tests use:

- file names are level IDs plus `S`/`N`;
- at least one 8×8 and several 10×10;
- bundled `.kdoku` levels are under `levels/` (currently `example-5.kdoku`);
- generated/self-made fixtures are under `tests/fixtures/`;
- `tests/core/corpus.test.ts` validates every bundled level as unique;
- `tests/fixtures/multi-solution-5.kdoku` is an intentionally multi-solution fixture;
- do not ship third-party assets;
- use the `S` images for pins/solutions where available.

## 7. CI commands

```text
npm run typecheck
npm run lint
npm run test
npm run build
```

M1a core tests exist under `tests/core/`. Vitest remains configured with `passWithNoTests` so partial milestones do not fail solely because a new test folder is empty.

## 8. Definition of done for solver work

- All rules documented in `RULES.md`.
- Every rule has soundness and no-op tests.
- Differential tests pass against the oracle.
- Rating is deterministic and versioned.
- Maximum classification is correct.
- No false eliminations/placements in property tests.
- Hints use the human solver and never the exhaustive oracle at lower difficulties.
