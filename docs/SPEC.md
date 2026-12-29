# Knotdoku — Game Specification

**Status:** implemented specification, current through v1.2.0. This file remains the product rule/UX specification; status details live in `MILESTONES.md` and `HANDOVER.md`.
**Supersedes:** `USER_SPEC_1.md` (archived original).  
**Milestones:** see `MILESTONES.md`.

## 1. Overview

Knotdoku is a single-player deduction puzzle played on a square grid divided into colored regions. The player places **pins** on the grid. Every row, every column, and every colored region must contain exactly one pin. Pins may not touch one another, not even diagonally.

The game is deliberately minimal: no accounts, no leaderboards, no social features, no story, no daily-challenge system. The only information is the colored board. The quality bar is:

- every official level has exactly **one** solution;
- levels are rated honestly by the deductions required to solve them;
- the player is never required to guess below the maximum difficulty;
- the game works offline;
- the interface is usable without relying on color alone.

## 2. Terminology

| Term            | Meaning                                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `n`             | Grid size: the board is `n × n`, and there are exactly `n` colors.                                                                                       |
| cell            | A square `(row, column)`, with zero-based coordinates.                                                                                                   |
| color / region  | A partition of all cells into `n` color classes. A color has at least one cell. A single-cell color is valid.                                            |
| line            | A row or a column.                                                                                                                                       |
| unit            | A row, a column, or a color. Every unit must contain exactly one pin.                                                                                    |
| candidate       | An unknown cell in a unit that could still receive that unit's pin.                                                                                      |
| pin             | A placed marker. This is the game's positive token.                                                                                                      |
| crossed         | An excluded cell. Crossed cells cannot hold a pin.                                                                                                       |
| solution        | A placement of `n` pins satisfying all rules.                                                                                                            |
| official level  | A level shipped with the game or accepted as a supported test level: unique solution, supported size, 4-connected colors by default, no pre-filled pins. |
| heuristic level | A level whose color regions may be disconnected, or whose size is outside the supported range.                                                           |

The player-facing verbs are **place a pin** and **cross out**. The words “mine,” “flag,” and “queen” are not used for the token.

## 3. Rules

### 3.1 Board

An official board has size `n` with `5 ≤ n`. The board is partitioned into exactly `n` colors, and every color contains at least one cell.

There is **no equal-size requirement**. Colors do not need to have the same number of cells, and a color may consist of a single cell.

Core rules do not require color regions to be connected. Official levels use **4-connected** color regions (edge-connected, not merely corner-connected) by default. A level may explicitly opt out of connectivity for experimental use; see `FORMAT.md`.

### 3.2 Placement

The player may place at most one pin per cell. A cell is in exactly one of three states:

- unknown;
- pin;
- crossed out.

### 3.3 The three unit rules

For every row, every column, and every color:

1. Exactly one pin must be present.
2. No two pins may touch orthogonally or diagonally (8-neighbour king adjacency).

Consequences:

- Exactly `n` pins exist in a solved board.
- Because there is one pin per row and one per column, two distinct pins can never share an edge. The only non-trivial adjacency constraint is diagonal contact between consecutive rows.
- A solution can be represented as a permutation `σ` of columns by row, with `|σ(r+1) − σ(r)| > 1` and with the colors of the selected cells all distinct. This representation is useful for validation and search, but the rules above remain the definition.

### 3.4 Win condition

The level is solved when:

- every row contains exactly one pin;
- every column contains exactly one pin;
- every color contains exactly one pin;
- no two pins touch, orthogonally or diagonally.

Crossing out cells is optional for the win condition. The player does not need to cross every non-pin cell.

### 3.5 No givens

Official levels contain no pre-placed pins. The color map is the only clue. If a level file contains a `pins` grid, it is the **solution**, used for validation, calibration, or hints; it is never displayed as given pins.

### 3.6 Invalid levels

A level is invalid if any of the following holds:

- the `n × n` color grid is malformed;
- the number of distinct colors is not `n`;
- a color has no cells;
- the level has no solution;
- the level has more than one solution (official levels only);
- an official level violates its declared connectivity constraint;
- a provided `pins` grid is not a valid solution;
- `n` is below the supported domain.

`n = 2` and `n = 3` admit no valid solutions. `n = 4` is technically solvable but is not an official size because it is too constrained to be interesting. Official sizes start at `5`.

## 4. Level requirements

Every official level MUST:

- have a unique solution;
- have no pre-filled pins;
- have `5 ≤ n`;
- use 4-connected colors by default;
- have an assigned, reproducible difficulty rating;
- pass the level validator and the uniqueness oracle;
- use the level format in `FORMAT.md`.

There is **no hard maximum size**. The supported range is `5–10`; sizes `11+` are experimental (the UI accepts integers ≥5, with 11+ treated as experimental/slower). The game SHOULD warn that generation and solving may take a long time at experimental sizes, and MUST provide progress, cancel, and “continue searching” behaviour. A warning is not a hard block, and a user-requested search must not abort on an arbitrary time limit.

## 5. Difficulty and solvability

Difficulty is defined by the human-technique solver described in `RULES.md`, not by grid size alone. Size affects length and search cost, not the required deduction tier.

