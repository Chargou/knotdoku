# Knotdoku

Knotdoku is a minimalist deduction puzzle: place one pin in every row, column, and colored region, with no two pins touching orthogonally or diagonally.

This repository contains a playable test UI, a D0–D8 human solver with hints/rating, the translated level corpus, and a row-band generator research prototype.

## Documentation

| Document                             | Contents                                                              |
| ------------------------------------ | --------------------------------------------------------------------- |
| [`SPEC.md`](SPEC.md)                 | Game rules, official-level requirements, UX/accessibility principles. |
| [`MILESTONES.md`](MILESTONES.md)     | Sub-milestones and acceptance criteria.                               |
| [`RULES.md`](RULES.md)               | Formal solver rules, tiers, rating, maximum difficulty.               |
| [`FORMAT.md`](FORMAT.md)             | Human-friendly level format and save-state format.                    |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Core/UI split, solver modes, generator architecture, dev stack.       |
| [`TESTING.md`](TESTING.md)           | Oracles, differential tests, generator tests, CI.                     |
| [`DECISIONS.md`](DECISIONS.md)       | Locked decisions and open questions.                                  |
| [`RESEARCH.md`](RESEARCH.md)         | Generation experiments and risks.                                     |
| [`LEVEL_STATS.md`](LEVEL_STATS.md)   | Color-size/shape statistics for the current corpus.                   |
| [`HANDOVER.md`](HANDOVER.md)         | Fork handover notes and current state.                                |
| [`USER_SPEC_1.md`](USER_SPEC_1.md)   | Archived original design notes.                                       |

## Status

- Specification: drafted.
- Dev scaffold: TypeScript + Vite + Vitest + ESLint/Prettier.
- M1a core: model, level/save parsers, validation, conflict/win checks, exhaustive oracle, validator CLI — done.
- M1b test UI: board, pin/cross, mode switch, keyboard, undo/redo/restart, file loader, conflicts, win, hint button — done.
- Human solver: D0–D7, including 2/3/4+-line cluster tiers, blind/forced/deep contradictions, `Step` output, and hint API — done.
- Auto-apply selector: D0–D7, grouped undo for the move plus auto deductions — implemented.
- Translated Meowdoku corpus: 8×8, 9×9, 10×10, and 11×11 levels bundled; one known multi-solution fixture kept for solver tests.
- M1c polish (help screen, save/resume, colorblind patterns): not started.
- M2c: D8 bounded search, rating, and maximum-difficulty classification — done.
- M3a generator prototype: connected-growth + targeted DFS repair generates unique 5×5–11×11 levels (12×12 sometimes); rating-targeted annealing reaches D6 in ~1.1–1.4 s at n=11. A saved hard-level research sample is in `analysis/generated-hard/`.
- Reference images: `data/lvl_img_meow/` (local, git-ignored, not shipped assets).

## Development

Requires Node.js 20+ (the scaffold was created with Node 26).

```bash
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run test       # Vitest
npm run typecheck
npm run lint
npm run format
npm run validate:level -- levels/example-5.kdoku
npm run generate:level -- 8 2 10 /tmp/generated-8.kdoku connected
npm run generate:level -- 11 4 5 /tmp/generated-11.kdoku targeted
npm run generate:level -- 11 1 20 /tmp/generated-11-wavy.kdoku targeted wavy extreme
npm run stats:random -- 8 uniform 5000 309
npm run stats:corpus
npm run collect:hard -- 11 4 4 analysis/generated-hard 20
npm run stats:shape
```

The playable test UI, core validation/oracle, D0–D8 solver, hints, rating, translated corpus, and row-band generator prototype are implemented. Remaining work is generator research, packaging, and accessibility polish; see `MILESTONES.md`.

## Level editor

A small Tkinter editor is available for translating reference images into `.kdoku` files:

```bash
python3 scripts/level_editor.py
```

It needs no third-party Python packages. It supports color painting, pin placement, optional pins export, undo/redo, basic validation, and opening reference images in the system image viewer. Keyboard: arrows move the cursor, Space paints, holding Space while moving paints a stroke, Enter toggles a pin, Tab / Shift+Tab cycle the active color, `V` runs basic validation, and `U` runs the uniqueness oracle (via the project's Node toolchain).

## Level previews

Render one level or a whole folder to PNG (standard library only):

```bash
python3 scripts/render_level.py levels/example-5.kdoku /tmp/example.png
python3 scripts/render_level.py levels/ /tmp/level-previews/
```

For a folder, every direct `.kdoku` file is rendered to `<name>.png`. The renderer draws region colors, region borders, and solution pins.

## Repository layout

```text
SPEC.md                 game specification
MILESTONES.md           milestones
RULES.md                solver rules
FORMAT.md               level/save formats
ARCHITECTURE.md         core/UI/generator architecture
TESTING.md              test strategy
DECISIONS.md            design decisions
RESEARCH.md             generation research
LEVEL_STATS.md          corpus shape/size statistics
analysis/generated-hard/ saved hard-level research samples (including 18 D6 11x11)
USER_SPEC_1.md          archived original spec
data/lvl_img_meow/      reference screenshots (not shipped)
levels/                 translated/bundled .kdoku levels
src/                    core (parser/validator/oracle) + vanilla test UI
scripts/                dev tools (level validator)
tests/                  core and UI tests
```

## Working principles

- Pure core; thin UI.
- Unique solutions for official levels.
- Honest difficulty ratings; maximum = requires D8.3+.
- No guessing below maximum difficulty.
- Offline-first; no accounts, leaderboards, or social features.
- Accessibility is part of the design, not a late skin.
