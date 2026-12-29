# Design Decisions

Status values: **Accepted**, **Superseded**, **Open**.  
Dates use the project design timeline (2026-11-27 unless noted). Current release: v1.1.0 (2026-12).

## D001 — Core rules

**Status:** Accepted.

The board is `n × n` with exactly `n` colors. Each row, column, and color contains exactly one pin. Pins may not touch orthogonally or diagonally. Official levels have no pre-filled pins and exactly one solution.

**Consequences:** A solution is a permutation by row/column with an extra adjacency constraint and a color-distinctness constraint. `n = 2` and `n = 3` have no solutions.

## D002 — Size domain

**Status:** Accepted (updated for v1.1).

- Official levels: `n ≥ 5`.
- `n = 4` is technically solvable but uninteresting and not official.
- `n = 1` is trivial and not official.
- `n = 2`, `n = 3`: unsolvable.
- Supported range: `5–10`.
- `11+`: experimental, allowed with progress/cancel/continue; the UI accepts custom sizes ≥5 (no hard maximum).
- No hard maximum size.

**Consequences:** The UI warns that experimental sizes are slow, and the generator fails gracefully when a target is impractical. A fast PC does not make factorial search tractable at arbitrary sizes.

## D003 — Token and title

**Status:** Accepted.

- Title: **Knotdoku** (settled for release).
- Placed token: **pin**.
- Icon: red pin (detective-board style), with a shape that remains recognizable without color.
- Verbs: **place a pin**, **cross out**.
- Do not use “mine,” “star,” “flag,” or “queen” for the token.

**Consequences:** Code and UI use `pin`/`crossed`; no Minesweeper-style flag semantics. The red icon must not be the only distinguishing feature.

## D004 — Development stack

**Status:** Accepted (updated; supersedes the original “Tauri later / UI framework open” note).

- TypeScript strict, Vite 8, Vitest 5, ESLint flat config + Prettier.
- Pure core with no DOM/Tauri/storage dependencies.
- UI is vanilla TypeScript/DOM (`src/ui/`); no UI framework was adopted.
- Tauri 2 wraps desktop and Android; the Android project is committed under `src-tauri/gen/android/` with a compact `MainActivity` bridge.
- Rust toolchain pinned for release/F-Droid builds at 1.100.1; Android SDK 37, Build-Tools 37.0.0, NDK 28.2.13676358, Java 21.
- Node: Vite builds on 20.19+, Vitest 5 requires 22.12+; development uses Node 26. Node 22+ is recommended.

**Consequences:** The core stays platform-independent. Native work stays behind Tauri commands/plugins or the small Android bridge.

## D005 — Region connectivity and sizes

**Status:** Accepted.

- Core rules do not require color regions to be connected.
- Official levels default to **4-connected** (edge-connected) color regions.
- Experimental/imported levels may declare `regions any`.
- Colors may have any number of cells, including one. There is no equal-size/balance rule.

**Consequences:** Single-cell colors are valid. They often make a level easier; that is handled by difficulty rating, not by a rule. Region-size balance is an optional generator quality goal, not a rule.

## D006 — Solver tier model

**Status:** Accepted.

- Tiers are cumulative technique sets.
- D0–D1: deterministic singles, alignment, common-neighbour.
- D2/D4/D5: cluster rules split by line count — 2 lines, 3 lines, 4+ lines.
- D3: hypothesis + D0 crossing-only.
- D6: hypothesis + full D0 (crossing + forced placement).
- D7: hypothesis + D0–D5 crossing-only.
- D8.X: bounded search with **X guessed placements including the root hypothesis**; forced placements don’t count.
- There is no pattern tier; the former pattern slot is removed.

**Consequences:** The solver must document technique order and no-op avoidance. Rating changes require a version bump.

## D007 — Maximum difficulty

**Status:** Accepted.

**Maximum difficulty = a unique level that requires `D8.3` or deeper.**

