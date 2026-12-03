# Design Decisions

Status values: **Accepted**, **Superseded**, **Open**.  
Dates use the project design timeline (2026-11-27 unless noted).

## D001 — Core rules

**Status:** Accepted.

The board is `n × n` with exactly `n` colors. Each row, column, and color contains exactly one pin. Pins may not touch orthogonally or diagonally. Official levels have no pre-filled pins and exactly one solution.

**Consequences:** A solution is a permutation by row/column with an extra adjacency constraint and a color-distinctness constraint. `n = 2` and `n = 3` have no solutions.

## D002 — Size domain

**Status:** Accepted.

- Official levels: `n ≥ 5`.
- `n = 4` is technically solvable but uninteresting and not official.
- `n = 1` is trivial and not official.
- `n = 2`, `n = 3`: unsolvable.
- Supported development range: `5–10`.
- `11+`: experimental, allowed with a warning, progress/cancel/continue.
- No hard maximum size.

**Consequences:** The UI must warn about experimental sizes, and the generator must fail gracefully when a target is impractical. A fast PC does not make factorial search tractable at arbitrary sizes.

## D003 — Token and title

**Status:** Accepted.

- Title: **Knotdoku** (working title; may change later).
- Placed token: **pin**.
- Icon: red pin (detective-board style), with a shape that remains recognizable without color.
- Verbs: **place a pin**, **cross out**.
- Do not use “mine,” “star,” “flag,” or “queen” for the token.

**Consequences:** Code and UI use `pin`/`crossed`; no Minesweeper-style flag semantics. The red icon must not be the only distinguishing feature.

## D004 — Development stack

**Status:** Accepted.

- TypeScript.
- Vite dev server/build.
- Vitest.
- ESLint + Prettier.
- Pure core with no DOM/Tauri/storage dependencies.
- UI framework: open; do not let it leak into the core.
- Tauri: later. Mobile/offline packaging: later.

**Consequences:** The scaffold is minimal. The current test UI is vanilla TypeScript (`src/ui/app.ts`); a framework decision can still be made later. Porting is deliberately deferred.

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
- A fast exhaustive search is allowed for:
  - M1 validation;
  - generation pre-filtering;
  - differential testing;
  - maximum-difficulty work.
- The exhaustive search is the same decision problem, implemented as an optimized mode; it is not a separate difficulty or hint mechanism.
- A solver must never accept a solution found by a hypothesis as a deduction.

**Consequences:** “Full solve ⇒ unique” only holds while the no-found-solution invariant is maintained. Imported levels use the exhaustive mode to distinguish `none` from `multiple`.

## D009 — Level format

**Status:** Accepted.

- Human-readable text format `knotdoku-level` v1.
- `colors` grid of one character per cell.
- Optional `pins` grid (`*`/`.`) for the solution.
- `pins` is never displayed as givens.
- `regions connected4` is the default; `regions any` is for experiments.
- Save state is separate JSON (`knotdoku-save` v1).

**Consequences:** The format is easy to transcribe from screenshots. The parser must validate everything and fail closed.

## D010 — Hints

**Status:** Accepted.

The hint button returns the human solver’s next step with a short explanation and highlights.

- Lower difficulties: no D8.
- Maximum difficulty: a D8 step may be shown, labelled as trial/backtracking.
- Invalid player state: report the conflict; do not return a misleading hint.
- For D3/D6/D7 contradictions, the `Step` carries the trial state and the contradiction issues. The UI shows a translucent/neon ghost board of the trial state (hypothesis vs forced pins) and a written contradiction as sub-text.

**Consequences:** The solver must produce structured `Step` data, not just a final board. Hints are implemented through M2a/M2b; the contradiction preview is part of the contradiction hint UX.

## D011 — Input and accessibility

**Status:** Accepted.

