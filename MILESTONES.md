# Milestones

Milestones are deliberately split so solver/generator research can start early and the UI can serve as a test harness. The game specification lives in `SPEC.md`; this file contains sequencing and acceptance criteria only.

Status legend: `planned`, `in progress`, `done`.

## M0 — Foundations and scaffold

**Status:** in progress.

Deliverables:

- Archived original notes (`USER_SPEC_1.md`).
- Specification (`SPEC.md`), solver rules (`RULES.md`), format (`FORMAT.md`), architecture, testing, decisions, research.
- Minimal TypeScript/Vite/Vitest scaffold; no game logic.
- Reference image inventory in `data/lvl_img_meow/`.

Acceptance:

- `npm install`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` succeed on the scaffold.
- Documentation is internally consistent and linked from `README.md`.
- No game rules or UI behavior implemented yet.

## M1a — Core model, format, validator

**Status:** in progress (core done; translated corpus covers 9×9/10×10/11×11; an 8×8 reference fixture is still pending).

Deliverables:

- Puzzle/state model in `src/core/`. ✅
- Level parser/validator for `knotdoku-level` v1. ✅
- Save-state parser/validator for `knotdoku-save` v1. ✅
- Win/conflict checks. ✅
- Exhaustive uniqueness oracle (`unique | none | multiple | unknown`), sufficient for validation at supported sizes. ✅
- CLI/dev script to validate a level file. ✅ (`npm run validate:level -- <file>`)
- Unit tests for parser, validator, win/conflict, and oracle. ✅
- Translated test levels from the Meowdoku reference images, including at least one 8×8 and one 10×10. ⏳ (9×9, 10×10, and 11×11 are present; 8×8 pending)

Acceptance:

- A malformed level is rejected with a clear reason.
- A valid official level validates; an invalid one fails.
- The oracle agrees with brute force on all small test boards.
- The oracle distinguishes `none`, `unique`, and `multiple`.
- No UI or solver technique code is required for M1a.

## M1b — Playable test UI

**Status:** done.

Deliverables:

- Board rendering with colors and visible region borders. ✅
- Pin/cross cell states. ✅
- Primary/secondary action switch. ✅
- Keyboard-only input: cursor, focus, movement, place, cross, undo, restart. ✅
- Undo/redo and restart. ✅
- Temporary file loader and a minimal dev level picker. ✅ (bundled select + file input)
- Conflict highlighting for duplicate units and touching pins. ✅
- Win state. ✅
- At least one 10×10 level playable end-to-end. ✅ (translated Meowdoku levels are bundled)

Acceptance:

- A player can load a level from a file and solve it without touching a mouse.
- Conflicts are visible and cannot produce a win.
- Undo/redo/restart work across all cell states.
- No solver technique engine is required; win/conflict checks use M1a.

## M1c — Core player UX

**Status:** planned.

Deliverables:

- Rules/help screen.
- Level picker and level metadata display.
- Save/resume current board state.
- Colorblind mode: region labels and/or motifs/patterns; pin shape distinct from color.
- Settings for input mode and accessibility.
- Error handling for invalid/imported levels.

Acceptance:

- A new player can learn the rules in-game.
- Progress survives closing/reopening (where storage is available).
- A player who cannot distinguish the palette can still identify regions and pins.
- Invalid files produce actionable errors, not crashes.

## M2a — Human solver D0–D3

**Status:** done.

Deliverables:

- D0.1–D0.3, D1.1–D1.3, D3.1–D3.2. ✅
- D2 remains empty. ✅
- Deterministic escalating solver with `Step` output. ✅
- Hint API using the human solver. ✅ (`findNextStep`, `findTechniqueStep`; UI hint button)
- Tests for each rule: soundness, no false positives, termination/no-op. ✅ (D0/D1/D3 exercised; D3.2 has a direct synthetic test)
- Differential tests against the M1a oracle. ✅ (small-corpus step soundness plus D3.2 synthetic test; broader randomized differential work continues with M2b/M2c)

Acceptance:

- Every rule has a formal card and tests.
- The solver never crosses a cell that is a pin in a valid completion of the same state.
- The solver terminates on all test states.
- A hint identifies a valid next step and explains it.
- D3.2 uses only incomplete lines (see `RULES.md`).

## M2b — Contradiction tiers

**Status:** done.

Deliverables:

- D4 (D0 crossing-only hypothesis). ✅
- D4.5 (full D0 hypothesis). ✅
- D5 (D0–D3 crossing-only hypothesis). ✅
- Cumulative tier behavior and deterministic ordering. ✅
- Tests against the oracle and hand-built contradiction cases. ✅ (D4/D4.5 exercised on translated levels; D5 direct test; small-corpus differential soundness)

Acceptance:

- Each tier is sound.
- Tier ordering and no-op termination are verified.
- Rating is deterministic for a fixed solver version.
- A puzzle solved at a lower tier is not mislabeled higher.

## M2c — D6, rating, maximum difficulty

**Status:** planned.

Deliverables:

- D6.X bounded search with guessed-placement depth counting (root hypothesis included in X; forced placements excluded).
- `D6.1`, `D6.2`, `D6.3+` handling.
- Maximum-difficulty classification: unique and not solvable by D0–D5/D6.1/D6.2.
- `unknown` handling for caps.
- Rating solver versioning.
- Hint behavior at maximum difficulty (trial step labelled).
- Differential tests against the exhaustive oracle.

Acceptance:

- D6.3+ is never assigned without a uniqueness proof.
- Capped/unknown results are not mislabeled as multiple or maximum.
- Rating metadata records the solver/rating version.
- Hinting at maximum difficulty is explicitly labelled as trial/backtracking.

## M3a — Generator research

**Status:** planned.

Deliverables:

- Prototype generation experiments (may live in a scratch script or `src/core/generator/` once stable).
- Solution-first construction and boundary-repair search.
- Metrics: uniqueness acceptance rate, time, size, region-size distribution, difficulty distribution, connectivity.
- Measurements at 5×5 through 10×10; exploratory beyond 10.
- Comparison of seed strategies and repair strategies.
- A documented recommendation for M3b.

Acceptance:

- The prototype can produce at least one unique 8×8 level.
- 10×10 is attempted; its feasibility, time, and failure modes are documented in `RESEARCH.md`.
- Metrics are recorded in `RESEARCH.md`.
- Generation time and failure modes are understood well enough to design the production path.
- No hard size cap is introduced; the report states where generation becomes impractical.

## M3b — Production generator

**Status:** planned.

Deliverables:

- Generator API with size, target tier/label, seed, connectivity, budget, cancel, continue.
- Unique + rated output; explicit `found/not-found/cancelled/unknown`.
- Difficulty targeting and fallback policy.
- Worker integration, progress UI, cancel/continue.
- Region-quality checks (connectivity, optional size balance, no duplicates).
- Precomputed/bundled pack path for common size/difficulty combinations.
- Tests: uniqueness, rating, determinism, size/connectivity, cancellation, failure behavior.

Acceptance:

- Generated official levels are unique and correctly rated.
- The UI can cancel and continue a long search.
- The generator never blocks the UI.
- Failure is reported honestly; no silent fallback to the wrong size/difficulty.
- Supported sizes 5–10 work; 11+ warns and is allowed.

## M4 — Packaging and accessibility

**Status:** planned.

Deliverables:

- Tauri desktop packaging.
- Offline assets and storage strategy.
- Mobile packaging decision (Tauri/Capacitor or other) and implementation.
- Full accessibility pass: colorblind labels/patterns, keyboard, screen reader, contrast, reduced motion, touch targets.
- Save migration/versioning.
- Cross-platform smoke tests.
- Release/update strategy.

Acceptance:

- The game runs offline on target platforms.
- No network is required for play.
- The colorblind mode is usable without color discrimination.
- A keyboard-only player can complete a level and use all menus.
- Saves survive app restarts and version upgrades where supported.

## Cross-cutting definition of done

Any milestone marked done must:

- pass `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`;
- have tests for new core behavior;
- keep the core free of UI/platform imports;
- update the relevant documentation;
- not introduce undocumented solver techniques or hidden rules.
