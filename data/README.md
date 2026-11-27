# Reference Images

`lvl_img_meow/` contains reference/test screenshots. They are **not** shipped game assets.

The image folder is git-ignored by default to avoid committing third-party assets. Keep it local unless redistribution rights are confirmed.

## Naming

- `N` = unsolved puzzle.
- `S` = solved puzzle.
- The number is a level ID in the source collection, not a grid size or difficulty label.
- A level may have both `N` and `S`, or only one.

Current inventory includes at least one 8×8 level and several 10×10 levels. The 10×10 levels are the primary stress test for the solver/generator.

## Use

- Translate levels to the `knotdoku-level` text format in `../FORMAT.md`.
- Use `N` images for the color grid.
- Use `S` images for the `pins` grid when available.
- Do not copy the source artwork or ship the screenshots.
- The source images use per-region motifs/patterns as well as colors; this is a useful reference for Knotdoku's colorblind mode.

## Translation checklist

1. Assign one letter per distinct color/pattern.
2. Write `size`.
3. Write `n` color rows of `n` characters.
4. Optionally write `n` pin rows of `*`/`.`.
5. Give the level an `id`, e.g. `meow-150`.
6. Validate with the exhaustive oracle before using it as a test fixture.