- Primary/secondary mode switch for place/cross on all devices.
- Keyboard-only path: arrows, primary/secondary actions, mode switch, undo, restart, hint, menu.
- Colorblind mode: region labels and/or motifs/patterns; never color alone.
- Pin icon distinct by shape, not only color.
- Keyboard focus visible; reduced motion respected; touch targets usable.

**Consequences:** The renderer must know region IDs and patterns from the start; accessibility is not a late skin.

## D012 — Player experience scope

**Status:** Accepted.

Core features: undo/redo, restart, conflict highlighting, rules/help, hints, save/resume, level picker.  
Non-goals: accounts, leaderboards, social features, daily challenges/streaks, story/campaign, multiplayer. Timers are not a core scoring mechanism.

**Consequences:** Do not add engagement mechanics that change the minimalist puzzle loop.

## D013 — Reference images

**Status:** Accepted.

`data/lvl_img_meow/` contains reference/test images.

- Filenames are level IDs with `S` (solved) or `N` (unsolved).
- At least one is 8×8; several are 10×10.
- Use them for calibration/test levels; do not ship third-party assets.
- Translate to `.kdoku` manually or with a future tool.

**Consequences:** The test corpus can cover 8×8 and 10×10 early. The generator target includes 10×10, which raises M3 risk.

## D014 — Documentation separation

**Status:** Accepted.

- `SPEC.md` contains the game specification, not milestone schedules.
- `MILESTONES.md` contains milestones and acceptance criteria.
- Solver rules, format, architecture, testing, decisions, and research have separate documents.

**Consequences:** The spec stays stable while planning changes.

## D015 — Auto-apply rules for pattern discovery

**Status:** Accepted.

The UI offers an auto-apply selector: Off, D0, D1, D2, D3, D4, D5, D6, D7. When a tier is selected, the solver immediately applies all deductions up to that tier on the current board, and after every subsequent player move or applied hint.

- The player's move and all auto-applied deductions form one undo entry.
- Redo restores the full batch.
- D6/D7 auto-apply can be expensive; it is a development/usability feature, not a change to difficulty rules.

**Consequences:** This is the primary tool for noticing where a human technique belongs in the tier scale (e.g. investigating whether a cluster or L-shaped figure belongs at D2, D4, or D5). Auto-apply must not bypass the normal soundness rules.

## D016 — Tauri 2 desktop and Android packaging

**Status:** Accepted.

The Vite app is wrapped by Tauri 2 (`src-tauri/`) for desktop and Android. The
Android build uses the generated project in `src-tauri/gen/android`; a native
bridge in `MainActivity` handles system file save/open, the share sheet, system
back, and navigation-bar insets. Autosave and settings use localStorage, and
manual transfer uses `.kdoku`/bundle files.

Release signing uses a git-ignored `src-tauri/gen/android/keystore.properties`
and an upload key kept outside the repository.

**Consequences:** The UI stays web-first. Native integrations stay small and
Android-specific; deeper OS access should move into a Tauri plugin rather than
growing `MainActivity`.

## Open questions

1. **UI framework**: vanilla TypeScript, Svelte, React, Solid, or something else? Must be chosen before M1b but not before M1a.
2. **Lower-difficulty labels**: numeric tiers are internal; player-facing labels and their tier mappings are TBD. Maximum is defined.
3. **Official connectivity**: the current default is 4-connected; confirm whether official packs ever allow `regions any`.
4. **Region aesthetics**: optional region-size balance/min-size goals for the generator; not rules.
5. **Level packs**: manifest/checksum format; not needed for v1.
6. **Mobile packaging**: resolved by D016 (Tauri 2 desktop/Android).
7. **Hint at maximum**: how much of a D8 branch to reveal; must be labelled trial.
8. **Cluster tier calibration**: confirm the 2/3/4+ line-count thresholds as playtesting data arrives; there is no pattern tier.
9. **Save storage**: localStorage autosave plus manual file bundles; migration policy still open.
10. **Very large sizes**: soft warning thresholds and failure UX; no hard cap.
