# Architecture

**Status:** implemented through v1.2.0. Core validation, D0–D8 solver/rating, generator, mobile-first vanilla TypeScript UI, and Tauri 2 desktop/Android packaging are in place. The F-Droid metadata/draft is prepared but submission is shelved. Tests: 163 passing.

## 1. Principles

1. **Pure core.** Rules, solver, rating, generator, and level validation are platform-independent TypeScript with no DOM, Tauri, or storage dependencies.
2. **Thin UI.** Rendering, input, persistence, and packaging are adapters around the core.
3. **Deterministic.** Given the same state, technique set, seed, and options, results and ratings are reproducible. Explicit-seed generation is independent of hardware and wall-clock time.
4. **Two solver modes, one engine.** The human-technique solver and the exhaustive search share the same domain model and invariants. Exhaustive search is an optimized decision procedure for validation/pre-filtering, not a separate game or hint tier below maximum difficulty.
5. **Progressive platform integration.** Core and web UI are usable in a browser first; native/Android integrations stay small and platform-specific (currently Tauri plus a compact `MainActivity` bridge).
6. **No hidden rules.** Every deduction the solver uses is documented in `RULES.md`.
7. **Fail closed.** Invalid levels, saves, or states are rejected with clear errors; saves are not migrated.

## 2. Development stack

| Concern               | Choice                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| Language              | TypeScript, strict.                                                                                         |
| Dev server/build      | Vite 8.                                                                                                     |
| Tests                 | Vitest 5 (Node 22.12+ for tests; Vite builds on Node 20.19+).                                               |
| Lint/format           | ESLint flat config + Prettier.                                                                              |
| UI                    | Vanilla TypeScript/DOM (no UI framework); mobile-first CSS.                                                 |
| Desktop/Android shell | Tauri 2 with Rust 1.100.1; SVG icons; committed Android Gradle project.                                     |
| Desktop targets       | Linux bundles, Windows MSI/NSIS (macOS untested).                                                           |
| Android target        | API 24+, ARM64 release (`aarch64`), SDK 37 / NDK 28.2.13676358 / Java 21.                                   |
| Persistence           | localStorage autosave/completion + IndexedDB imported packs + JSON `.kdoku`/bundle files; native Save/Load. |
| Runtime dependencies  | No core dependencies; `@tauri-apps/plugin-clipboard-manager` and `plugin-dialog` for native integration.    |
| Distribution          | GitHub releases/CI artifacts; F-Droid metadata prepared but submission shelved.                             |

The core must remain framework- and platform-free; the vanilla UI decision is settled unless there is a concrete reason to revisit it.

## 3. Repository layout

```text
src/
  core/
    model.ts          # Puzzle, BoardState, CellState, coordinates, units
    level.ts          # knotdoku-level parser
    save.ts           # knotdoku-save parser and validation helpers
    validation.ts     # level/state validation, conflicts, win
    exhaustive.ts     # uniqueness / none / multiple / unknown oracle (DP-fast path)
    solver.ts         # D0–D8 human solver, steps, hints
    rating.ts         # rating and maximum-difficulty classification
    generator.ts      # seeds, repair, rated search, work budgets, seed mixer
    serialize.ts      # level serialization and stable level hash
    index.ts          # core exports
  data/
    bundledLevels.ts  # bundled raw .kdoku levels (generated-flow sample example-5)
    bundledPacks.ts   # raw *.kdokupack texts bundled into the app
  ui/
    app.ts            # UI shell, main/pack screens, dialogs, input, generation flow
    packs.ts          # bundled/imported pack storage, pack ratings, completion store
    board.ts          # board rendering, incremental updates, ghost overlays, gestures
    icons.ts          # inline SVG icon set
    generate-client.ts # worker pool, hedged/deterministic scheduling, resume
    analyze-client.ts  # background rating/solution analysis worker client
    session.ts        # moves, auto-apply, undo/redo, win/conflict state
    styles.css        # dark mobile-first UI styles
  workers/
    generate.worker.ts # single-attempt generation worker protocol
    analyze.worker.ts  # background rating and solution worker
  main.ts             # app entry point

src-tauri/            # Tauri 2 Rust shell
  src/                # main/lib entry points, dialog-backed save_text_file command
  gen/android/        # committed Android project (MainActivity bridge, Gradle)
  icons/              # desktop and Android/iOS app icons
  capabilities/       # Tauri permissions

scripts/              # level validator/editor/renderer, generator/analyzer CLIs, build-all
tests/
  core/               # parser/validation/oracle/solver/rating/generator tests
  ui/                 # app, session, generation-client tests (jsdom)
  fixtures/           # self-generated test levels
levels/               # bundled .kdoku example and curated packs/ (*.kdokupack)
analysis/generated-hard/ # saved generated research samples and manifests
fastlane/             # F-Droid/Fastlane upstream metadata, icon, screenshots
fdroid/               # upstream copy of the F-Droid build metadata
data/                 # git-ignored local reference screenshots, not shipped
```

