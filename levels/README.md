# Levels

Translated and bundled `.kdoku` levels live here.

See [`../FORMAT.md`](../FORMAT.md) for the `knotdoku-level` v1 format.

Guidelines:

- One level per file.
- Use a stable `id`, e.g. `meow-150` or `knot-0001`.
- Include `pins` when a validated solution is available.
- Validate every official level with the exhaustive oracle; it must be unique.
- Do not ship third-party level assets without permission. The Meowdoku screenshots in `../data/lvl_img_meow/` are reference/test material only.
- For now, levels are loaded from files or a dev picker. A packaged level manifest is planned but not part of v1.

## Known-invalid fixture

`meow7.kdoku` is intentionally kept as a **multi-solution test fixture** (the original translation error). It is not bundled and must not be treated as an official level. `meow7correct.kdoku` is the corrected, unique version and is the one bundled in the UI. The corpus test asserts that the old file reports `multiple`.

## GUI editor

For translating reference images, run:

```bash
python3 scripts/level_editor.py
```

The editor is Tkinter-only (no third-party packages). Paint colors, place solution pins, uncheck "Include pins" for color-only levels, and save as `.kdoku`. Keyboard: arrows move the cursor, Space paints the current cell, holding Space while moving with arrows paints a stroke, Enter toggles a pin, Tab / Shift+Tab cycle the active color, `V` runs basic validation, and `U` runs the uniqueness oracle. It performs basic shape/color/pin/connectivity checks; uniqueness uses the project's Node oracle and requires `npm install`.

The same oracle can be run from the CLI:

```bash
npm run validate:level -- levels/your-level.kdoku
```

## Render previews

Render a single level or a folder of levels to PNG (no third-party Python packages):

```bash
python3 scripts/render_level.py levels/example-5.kdoku /tmp/example.png
python3 scripts/render_level.py levels/ /tmp/level-previews/
```

Folder mode renders every direct `.kdoku` file to `<name>.png`.
