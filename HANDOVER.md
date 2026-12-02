# Handover

**Date:** 2026-11-27  
**Branch:** `main` (local; no push performed)

## Current state

- M1a core is implemented: model, level/save parsers, validation, conflict/win checks, exhaustive uniqueness oracle, validator CLI.
- M1b real UI is implemented: dark mobile-first shell modeled on the Puzzles app, board with pin/cross switch and D-pad, keyboard/tap/long-press/swipe input, hint previews with contradiction ghosts, conflicts, win state, game menu, new-game presets, settings, help, load/save/share, and worker-based level generation.
- `scripts/level_editor.py` is a Tkinter level editor for translating reference screenshots.
- `scripts/render_level.py` renders a level or a folder of levels to PNG previews.
- Unit/UI tests: 108 passing.
- `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `npm run format:check` pass.

## Level editor

```bash
python3 scripts/level_editor.py
```

- Tkinter only; no extra Python packages.
- Keyboard: arrows move the cursor; Space paints (hold Space while moving to paint a stroke); Enter toggles a pin; Tab/Shift+Tab cycle colors; `V` runs basic validation; `U` runs the uniqueness oracle.
- The uniqueness check writes a temporary colors-only `.kdoku` file and runs `npm run validate:level -- <temp>`. It needs `npm install` / Node.
- Saves `.kdoku` with optional `pins`.
- Basic validation covers colors, pin structure, touching pins, and 4-connectivity. It does **not** replace the uniqueness oracle.

## Untracked translated levels

The working tree currently has untracked `levels/meow*.kdoku` files created during translation. They belong to the user/original work; do not delete or overwrite them.

Recommended from the main thread:

1. Inspect `git status`.
2. Validate each level:
   ```bash
   npm run validate:level -- levels/<file>.kdoku
   ```
3. Commit the levels when ready.

## Reference images

`data/lvl_img_meow/` is git-ignored as third-party reference material. It should not be shipped.

## Likely next steps

- M1c: help/rules polish, save/resume, colorblind labels/patterns.
- M2a: D0–D3 human solver with structured `Step` output and hints.
- Then rating and generator research.

## Useful docs

- `SPEC.md` — rules and product requirements.
- `RULES.md` — solver rules and maximum-difficulty definition.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — current progress and next slices.
- `TESTING.md` — oracle/test strategy.
- `ARCHITECTURE.md` — core/UI/generator boundaries.