Exact internal filenames may change; the core/UI boundary must not.

## 4. Core model

- **Puzzle**: size, color grid, optional solution, region-connectivity constraint.
- **CellState**: `unknown`, `pin`, `crossed`.
- **BoardState**: cell states plus derived unit data.
- **Unit**: row, column, or color; a unit has an ID and a candidate set.
- **Move**: place/cross/undo/redo (session/UI layer).
- **Step**: technique ID, tier, placements, crossings, highlighted cells/units, explanation, optional contradiction trial state/issues.
- **SolverResult**: `solved`, `contradiction`, `stuck`, `unknown`, `tier`, `steps`.
- **Rating**: numeric tier and label, `max` flag, rating version.
- **UniquenessResult**: `unique`, `none`, `multiple`, `unknown`.
- **GeneratorOptions**: size, seed, growth/seed mode, target tier, lookahead/warm restarts, `maxWork` deterministic work budget.
- **GeneratorMetrics**: attempts, moves, placements, rainbow counts, oracle nodes, work used.
- **GeneratorResult**: level, rating, metrics, status (`found`, `failed`, `unsupported`), reason.

Undo/redo lives in the UI session layer as an append-only move/step log, not in the immutable puzzle definition.

## 5. Solver modes

### 5.1 Human mode

- Implements the escalating technique solver from `RULES.md` (D0–D7 plus bounded D8 search).
- Produces a full `Step` log for rating, hints, and debugging.
- Deterministic; every accepted step changes state; hypothesis-found solutions are never accepted as deductions.
- Used for difficulty labels and the hint button.

### 5.2 Exhaustive mode

- Decides `unique`, `none`, `multiple`, or `unknown` using the same rules/invariants.
- Uses a memoized DP fast path (`solveExhaustiveFast`) over row/column/color state; falls back where appropriate and returns `unknown` on cap rather than guessing.
- Used for level validation, generation pre-filtering, differential testing, and maximum-difficulty work.
- Not player-facing and not a difficulty label.

## 6. Rating

- Tiers are cumulative; see `RULES.md`.
- Rating is the highest tier required by the deterministic escalating solver, or the smallest tier cap that solves.
- Maximum difficulty is a floor: a unique level that cannot be solved by D8.2 requires D8.3+ and is maximum.
- Rating metadata is versioned (changing techniques changes ratings).
- A capped/unknown search returns `unknown`, never `multiple` or a difficulty label without uniqueness.

## 7. Generator and worker scheduling

The generator is the highest-risk component. The core architecture is:

1. **Choose an intended solution** — a valid permutation with `|σ(r+1) − σ(r)| > 1`.
2. **Build a seeded partition** — row bands, connected growth (uniform/varied/extreme), or seed modes (`connected`, `sprawl`, `maze`, `path`, `spiral`, `wavy`).
3. **Repair the partition** — greedy or targeted DFS repair preserving 4-connectivity and the intended solution; rating-targeted hill climbing with best-of-k lookahead and warm restarts.
4. **Validate uniqueness** — exhaustive oracle.
5. **Rate** — human solver; require the target tier/label.
6. **Return or fail** — `found` or `failed` with reason/metrics; no silent fallback.

v1.1 reliability/performance pieces:

- **Seed mixing:** `deriveSeed(base, ...parts)` uses a deterministic 32-bit mixer, so streams/candidates do not overlap arithmetically.
- **Composite work budget:** oracle nodes, solver internals (analyses/analysis cells, propagations, hypotheses, cluster masks, D8 nodes), solver steps/calls, and per-call charges accumulate in `GeneratorMetrics.work` with a detailed `workBreakdown`; `maxWork` deterministically aborts when exceeded. Weights are calibrated against wall-time profiles and budgets escalate by attempt/phase rather than using flat wall-clock caps.
- **Worker protocol:** a worker performs one attempt per request (`AttemptRequest` → `AttemptResult`); the client owns pools and scheduling.
- **Random requests:** hedged portfolio of 4 logical streams with disjoint mixed seed streams and difficulty-appropriate seed-mode strategies (`connected`, `sprawl`, `maze`, `path`); physical workers are capped by available hardware concurrency, with remaining logical streams rotated across the worker pool; first success wins; slower streams are not killed; generation continues until a level is found or the user cancels (no overall wall-clock abort).
- **Explicit seeds:** fixed 2-stream deterministic portfolio, quota rounds, deterministic lowest-stream-index success selection (finishes a round early when the lower-index stream succeeds), no wall-clock cutoff or fixed round cap. Cancel snapshots stream positions and continue resumes the same streams.
- **UI flow:** generation runs in workers with progress, cancel/continue, labels Easy D0–D2 / Tricky D3–D4 / Hard D5–D6 / Expert D7+ (D7, D8.1, D8.2, Max), and custom sizes ≥5 selectable (11+ experimental). No precomputed pack path is bundled currently; generated packs are deferred.

