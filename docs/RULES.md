# Solver Rules and Difficulty

This document is normative for the human-technique solver, the rating algorithm, and the maximum-difficulty definition. It uses **pin** as the placed token and **cross** for exclusion.

## 1. State model

A solver state contains:

- the board size `n`;
- the color of every cell;
- a status for every cell: `unknown`, `pin`, or `crossed`;
- the set of pins placed so far.

Derived notions:

- `C(U)` — the candidates of unit `U`: the unknown cells belonging to that unit.
- An **incomplete** unit has no pin. A **completed** unit has exactly one pin.
- In a normalized, non-contradictory state:
  - a completed unit has no unknown cells;
  - an incomplete unit has at least one candidate;
  - no pin is adjacent to another pin;
  - no two pins share a unit;
  - no cell is both pinned and crossed.

The last three properties are invariants. The solver should assert them, even where a rule makes them follow automatically.

## 2. Contradiction

A state is contradictory if any of the following holds:

1. An incomplete unit has no candidates.
2. A unit contains more than one pin.
3. Two pins are orthogonally or diagonally adjacent.
4. A cell is simultaneously pinned and crossed.
5. A hypothesis is placed on a cell that is not an unknown candidate of all its units.
6. A provided solution or state violates the rules in `SPEC.md`.

Under D0 propagation, two pins in one unit cannot normally be produced: once a unit has a pin, D0.2 crosses every other cell in that unit. The check remains as a defensive assertion.

## 3. Actions and closures

- **Place**: set a cell to `pin`.
- **Cross**: set a cell to `crossed`.
- **Marking / crossing closure**: repeatedly apply only rules that cross cells.
- **Full propagation**: repeatedly apply both crossing and forced-placement rules.
- **Hypothesis**: a temporary place action, followed by a specified closure. The temporary state is discarded afterward.
- **Guessed placement**: a placement made during a bounded search (D8.X), as opposed to a forced placement produced by propagation.

Every accepted rule application must change the state. A rule that matches but produces no new crossing or placement is a no-op and must not count as progress. This is required for termination of the escalating solver.

## 4. Tiers

Tiers are **cumulative technique sets**. A solver running at tier `k` may use every technique at tier `≤ k`. The “new technique” column describes what the tier adds; it does not remove lower-tier techniques.

| Tier | New technique                        | Summary                                                            |
| ---- | ------------------------------------ | ------------------------------------------------------------------ |
| D0   | Basic singles and crossings          | Last candidate, occupied unit, touching.                           |
| D1   | Alignment and common-neighbour rules | Color/line locks; common-neighbour crossing.                       |
| D2   | Two-line clusters                    | 2 colors in 2 lines; 2 lines with 2 colors.                        |
| D3   | Blind contradiction                  | Hypothesis + D0 crossing-only closure.                             |
| D4   | Three-line clusters                  | 3 colors in 3 lines; 3 lines with 3 colors.                        |
| D5   | Four-or-more-line clusters           | 4+ colors in 4+ lines; 4+ lines with 4+ colors.                    |
| D6   | Forced contradiction                 | Hypothesis + full D0 closure (cross + forced placement).           |
| D7   | Deep contradiction                   | Hypothesis + D0–D5 crossing-only closure (no forced placements).   |
| D8.X | Bounded search                       | Contradiction search with at most X guessed placements per branch. |

`D8.3+` is maximum difficulty. See §10.

There is no pattern tier. The former D2 pattern slot is removed; cluster rules now occupy D2/D4/D5 by line count.

## 5. Rule cards

### D0.1 — Last Candidate (place)

**Precondition.**
Unit `U` is incomplete and `|C(U)| = 1`. Let `x` be that sole candidate.

**Action.** Place a pin at `x`.

**Soundness.** `U` must contain exactly one pin; `x` is the only cell in `U` that can receive it.

**Termination.** `x` was unknown and becomes pinned, so the state changes.

---

### D0.2 — Occupied Unit (cross)

**Precondition.**
Unit `U` contains a pin `p`. There is an unknown cell `x ≠ p` in `U`.

**Action.** Cross `x`.

