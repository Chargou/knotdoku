# Levels

Bundled `.kdoku` levels live here. See [`../docs/FORMAT.md`](../docs/FORMAT.md) for the
`knotdoku-level` v1 format.

Current bundled content:

- `example-5.kdoku` — the small 5×5 example used by the app and tests.

Guidelines:

- One level per file.
- Use a stable `id`, e.g. `knot-example-5` or `knot-0001`.
- Include `pins` when a validated solution is available.
- Validate every official level with the exhaustive oracle; it must be unique.
- Generated, freely licensed levels can be added here as a bundled pack later;
  do not ship third-party level assets without permission.

Generated research/test fixtures live in `tests/fixtures/` and
`analysis/generated-hard/`.

## Validate a level

```bash
npm run validate:level -- levels/example-5.kdoku
```

## Render previews

Render a single level or a folder of levels to PNG (no third-party Python
packages):

```bash
python3 scripts/render_level.py levels/example-5.kdoku /tmp/example.png
python3 scripts/render_level.py levels/ /tmp/level-previews/
```