Generation must never block the UI. Very large sizes may be impractical for exhaustive validation; the client must fail gracefully and allow continue/cancel without silent wrong-size/wrong-tier fallback.

## 8. Persistence and level sources

- **Level sources:** bundled/imported `*.kdokupack` packs, bundled sample/imported `.kdoku` files, saved bundles, and generated levels share the same parser/validator. Pack metadata drives the grid (ratings/sizes) without rating all levels at startup; pack level text is parsed lazily on open. Pack-level Load restores pin/cross state only when the saved file matches the level's size and color layout.
- **Autosave:** localStorage stores the current bundle (`knotdoku-bundle` v1) after moves; storage failure is tolerated.
- **Manual save/share:** JSON bundle export/import and share text. Android uses `MainActivity` intents (`ACTION_CREATE_DOCUMENT`, `ACTION_OPEN_DOCUMENT`, `ACTION_SEND`) with clipboard fallback; desktop Save uses a Rust command that opens the native save dialog and writes only the chosen path, and Load uses a web file input. The desktop CSP is restricted to local app assets and Tauri IPC.
- **Save policy:** save/bundle versions other than 1 and mismatched level hashes are rejected with clear errors; no migration path exists. See `FORMAT.md`.
- **Web/PWA + release assets:** `vite.config.ts` generates a precache `sw.js`; `manifest.webmanifest` + icons make the app installable; GitHub Pages deploys the web build and generates `downloads.json` from GitHub Releases; the in-app Download menu offers platform-matched assets with a full list fallback. Release workflow validates tag/version/`CHANGELOG.md`/`release.json` before publishing named release assets and checksums.
- No accounts, cloud sync, or telemetry.

## 9. UI boundaries and performance

The UI owns:

- board rendering (colors, region borders, labels/motifs), with incremental `RenderedBoard.update` patches for cell state/classes/icons/ARIA/status;
- primary/secondary input mode, pointer gestures, keyboard and D-pad navigation;
- stroke painting without per-cell auto, followed by one auto-apply + one undo step at stroke end; per-tap auto remains immediate;
- solve celebration overlay appended outside the re-rendered app DOM (survives later renders/taps, cleans up after the wave, skipped under reduced motion);
- undo/redo/restart, conflict highlighting;
- hint presentation including contradiction ghost overlays;
- level picker, help, settings, save/share, generation progress/cancel;
- accessibility semantics and focus management (Tab navigates normally; `M`/`1`/`2` switch mode; controls keep native Enter/Space activation);
- background rating and solution analysis so imported levels and wrong-pin checks do not block the UI.

The UI must not implement puzzle rules. It asks the core for legal/conflict state, win state, hint steps, and validation/rating.

## 10. Dev setup and verification

```text
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run test       # Vitest (163 tests in 17 files)
npm run typecheck
npm run lint
npm run format
npm run format:check
```

CI (`.github/workflows/build.yml`) runs typecheck/lint/tests/web build on push and PRs; full Linux/Windows/Android platform builds are on demand (`workflow_dispatch`) through `.github/workflows/build-platforms.yml`. Tags run `.github/workflows/release.yml` to publish permanent GitHub Release assets, and `main` runs `.github/workflows/pages.yml` to deploy the PWA. Native platform details, toolchain versions, and build/signing steps are in `../README.md` and `HANDOVER.md`; F-Droid notes are in `FDROID.md`.

## 11. Deferred work

- Optional generated level packs (precomputed/third-party packs are not shipped).
- Cancellation/failure contract tests and broader generator error reporting.
- Generator research/consistency: phone profiling and budget/hedge calibration, sub-second n=11 D6 on phone, D7 at larger sizes, D8.3+ construction, high-tier solver analysis reuse, and deeper oracle/caching work if profiling justifies it.
- Manual desktop Save→Load smoke test and macOS packaging.
- F-Droid submission (shelved until ~2027-05-27 under the 6-month policy; metadata/fork already prepared) and update mechanism (left to F-Droid; no self-updater).
- Formal screen-reader/contrast/touch-target audit on real devices (deferred until an issue is reported).
- Localization remains deferred.

## 12. Document map

- `SPEC.md` — game specification.
- `RULES.md` — solver rules/rating.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — implementation milestones.
- `TESTING.md` — test strategy and current coverage.
- `DECISIONS.md` — design decisions and open questions.
- `RESEARCH.md` — generation research.
- `HANDOVER.md` — current state and operational notes.
- `V1.1_FIXES.md` — v1.1 fixes and verification.
- `FDROID.md` — F-Droid packaging status and metadata.