**Soundness.** `U` must contain exactly one pin. `p` is that pin, so no other cell in `U` may hold one.

**Termination.** `x` was unknown and becomes crossed.

---

### D0.3 — Touching (cross)

**Precondition.**
Cell `x` is unknown and is orthogonally or diagonally adjacent (8-neighbour) to a pin `p`.

**Action.** Cross `x`.

**Soundness.** Pins may not touch, so `x` cannot contain a pin.

**Termination.** `x` was unknown and becomes crossed.

---

### D1.1 — Line Lock (color confined to a line)

**Precondition.**
Color `k` is incomplete. All candidates `C(k)` lie in one line `L` (a single row or a single column). There is an unknown cell `x` in `L` whose color is not `k`.

**Action.** Cross every such `x`.

**Soundness.** The pin of color `k` must be in `L`. Since `L` has exactly one pin, no other color may place its pin in `L`.

**Do not cross** candidate cells of color `k` in `L`; one of them is the pin.

---

### D1.2 — Color Lock (line confined to a color)

**Precondition.**
Line `L` is incomplete. Every candidate of `L` has color `k`. There is an unknown cell `x` of color `k` outside `L`.

**Action.** Cross every such `x`.

**Soundness.** The pin of line `L` must be in a cell of color `k`, so color `k`'s pin is in `L`. Color `k` has exactly one pin, so it cannot be outside `L`.

---

### D1.3 — Common Neighbour (cross)

**Precondition.**
Unit `U` is incomplete and `C(U) ≠ ∅`. Cell `x` is unknown, `x ∉ C(U)`, and `x` is orthogonally or diagonally adjacent to **every** candidate in `C(U)`.

**Action.** Cross `x`.

**Soundness.** The pin of `U` is one of the cells in `C(U)`. Whichever candidate it is, that pin is adjacent to `x`, so `x` cannot contain a pin.

**Notes.**

- `x` must not be a candidate of `U`; otherwise it could be the pin itself.
- The rule covers the old P1 pattern as the special case where `|C(U)| = 2` and the two candidates are adjacent.
- It also covers, for example, three consecutive candidates in a row: the cell above or below the middle candidate is adjacent to all three.
- The rule applies to any unit: row, column, or color.

---

## 5.1 Cluster rules

Both cluster rules quantify over rows **or** columns in a single application, never a mixture.

### D2.1 / D4.1 / D5.1 — Color Cluster

**Precondition.**
Let `S` be a set of incomplete colors, `X = |S|`. Let `L` be the set of lines containing at least one candidate of a color in `S`. Suppose:

- every candidate of every color in `S` lies in a line of `L`;
- all lines in `L` are rows, or all lines in `L` are columns;
- `X = |S| = |L|`;
- `X ≥ 2`.

**Action.** For every unknown cell in a line of `L` whose color is not in `S`, cross it.

**Tier by line count.**

- `X = 2` → **D2.1**
- `X = 3` → **D4.1**
- `X ≥ 4` → **D5.1**

**Soundness.** Each color in `S` must place its pin in one of the `X` lines. The `X` colors must use distinct lines because each line has exactly one pin. With `X` colors and `X` lines, the colors occupy every line in `L`; therefore no color outside `S` can place a pin in any line of `L`.

### D2.2 / D4.2 / D5.2 — Line Cluster

**Precondition.**
Let `L` be a set of `X ≥ 2` incomplete lines, all rows or all columns in a single application. Every line in `L` has at least one candidate. Let `S` be the set of colors that have at least one candidate in a line of `L`. Suppose `|S| = |L| = X`.

**Action.** For every color in `S`, cross its unknown cells outside `L`.

**Tier by line count.**

- `X = 2` → **D2.2**
- `X = 3` → **D4.2**
- `X ≥ 4` → **D5.2**

**Soundness.** Each of the `X` lines needs a pin. Its pin must be a candidate in that line, so its color belongs to `S`. The `X` lines therefore require `X` distinct colors from `S`, and `|S| = X`, so every color in `S` places its pin in `L`. No color in `S` can have a pin outside `L`.

