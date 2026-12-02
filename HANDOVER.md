# Handover

**Date:** 2026-12-02  
**Branch:** `main` (local; no push performed)

## Current state

- M1a core is implemented: model, level/save parsers, validation, conflict/win checks, exhaustive uniqueness oracle, validator CLI.
- M1c is done: device-aware help, settings, manual save/load, automatic localStorage resume, colorblind motifs + region labels, wrong-pin checking, and crossings-only auto-apply.
- M2a/M2b/M2c are done: human solver D0–D8, hints, rating, maximum classification.
- M1b real UI is implemented: dark mobile-first shell modeled on the Puzzles app, board with pin/cross switch and D-pad, keyboard/tap/long-press/swipe input, hint previews with contradiction ghosts, conflicts, win state, game menu, new-game presets, settings, help, load/save/share, and worker-based level generation.
- M3a/M3b are in progress: D6 targeting is reliable, D7 corpora exist at 11×11/12×12, parallel seed search is available, and the UI generates in a worker with progress/cancel. Production packs and continue-after-cancel remain.
- Maximum D8.3+ has never appeared in generated samples; it remains an open constructive problem. D7 is the practical generated ceiling.
- `scripts/level_editor.py` is a Tkinter level editor for translating reference screenshots.
- `scripts/render_level.py` renders a level or a folder of levels to PNG previews.
- Unit/UI tests: 110 passing.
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

## Bundled and research levels

Bundled levels live in `levels/`; saved generated/research samples live in `analysis/generated-hard/`. Both are kept. Reference screenshots live in `data/ui-reference/` and `data/lvl_img_meow/` and are git-ignored.

## Reference images

`data/lvl_img_meow/` and `data/ui-reference/` are git-ignored as third-party reference material. They should not be shipped.

## Likely next steps

- M3b: production packs, continue-after-cancel, cancellation/failure contract tests.
- M4: PC packaging first; phone verification and packaging after the PC version is satisfactory.
- Optional: exact-tier replay and game ID/link sharing.

## Useful docs

- `SPEC.md` — rules and product requirements.
- `RULES.md` — solver rules and maximum-difficulty definition.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — current progress and next slices.
- `TESTING.md` — oracle/test strategy.
- `ARCHITECTURE.md` — core/UI/generator boundaries.