- `D8.1` and `D8.2` are below maximum.
- `D8.3`, `D8.4`, … are all maximum; the label is a floor.
- A unique level that `D8.2` cannot solve requires at least `D8.3` and is maximum, even if deeper search is not completed.
- A capped/inconclusive search is `unknown`, not maximum or multiple.

**Consequences:** Maximum labels require uniqueness. The generator can establish maximum by proving `D8.2` failure plus uniqueness; it does not need to prove an exact minimum depth.

## D008 — Uniqueness and the fast oracle

**Status:** Accepted.

- Official levels must have exactly one solution.
- The human solver is the source of truth for difficulty and hints.
- A fast exhaustive search is allowed for validation, generation pre-filtering, differential testing, and maximum-difficulty work.
- The exhaustive search is the same decision problem, implemented as an optimized mode; it is not a separate difficulty or hint mechanism.
- A solver must never accept a solution found by a hypothesis as a deduction.

**Consequences:** “Full solve ⇒ unique” only holds while the no-found-solution invariant is maintained. Imported levels use exhaustive mode to distinguish `none` from `multiple`.

## D009 — Level format

**Status:** Accepted.

- Human-readable text format `knotdoku-level` v1.
- `colors` grid of one character per cell.
- Optional `pins` grid (`*`/`.`) for the solution.
- `pins` is never displayed as givens.
- `regions connected4` is the default; `regions any` is for experiments.
- Save state is separate JSON (`knotdoku-save` v1), wrapped in `knotdoku-bundle` v1 for manual save/autosave.

**Consequences:** The format is easy to transcribe from screenshots. The parser validates everything and fails closed. Saves/bundles with unsupported versions or mismatched level hashes are rejected, not migrated.

## D010 — Hints

**Status:** Accepted.

The hint button returns the human solver’s next step with a short explanation and highlights.

- Lower difficulties: no D8.
- Maximum difficulty: a D8 step may be shown, labelled as trial/backtracking.
- Invalid player state: report the conflict; do not return a misleading hint.
- For D3/D6/D7 contradictions, the `Step` carries the trial state and contradiction issues. The UI shows a translucent/neon ghost board of the trial state (hypothesis vs forced pins) and a written contradiction as sub-text.

**Consequences:** Hints are implemented through the structured `Step` API and ghost-overlay UX.

## D011 — Input and accessibility

**Status:** Accepted.

- Primary/secondary mode switch for place/cross on all devices.
- Keyboard-only path: arrows, primary/secondary actions, mode switch, undo, restart, hint, menu.
- Touch: tap applies the selected tool, long-press applies the other, drag paints a stroke; one stroke (plus auto at release) is one undo step.
- Colorblind mode: region labels and per-region motifs/patterns; never color alone.
- Pin icon distinct by shape, not only color.
- Keyboard focus visible; reduced motion respected (solve celebration skipped); touch targets usable.
- ARIA labels/descriptions for cells, regions, and controls.

**Consequences:** The renderer knows region IDs and patterns from the start. Features are implemented; a formal real-device screen-reader/contrast/touch-target audit has **not** been performed and is deferred until an issue is reported (no full compliance claim).

## D012 — Player experience scope

**Status:** Accepted.

Core features: undo/redo, restart, conflict highlighting, rules/help, hints, save/resume, level picker, generated levels, auto-apply, colorblind mode.
Non-goals: accounts, leaderboards, social features, daily challenges/streaks, story/campaign, multiplayer, paid hints, timers as a scoring mechanism.

**Consequences:** Do not add engagement mechanics that change the minimalist puzzle loop.

## D013 — Reference images

**Status:** Accepted (updated for v1.1.0).

`data/lvl_img_meow/` and `data/ui-reference/` contain local reference screenshots only. They are git-ignored and not shipped in the app or source archive.

- Use them for visual/colorblind reference and manual calibration only.
- Do not ship third-party assets or commit them.
- The earlier translated Meowdoku level corpus that was derived from reference screenshots was removed in v1.1.0 for asset licensing (see D019).
- Generated/self-made levels and fixtures are the current test/bundled-content basis.