**Critical precondition.** The chosen lines must be incomplete. A completed line has no candidates by D0.2 and must not be counted as one of the `X` lines. Without this precondition the rule is unsound.

---

### D3 — Blind Contradiction (cross)

**Precondition.**
`x` is an unknown candidate. Place a temporary pin at `x`, then apply the **D0 crossing-only closure**:

- D0.2 (occupied unit);
- D0.3 (touching).

Do **not** apply D0.1, and do not place any further pins.

**Action.** If the temporary state is contradictory, cross `x` in the real state. Otherwise discard the temporary state.

**Soundness.** If assuming `x` as the pin leads to a contradiction, `x` cannot be the pin.

**Termination.** The temporary state is finite; the closure changes at least one cell each time it is applied. The real state changes only when `x` is crossed.

---

### D6 — Forced Contradiction (cross)

**Precondition.**
`x` is an unknown candidate. Place a temporary pin at `x`, then apply the **full D0 closure**:

- D0.1 (last candidate, forced placement);
- D0.2 (occupied unit);
- D0.3 (touching).

**Action.** If the temporary state is contradictory, cross `x` in the real state. Otherwise discard the temporary state.

**Soundness.** If assuming `x` as the pin, together with every forced D0 placement, leads to a contradiction, `x` cannot be the pin.

**Note.** D6 is stronger than D3 because it allows forced placements to trigger further crossings. The tier is cumulative, so D6 includes D3.

---

### D7 — Deep Contradiction (cross)

**Precondition.**
`x` is an unknown candidate. Place a temporary pin at `x`, then apply the **D0–D5 crossing-only closure**:

- D0.2 and D0.3;
- D1.1, D1.2, D1.3;
- D2.1/D2.2, D4.1/D4.2, D5.1/D5.2.

Do **not** apply D0.1, and do not place any further pins.

**Action.** If the temporary state is contradictory, cross `x` in the real state. Otherwise discard the temporary state.

**Soundness.** If assuming `x` as the pin, together with all crossing deductions available from D0–D5, leads to a contradiction, `x` cannot be the pin.

**Note.** D7's new technique is crossing-only. Lower tiers, including D3 and D6, remain available to the solver at tier D7 as separate techniques.

---

### D8.X — Bounded Search

**Definition.**
D8.X is a contradiction search with at most `X` **guessed placements** per branch, **including the root hypothesis**. Forced placements produced by propagation do not count toward `X`.

At each search node:

1. apply full deterministic D0–D5 propagation (crossings and forced placements);
2. if a contradiction is found, close the branch;
3. if a solution is found, mark the branch as “solution found” and do **not** use it as a contradiction;
4. otherwise, choose a candidate and branch by placing it as a guess; increment the guess count.

To cross a root candidate `x`:

- assume `x` is a pin (guess count = 1);
- explore every branch within the total guess budget `X`;
- if every branch ends in a contradiction, cross `x`;
- if any branch finds a solution, do not cross `x`;
- if the budget is exhausted without a contradiction, do not cross `x`.

**Convention for this project.** `D8.X` counts all guessed placements along a branch, including the root hypothesis; forced placements never count. Thus:

- `D8.1` = root hypothesis only;
- `D8.2` = root hypothesis plus one further guess;
- `D8.3` = root hypothesis plus two further guesses;
- `D8.3+` is maximum difficulty.

**Soundness.** A candidate is eliminated only when every branch within the bounded search contradicts. A branch that finds a solution is not a contradiction and must not be used to eliminate the candidate.

**Completeness.** D8.X is incomplete for finite `X`: failure to find a contradiction does not prove that the candidate is possible. D8.∞ / the exhaustive mode is the complete version used for validation.

---

### D8.∞ — Exhaustive Mode

This is the same decision problem as D8 with no guessed-depth limit. It is used by:

- the level validator;
- generation pre-filtering;
- differential testing;
- maximum-difficulty research.

It is not a player-facing technique. It reports one of:

- `unique` — exactly one solution;
- `none` — no solution;
- `multiple` — at least two solutions;
- `unknown` — a node/time/size cap was reached before a decision.

