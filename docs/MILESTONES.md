# Milestones

Milestones are deliberately split so solver/generator research can start early and the UI can serve as a test harness. The game specification lives in `SPEC.md`; this file contains sequencing and acceptance criteria only.

Status legend: `planned`, `in progress`, `done`, `deferred`.

**Release status:** v1.2.0 (2026-12). M0–M2 and the core of M3/M4 are complete. Remaining work is optional generator research, cancellation/failure contract tests, desktop smoke tests, PWA/iOS smoke verification, and deferred accessibility/F-Droid work.

## M0 — Foundations and scaffold

**Status:** done.

Deliverables:

- Archived original notes (`USER_SPEC_1.md`).
- Specification (`SPEC.md`), solver rules (`RULES.md`), format (`FORMAT.md`), architecture, testing, decisions, research.
- Minimal TypeScript/Vite/Vitest scaffold; no game logic.
- Local reference image inventory in `data/` (git-ignored, not shipped).

Acceptance:

- `npm ci`/`npm install`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` succeed.
- Documentation is internally consistent and linked from `../README.md`.
- The scaffold itself contains only foundations; game rules and UI arrive in later milestones.

## M1a — Core model, format, validator

**Status:** done.

Deliverables:

- Puzzle/state model in `src/core/`. ✅
- Level parser/validator for `knotdoku-level` v1. ✅
- Save-state parser/validator for `knotdoku-save` v1 and bundle matching. ✅
- Win/conflict checks. ✅
- Exhaustive uniqueness oracle (`unique | none | multiple | unknown`), with memoized DP fast path, sufficient for validation at supported sizes. ✅
- CLI/dev script to validate a level file. ✅ (`npm run validate:level -- <file>`)
- Unit tests for parser, validator, win/conflict, and oracle. ✅
- Test levels/fixtures: initially translated reference levels; removed in v1.1.0 for licensing and replaced with generated fixtures in `tests/fixtures/`. ✅

Acceptance:

- A malformed level is rejected with a clear reason. ✅
- A valid official level validates; an invalid one fails. ✅
- The oracle agrees with brute force on all small test boards. ✅
- The oracle distinguishes `none`, `unique`, and `multiple`. ✅
- No UI or solver technique code is required for M1a. ✅

## M1b — Playable UI

**Status:** done.

Deliverables:

- Board rendering with colors and visible region borders. ✅
- Pin/cross cell states. ✅
- Primary/secondary action switch. ✅
- Keyboard-only input: cursor, focus, movement, place, cross, undo, restart. ✅
- Undo/redo and restart. ✅
- Level picker, file loading, and saved-game loading. ✅
- Dark Puzzles-style shell with game menu, new-game presets, settings, help, save/share, and worker-backed generation. ✅
- Conflict highlighting for duplicate units and touching pins. ✅
- Win state and solve celebration overlay. ✅
- At least one 10×10 level playable end-to-end. ✅ generated 10×10 levels are playable in the app (bundled example is 5×5).

Acceptance:

- A player can load a level from a file and solve it without touching a mouse. ✅
- Conflicts are visible and cannot produce a win. ✅
- Undo/redo/restart work across all cell states. ✅
- No solver technique engine is required for win/conflict checks. ✅

## M1c — Core player UX

**Status:** done.

Deliverables:

- Rules/help screen. ✅
- Level picker and level metadata display. ✅
- Save/resume current board state. ✅ manual bundles + automatic localStorage resume + Android native pickers.
- Colorblind mode: region labels and/or motifs/patterns; pin shape distinct from color. ✅ motifs + region labels; pin shape is distinct.
- Settings for input mode and accessibility. ✅
- Optional wrong-pin checking against the stored or computed solution, off by default. ✅ (checks refresh every second, including when the pin layout did not change.)
- Crossings-only auto-apply setting (never places pins). ✅
- Error handling for invalid/imported levels. ✅

Acceptance:

- A new player can learn the rules in-game. ✅
- Progress survives closing/reopening (where storage is available). ✅
- A player who cannot distinguish the palette can still identify regions and pins. ✅
- Invalid files produce actionable errors, not crashes. ✅

## M2a — Human solver basics and clusters

**Status:** done.

Deliverables:

- D0.1–D0.3; D1.1–D1.3. ✅
- Cluster rules split by line count: D2.1/D2.2 (2 lines), D4.1/D4.2 (3 lines), D5.1/D5.2 (4+ lines). ✅
- Deterministic escalating solver with `Step` output. ✅
- Hint API using the human solver. ✅ (`findNextStep`, `findTechniqueStep`; UI hint button)
- Tests for rule soundness, no false positives, termination/no-op. ✅ (D0/D1/cluster rules exercised; direct D2.2 and 3-/4+-line cluster tests)
- Differential tests against the M1a oracle. ✅ (small-corpus step soundness plus direct cluster tests; broader randomized differential work remains optional with M2b/M2c)

Acceptance:

- Every rule has a formal card and tests. ✅
- The solver never crosses a cell that is a pin in a valid completion of the same state. ✅
- The solver terminates on all test states. ✅
- A hint identifies a valid next step and explains it. ✅
- D2.2/D4.2/D5.2 use only incomplete lines (see `RULES.md`). ✅

## M2b — Contradiction tiers

**Status:** done.

Deliverables:

- D3 (D0 crossing-only hypothesis). ✅
- D6 (full D0 hypothesis). ✅
- D7 (D0–D5 crossing-only hypothesis). ✅
- Cumulative tier behavior and deterministic ordering. ✅
- Tests against the oracle and hand-built contradiction cases. ✅ (D3/D6 exercised on generated fixtures; D7 direct test; small-corpus differential soundness)

Acceptance:

- Each tier is sound. ✅
- Tier ordering and no-op termination are verified. ✅
- Rating is deterministic for a fixed solver version. ✅
- A puzzle solved at a lower tier is not mislabeled higher. ✅

## M2c — D8, rating, maximum difficulty

**Status:** done.

Deliverables:

- D8.X bounded search with guessed-placement depth counting (root hypothesis included in X; forced placements excluded). ✅
- `D8.1`, `D8.2`, `D8.3` handling; D8.3+ is maximum. ✅
- Maximum-difficulty classification: unique and not solvable by D0–D7/D8.1/D8.2. ✅ (`src/core/rating.ts`)
- `unknown` handling for search budgets. ✅
- Rating solver versioning. ✅ (`RATING_VERSION`)
- Hint behavior at maximum difficulty (D8 trial step). ✅
- Differential tests against the exhaustive oracle. ✅ (D8 direct tests; rating tests)

Acceptance:

- D8.3+ is never assigned without a uniqueness proof. ✅
- Capped/unknown results are not mislabeled as multiple or maximum. ✅
- Rating metadata records the solver/rating version. ✅
- Hinting at maximum difficulty is explicitly labelled as trial/backtracking. ✅

## M3a — Generator research

**Status:** in progress (research prototype and production integration are implemented; optional generator research remains).

Deliverables:

- Prototype generation experiments in `src/core/generator.ts`. ✅
- Solution-first construction with row-band and connected-growth seeds, plus greedy and targeted DFS repair. ✅
- Metrics: uniqueness acceptance rate, time, size, region-size distribution, difficulty distribution, connectivity. ✅
- Measurements at 5×5 through 15×15 exploratory. ✅
- Comparison of seed strategies and repair strategies. ✅ (row-band, connected growth, wavy, spiral, sprawl, maze, path, greed/DFS targeted repair, growth-weight modes, annealing)
- Documented integration recommendation/architecture for M3b. ✅ (`ARCHITECTURE.md`, `RESEARCH.md`, `../README.md`)
- v1.1 reliability work: deterministic seed mixer, composite deterministic work budget, hedged random scheduling, deterministic explicit-seed portfolio. ✅

Acceptance:

- The prototype can produce unique 8×8, 9×9, 10×10, and 11×11 levels across growth modes. ✅
- 10×10/11×11/12×12 are attempted; targeted DFS succeeds in most tested seeds, with documented time/failure modes. ✅
- Metrics are recorded in `RESEARCH.md`, including the fully random non-contiguous baseline. ✅
- Saved D4+/D6 hard-level research samples exist under `analysis/generated-hard/`. ✅
- Maze/sprawl/path/spiral non-compact seed modes and shape-metrics tooling are implemented. ✅
- Memoized DP oracle, best-of-k lookahead, and warm restarts are implemented; D6 targeting dropped from ~4 s expected to ~1.6 s expected at n=11 (n=9 is ~0.36 s expected). ✅
- `analysis/HARD_LEVEL_ANALYSIS.md` records the shape analysis: no geometric D6 signature; tiny regions are selection bias. ✅
- Quality-diversity collector (`collect:diverse`) keeps one level per mode/shape bucket; D7 appears in ~2% of targeted n=11 levels via pool-and-filter. ✅
- Constructive triangular families and greedy connectivization were tested and rejected (unique-but-disconnected / oscillating). ✅
- Method benchmark and size ladder are implemented (`bench:methods`, `ladder:one`, `run-size-ladder.sh`). D6 is practical through n=13 under 60 s; a dedicated 10-minute run produced a D6 14×14 in 198.4 s. D7 is practical only at n=11 and exceeds 60 s at n=12. ✅
- Validation and rating use the memoized DP oracle, so deep-but-regular levels are verified instead of reported as `unknown`. ✅
- Worker-thread seed search is implemented (`generate:parallel`). Five 14×14 D6 runs with 8 workers all succeeded in 7.5–46.4 s (median 15.7 s), versus 198 s single-threaded. A 15×15 D6 level succeeded in 283.8 s with the same setup. ✅
- D7 mutation is implemented (`mutate:level`). A known D7 stays D7 under ~82% of uniqueness-preserving boundary moves, producing an 11-level 11×11 D7 corpus and a 5-level 12×12 D7 corpus cheaply. The 12×12 pool seeds took 63.6 s (path) and 536.7 s (maze) with parallel workers. ✅
- Maximum difficulty (D8.3+) has never appeared in generated samples; remains an open constructive problem. ⏳
- Sub-second n=11 D6 on a phone remains open. ⏳
- The legacy row-band/connected enumeration still has a placement cap; the targeted/rated path avoids full enumeration. ✅

## M3b — Production generator

**Status:** in progress (worker-backed UI integration, deterministic scheduling, cancel/continue, and error reporting are done; optional generated packs and cancellation/failure contract tests remain).

Deliverables:

- Generator API with size, target tier/label, seed, connectivity, budget, cancel, continue. ✅ (single-attempt worker protocol + client scheduler)
- Worker integration, progress UI, cancel/continue. ✅ progress, cancel, and continue resume the same seed streams/snapshots.
- Region-quality checks (connectivity, optional size balance, no duplicates). ✅ via core validation.
- Unique + rated output; explicit status/reason. ✅ `found`/`failed`/`unsupported` in core; client reports progress/elapsed/failure honestly.
- Difficulty targeting and fallback policy. ✅ friendly ranges with retries; failures report honestly; no silent wrong-size/difficulty fallback.
- Deterministic explicit-seed scheduling. ✅ fixed 2-stream quota portfolio, min-work + lowest-spawn-index selection, no wall-clock cutoff.
- Random scheduling. ✅ hedged workers with disjoint mixed streams; first success wins; slower streams not killed; generation continues until found or cancelled (no overall timeout). Cancel/continue snapshots resume streams.
- Precomputed/bundled pack path for common size/difficulty combinations. ⏳ deferred; current bundled content is only the self-contained example. Curated self-generated packs may be added later.
- Tests: uniqueness, rating, determinism, size/connectivity, cancellation, failure behavior. ⏳ core/UI tests exist (including seed-mixer/work-budget/explicit-selection/generation-client tests); cancellation/failure contract tests remain.

Acceptance:

- Generated official levels are unique and correctly rated. ✅
- The UI can cancel and continue a long search. ✅
- The generator never blocks the UI. ✅
- Failure is reported honestly; no silent fallback to the wrong size/difficulty. ✅
- Supported sizes 5–10 work; 11+ warns/is treated as experimental and is allowed (UI accepts any integer ≥5). ✅

## M4 — Packaging and accessibility

**Status:** mostly done; desktop Save smoke test, macOS, formal accessibility audit, and update mechanism are deferred/open.

Deliverables:

- Tauri desktop packaging. ✅ Linux release bundles (deb/rpm/AppImage/pacman) build and launch under WSLg; Windows MSI/NSIS builds and the Windows binary launches; Linux/Windows desktop Save uses a native dialog/command and Load uses the web file input. Manual desktop Save→Load smoke test and macOS remain ⏳.
- Offline assets and storage strategy. ✅ Vite assets are bundled into the Tauri app; settings/progress use localStorage and bundle files.
- Mobile packaging decision and implementation. ✅ Tauri 2 Android project committed (`src-tauri/gen/android`); native Save/Load/Share/back/inset bridge; verified on API 34 emulator and a physical phone with v1.1.0. ARM64/x86_64 debug APKs and signed ARM64 release APK build.
- Accessibility: colorblind labels/patterns, keyboard, touch, focus, reduced motion, and ARIA labels are done. ✅ A formal real-device screen-reader/contrast/touch-target audit has not been done; it is deferred until an issue is reported (no full compliance claim). ⏳
- Save migration/versioning. ✅ accepted policy: reject unsupported/invalid saves/bundles and mismatched hashes; no migration path (see `FORMAT.md`, D020).
- Cross-platform smoke tests. ⏳ Android emulator and physical phone verified; Linux launch and Windows build/launch verified; desktop Save→Load smoke test and macOS remain.
- Release/update strategy. ✅ signing wired to a git-ignored upload key; signed builds use local keystore/CI; GitHub Release `v1.2.0` stable release prepared (previous `v1.1.1` pre-release and permanent assets published by workflow); F-Droid metadata/fork prepared but submission shelved until ~2027-05-27; update mechanism deferred to F-Droid (no self-updater). Physical-phone pass completed.
- Web/PWA deployment. ✅ GitHub Pages workflow ran successfully, with generated service-worker precache, installable manifest/icons, and Download menu wired to GitHub Release assets (https://chargou.github.io/knotdoku/). ⏳ iPhone standalone Save/Share/storage verification.

Acceptance:

- The game runs offline on target platforms. ✅ Android APK carries the built frontend; no network requests required.
- No network is required for play. ✅
- The colorblind mode is usable without color discrimination. ✅ motifs plus region letters.
- A keyboard-only player can complete a level and use all menus. ✅ on PC/web; touch path physically verified.
- Saves survive app restarts and supported version upgrades. ✅ restarts via localStorage; version upgrades use fail-closed v1 policy (no migration).
- Phone verification and release signing. ✅ physical phone pass completed; signed release builds are produced from the local keystore and CI.

## Cross-cutting definition of done

Any milestone marked done must:

- pass `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` (and `npm run format:check`);
- have tests for new core behavior;
- keep the core free of UI/platform imports;
- update the relevant documentation;
- not introduce undocumented solver techniques or hidden rules;
- keep explicit-seed generation deterministic and independent of hardware/wall-clock scheduling.