**Consequences:** Asset licensing for F-Droid/GitHub releases stays clean. The app bundles the self-generated `levels/example-5.kdoku` and self-generated curated packs in `levels/packs/`.

## D014 — Documentation separation

**Status:** Accepted.

- `SPEC.md` contains the game specification, not milestone schedules.
- `MILESTONES.md` contains milestones and acceptance criteria.
- `RULES.md`, `FORMAT.md`, `ARCHITECTURE.md`, `TESTING.md`, `DECISIONS.md`, `RESEARCH.md`, `HANDOVER.md`, `V1.1_FIXES.md`, and `FDROID.md` have separate concerns.

**Consequences:** The spec stays stable while planning/status changes live elsewhere.

## D015 — Auto-apply rules for pattern discovery

**Status:** Accepted (updated for v1.1).

The UI offers an auto-apply selector: Off, D0, D1, D2, D3, D4, D5, D6, D7. When a tier is selected, the solver immediately applies all deductions up to that tier on the current board, and after each subsequent player move or applied hint.

- Per-tap moves apply auto immediately.
- A drag paints raw cells without per-cell auto and runs auto once at pointer-up.
- The player's move/stroke and all auto-applied deductions form one undo entry; redo restores the full batch.
- D6/D7 auto-apply can be expensive; it is a development/usability feature, not a change to difficulty rules.
- Auto-apply must not bypass the normal soundness rules.

**Consequences:** Rendering updates cells in place so auto-apply/D0 stays responsive. High-tier solver analysis reuse remains an optional follow-up.

## D016 — Tauri 2 desktop and Android packaging

**Status:** Accepted (updated for v1.1.0).

The Vite app is wrapped by Tauri 2 (`src-tauri/`) for desktop and Android. The Android build uses the committed project in `src-tauri/gen/android`; a native bridge in `MainActivity` handles system file save/open, the share sheet, system back, and navigation-bar insets. Autosave and settings use localStorage, and manual transfer uses `.kdoku`/bundle files.

Release signing uses a git-ignored `src-tauri/gen/android/keystore.properties` and an upload key kept outside the repository. CI builds Linux, Windows, and Android; signed Android releases are built on tags/manual runs when secrets are configured. A physical-phone pass on v1.1.0 completed; a manual desktop Save→Load smoke test and macOS remain open.

**Consequences:** The UI stays web-first. Native integrations stay small and Android-specific; deeper OS access should move into a Tauri plugin rather than growing `MainActivity`.

## D017 — v1.1 rendering and solve-celebration behavior

**Status:** Accepted.

- Board updates patch changed cells/icons/classes/ARIA in place instead of rebuilding the app DOM on every tap/stroke cell.
- Per-tap auto remains immediate; **no burst/debounce grouping**.
- Drag/swipe paints cells without auto and applies auto once at stroke end; stroke + auto is one undo step.
- The solve celebration wave lives in an overlay appended to `document.body` outside the re-rendered app DOM. It survives later renders/taps, cleans itself up, retriggers on a new solve, and honors `prefers-reduced-motion`.
- Autosave stays synchronous (profiling showed it negligible; keeps crash safety).

**Consequences:** 12×12 D0 auto became responsive on desktop/phone; tests cover incremental updates, stroke auto/undo, and overlay persistence/cleanup.

## D018 — Deterministic generation scheduling

**Status:** Accepted.

- Replace arithmetic seed stepping (`+1009`) with deterministic 32-bit mixing (`deriveSeed(base, ...parts)`), preventing stream/candidate overlap.
- Use a deterministic composite work counter (oracle nodes, solver/rating steps, per-call charges) with per-attempt `maxWork` budgets calibrated by size/difficulty and escalated deterministically. No flat per-seed wall-clock abandonment/restart loops.
- Random requests use hedged parallel workers (2 coarse pointers, up to 4 desktop): first success wins, slow streams are not killed, and generation continues until success or user cancellation.
- Explicit seeds use a fixed 2-stream portfolio, quota rounds, and min-work + lowest-spawn-index selection; no wall-clock cutoff and no dependence on hardware concurrency. Cancel/continue snapshots/resumes the same streams.
- Seed-remap compatibility: old explicit seed mappings changed once with the v1.1 mixer/schedule; this is accepted.
- **No automatic abort:** requested generation continues until a level is found or the user cancels; there is no overall wall-clock timeout or fixed explicit-round cap.