A row-permutation DFS with adjacency and color pruning is an acceptable implementation of this mode; it is an optimized search strategy for the same exhaustive question, not a different ruleset.

## 6. Escalating solver and rating

The rating solver is deterministic.

1. Start at the current state.
2. Try techniques in increasing tier order.
3. Within a tier, use a fixed, documented order.
4. Apply the first technique that changes the state; then restart at D0.
5. If a tier has no applicable change, move to the next tier.
6. Stop when solved, contradictory, or out of tiers/budget.

A rule that matches but produces no change is skipped and never counts as progress.

The **rating** of a solved level is the highest tier that was actually required under this restart-at-D0 algorithm. Equivalently, it is the smallest tier cap that solves the level.

- A solved level rated at `D7` or below is not maximum.
- A level that `D8.2` cannot solve but that is unique requires at least `D8.3`; it is maximum.
- A level whose search hits a cap before deciding is `unknown`, not maximum and not “multiple.”
- A unique level that the solver cannot finish at a given cap is still eligible for a maximum label if the lower-bound condition (`D8.2` fails and the level is unique) is established.

Rating metadata must include a **solver/rating version**, because adding or changing a technique changes ratings.

## 7. Soundness requirements

Every rule must satisfy:

- **No false eliminations**: a cell crossed by a sound state deduction is not a pin in any solution consistent with that state.
- **No false placements**: a cell placed by a forced rule is a pin in every solution consistent with that state.
- **Termination**: every accepted application changes the state; no rule loops on a no-op.
- **Hypothesis isolation**: a temporary state is discarded unless a contradiction eliminates the hypothesis.

The exhaustive mode is the differential oracle for these properties on small boards.

## 8. Uniqueness and solving

For a generated level, the intended solution is known to be valid. Under a sound, complete, contradiction-only solver:

- a full solve implies the puzzle is unique (every placed cell is forced);
- a multi-solution puzzle cannot be fully solved by sound deductions and will get stuck;
- therefore, for generated levels, “stuck under exhaustive search” means multiple solutions.

For imported or hand-authored levels, “stuck” is ambiguous between “no solution” and “multiple solutions.” Use the exhaustive mode to return `none`, `unique`, or `multiple` explicitly.

A solver must never accept a solution found by a hypothesis as a deduction. Doing so would break the uniqueness equivalence above.

## 9. Hint engine

The hint button asks the human-technique solver for the next step at the current player state.

- At non-maximum difficulty, the hint must not use D8.
- At maximum difficulty, a D8 hint may present a trial step; it must be labelled as a trial.
- D3, D6, and D7 contradiction hints include the hypothesis, trial state, and contradiction issues; the UI shows a ghost overlay and written contradiction.
- If the player's state is contradictory, the hint engine reports the conflict and asks the player to undo/fix it rather than returning a misleading step.
- A step result contains: technique ID/name, tier, placements, crossings, highlighted cells/units, and a short explanation.

## 10. Maximum difficulty

**Maximum difficulty = a unique level that requires `D8.3` or deeper.**

- `D8.1` and `D8.2` are below maximum.
- `D8.3`, `D8.4`, …, `D8.∞` are all maximum; the label is a floor.
- A unique level that `D8.2` cannot solve requires at least `D8.3` and is maximum, even if the implementation does not finish the deeper search within its budget.
- An `unknown` result from a capped search is not a difficulty label.

## 11. Naming notes

The IDs are stable; display names may change. The current names are:

- D0.1 Last Candidate
- D0.2 Occupied Unit
- D0.3 Touching
- D1.1 Line Lock
- D1.2 Color Lock
- D1.3 Common Neighbour
- D2.1 Color Cluster (2 colors)
- D2.2 Line Cluster (2 lines)
- D3 Blind Contradiction
- D4.1 Color Cluster (3 colors)
- D4.2 Line Cluster (3 lines)
- D5.1 Color Cluster (4+ colors)
- D5.2 Line Cluster (4+ lines)
- D6 Forced Contradiction
- D7 Deep Contradiction
- D8.X Bounded Search

There is no pattern tier. Cluster tiers are defined solely by line count.