- Official levels are unique and are rated by the lowest technique cap that fully solves them.
- “No luck” means unique solution plus solvability by the rated technique set, without accepting a guessed solution as a deduction.
- Levels below maximum difficulty MUST be solvable without D8 search.
- **Maximum difficulty** is any level that requires `D8.3` or deeper (`D8.3+`). `D8.1` and `D8.2` are below maximum. The max label is a floor: a level needing `D8.4` or `D8.10` is still maximum.
- A unique level that cannot be solved by `D0–D7`, `D8.1`, or `D8.2` requires at least `D8.3` and is therefore maximum, even if the implementation cannot finish the deeper search within its budget.
- If a search hits a node/time cap before deciding, the result is `unknown`, not “multiple solutions” and not automatically a difficulty label.

The fast exhaustive search is an internal oracle. It is allowed for validation, pre-filtering, differential testing, and maximum-difficulty work. It is not player-facing and does not define the player's difficulty.

## 6. Player experience

### 6.1 Input

- A primary/secondary action model: the player can switch between **place pin** and **cross out**.
- Keyboard-only play is supported with a visible cursor and focus ring.
- Touch play uses the same primary/secondary mode switch; no hover-only interaction is required.
- Recommended keys: arrows move; Space/Enter primary action; `X`/Backspace secondary action; `M` or `1`/`2` switch mode; `U` undo; `R` restart; `H` hint; `Esc` menu. `Tab` always performs normal focus navigation. Bindings may change, but the keyboard path must remain complete.

### 6.2 Core player features

- Undo and redo.
- Restart.
- Optional auto-apply: apply every solver rule up to a selected tier after each move (and immediately when the tier is selected). Per-tap moves apply auto immediately; a drag paints cells without per-cell auto and runs auto once at stroke end. Drag strokes only fill empty cells and do not overwrite existing pins or crosses. The player’s move/stroke and all auto-applied deductions form a single undo step.
- Conflict highlighting for duplicate row/column/color pins and touching pins. The player may make a conflicting placement, but it is visibly marked and cannot win.
- Hint button that asks the human-technique solver for the next human-style step, with cell highlighting and a short explanation. Hints do not use the exhaustive oracle at lower difficulties. At maximum difficulty, a hint may show a trial step and must label it as such.
- Rules/help screen.
- Save and resume of the current board state (manual bundle save/load plus automatic localStorage resume; Android uses system file pickers/share).
- Level loading from a file, bundled example picker, or in-app generator. Command-line/folder loading is a development convenience.
- Solve celebration: a centre-out wave overlay that does not interrupt the board, survives later renders/taps, and is skipped under reduced-motion.

### 6.3 No gameplay bloat

Not included: timers as a core scoring mechanism, leaderboards, accounts, achievements, social sharing, daily streaks, story, animations that obscure the board, paid hints, or anything that changes the puzzle rules.

## 7. Accessibility

- Color is never the only carrier of region identity. Provide a colorblind mode with region labels (letters/numbers) and/or per-region motifs/patterns.
- The pin icon must be recognizable without color; use shape and contrast, not red alone.
- Keyboard navigation and screen-reader-friendly cell/region descriptions are required.
- Respect reduced-motion settings.
- Region boundaries should be visible independently of color.
- Touch targets must remain usable at supported sizes.
- The above features are implemented (motifs/labels, keyboard/touch input, focus styling, ARIA labels, reduced-motion handling). A formal real-device screen-reader/contrast/touch-target audit has not been performed and is deferred until an issue is reported; no compliance claim is made beyond the automated/manual checks documented in `TESTING.md` and `V1.1_FIXES.md`.

## 8. Technical direction

- Development stack: TypeScript with a pure, platform-independent core. The development UI may run in a desktop browser.
- Packaging: Tauri 2 wraps desktop and Android; the built frontend is bundled for offline play. See `../README.md` for build and signing steps.
- The core MUST NOT depend on the DOM, Tauri, or any storage API.
- Solver and generator work may run in a Web Worker so the UI stays responsive.
- The level format is text-based and human-friendly; see `FORMAT.md`.
- The fast exhaustive search and the human-technique solver are separate modes of the same core engine, not separate rulesets.
- Official levels are validated before shipping; metadata in a level file is never trusted as a substitute for validation.

## 9. Non-goals

- Multiplayer.
- Accounts, cloud sync, leaderboards, social features.
- Daily challenges or streak systems.
- A story or campaign meta-game.
- A general-purpose level editor in the first release. Development tooling for level authoring is allowed.
- Supporting arbitrary grid shapes, hexagonal grids, or alternate rulesets in the official game.

## 10. Document map

| Document          | Contents                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| `RULES.md`        | Formal solver rules, tiers, contradictions, rating, maximum difficulty. |
| `FORMAT.md`       | Level and save formats, validation, translation guidance.               |
| `ARCHITECTURE.md` | Core/UI split, modules, solver modes, generator/worker architecture.    |
| `MILESTONES.md`   | Sub-milestones and acceptance criteria.                                 |
| `TESTING.md`      | Oracles, test strategy, and definitions of done.                        |
| `DECISIONS.md`    | Locked design decisions and open questions.                             |
| `RESEARCH.md`     | Generation research, measurements, and risks.                           |
| `../README.md`    | Project overview, status, development setup, packaging, and license.    |
| `HANDOVER.md`     | Current state, platform notes, and deferred work.                       |
| `V1.1_FIXES.md`   | Post-testing v1.1 fixes and verification results.                       |
| `FDROID.md`       | F-Droid packaging metadata/status (submission shelved).                 |
| `USER_SPEC_1.md`  | Archived original design notes.                                         |
