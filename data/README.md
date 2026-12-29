# Local Reference Images

`lvl_img_meow/` and `ui-reference/` contain local reference/test screenshots
only. They are **not** shipped game assets, are git-ignored, and are not part of
the application or source archive. Keep them local unless redistribution rights
are confirmed.

The earlier translated Meowdoku corpus derived from `lvl_img_meow/` was removed
from the project in v1.1.0 for asset licensing. Current bundled content is
`levels/example-5.kdoku`; test fixtures are self-generated under
`tests/fixtures/`.

## Naming

- `N` = unsolved puzzle.
- `S` = solved puzzle.
- The number is a level ID in the source collection, not a grid size or
  difficulty label.
- A level may have both an `N` and an `S` image, or only one.

## Reference use

- Translate manually to the `knotdoku-level` text format in `../docs/FORMAT.md` only
  for local reference/calibration, not for shipped third-party level assets.
- Use `N` images for the color grid.
- Use `S` images for the `pins` grid when available.
- Do not copy the source artwork or ship the screenshots.
- The source images use per-region motifs/patterns as well as colors; this is a
  useful reference for Knotdoku's colorblind mode.

## Translation checklist (local reference only)

1. Assign one letter per distinct color/pattern.
2. Write `size`.
3. Write `n` color rows of `n` characters.
4. Optionally write `n` pin rows of `*`/`.`.
5. Give the level an `id`, e.g. `knot-0150`.
6. Validate with the exhaustive oracle before using it as a local test fixture.