**Consequences:** Explicit seeds are deterministic across runs/hardware; random generation has much lower worst-case latency with slightly higher medians (phone-verified). Work-budget constants were calibrated on desktop and can be tuned with phone data.

## D019 — License and bundled level assets

**Status:** Accepted (2026-12).

- The project is licensed **GPL-3.0-or-later** with a root `LICENSE`; package/Cargo metadata use the same SPDX identifier.
- Remove the translated Meowdoku corpus; do not bundle third-party level assets without permission.
- Current bundled content is `levels/example-5.kdoku` plus curated self-generated packs in `levels/packs/`.
- Core tests use self-generated fixtures in `tests/fixtures/`; research samples live in `analysis/generated-hard/`.
- Generated level packs may be added later after collecting/curating project-generated levels; precomputed third-party packs are out of scope.

**Consequences:** F-Droid/GitHub source and APK assets are project-owned; old Meowdoku-based fixtures/docs are removed or marked historical.

## D020 — Save compatibility/migration

**Status:** Accepted.

Save and bundle formats (`knotdoku-save` v1, `knotdoku-bundle` v1) are versioned but not migrated. Invalid files, unsupported versions, wrong dimensions, mismatched level IDs/sizes/hashes, or invalid provided level pins are rejected with clear errors; conflicting in-progress board saves are allowed and restored with conflict highlighting. Undo/redo history is not persisted.

**Consequences:** No migration machinery is needed unless the save format itself changes. The policy is implemented and documented in `FORMAT.md`.

## D021 — Distribution, F-Droid, and updates

**Status:** Accepted (updated 2026-12-16).

- Distribution is via permanent GitHub Release assets (standardized names + `SHA256SUMS.txt`) produced by the tag release workflow, plus the GitHub Pages PWA web build and local/CI artifacts. Full platform builds are on demand; normal push/PR CI runs checks only.
- F-Droid packaging prep (GPL license, Fastlane metadata/screenshots, build recipe, prepared `fdroiddata` metadata/fork) is kept in the repo.
- Official F-Droid submission is **shelved** until roughly 2027-05-27 because of F-Droid's 6-month active-development policy unless a proven-users exception is accepted (no numeric threshold in policy; reviewer discretion). The local `fdroiddata` fork already has the 1.1.0 metadata.
- An in-app update mechanism is deferred; desktop/Android updates are left to F-Droid/GitHub releases with no self-updater planned. The GitHub Pages PWA updates through its versioned service-worker precache cache on reload.
- Accessibility formal audit is deferred until an issue is reported; no full compliance claim is made.

**Consequences:** No app-store/update code is added now. Revisit F-Droid after the policy window and keep the repo active.

## Open questions

1. **Region aesthetics:** optional region-size balance/min-size goals for generator quality; not rules.
2. **Generated pack format/curation:** manifest/checksum format for a future self-generated pack; deferred while bundled content stays minimal.
3. **Cluster tier calibration:** confirm the 2/3/4+ line-count thresholds as broader playtest data arrives; there is no pattern tier.
4. **Very large sizes:** soft warning thresholds and failure UX above 10×10; no hard cap.
5. **Phone tuning:** work-budget/hedge-delay constants were calibrated on desktop; phone medians could be refined using the v1.1 feedback.
6. **High-tier auto-apply performance:** reuse solver analysis between auto steps if D4–D7 on large boards becomes a reported issue (D0 is already cheap).
7. **D8.3+ construction:** no generated D8.3+ level has been found; remains a research question, not an active content tier.
