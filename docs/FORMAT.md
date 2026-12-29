# Level and Save Formats

This document defines the human-friendly level format and the save-state format. The level format is easy to transcribe from screenshot references; local third-party screenshots under `data/` are reference-only and are not shipped.

## 1. Level format: `knotdoku-level` v1

### 1.1 File type

- Text, UTF-8, LF line endings.
- Suggested extension: `.kdoku`.
- Comments start with `#` and run to the end of the line.
- Blank lines are ignored.
- Grid lines may contain spaces or tabs for readability; the parser strips them.

### 1.2 Header

| Key       | Required | Meaning                                         |
| --------- | -------- | ----------------------------------------------- |
| `format`  | yes      | Exactly `knotdoku-level`.                       |
| `version` | yes      | Exactly `1` for this format.                    |
| `id`      | no       | Stable level identifier, e.g. `knot-0150`.      |
| `size`    | yes      | Integer `n`; the board is `n × n`.              |
| `regions` | no       | `connected4` (default) or `any` (experimental). |

`regions connected4` is the default: each color's cells must form one orthogonally (edge) connected component. `regions any` removes the connectivity requirement; the core rules still apply.

### 1.3 `colors` section

Required. Followed by exactly `n` lines, each containing exactly `n` color characters.

- A color character is a single character from `0-9` or `A-Z`; lowercase `a-z` is accepted and normalized to uppercase.
- Each distinct character is one color.
- The parser maps colors by first occurrence; the visual palette is not stored in the level.
- Exactly `n` distinct colors must appear.
- Every color must appear at least once.
- A color may be a single cell. There is no equal-size requirement.

This gives up to 36 distinct colors in the text format (`0-9`, `A-Z`; case-insensitive). That is far beyond the supported game sizes. If a future experimental level needs more than 36 colors, a JSON level variant can be added later; this is a text-format limit, not a game-rule limit.

### 1.4 `pins` section (optional)

Followed by exactly `n` lines, each containing exactly `n` characters:

- `*` — a pin;
- `.` — no pin.

If present, `pins` is the **solution**, not givens. The game must never display these pins as pre-filled cells.

If present, the pins must:

- number exactly `n`;
- contain exactly one pin per row, column, and color;
- contain no two pins that are orthogonally or diagonally adjacent;
- use cells whose colors are consistent with the color grid.

If omitted, the solver must find the solution. Official levels must still be unique.

### 1.5 Example

This is a real 5×5 example, also stored as `levels/example-5.kdoku`. It demonstrates a single-cell color (`B`) and a unique solution.

```text
# knotdoku level
format knotdoku-level
version 1
id knot-example-5
size 5
regions connected4

colors
AAAAA
DDBCC
DCCCC
DDDDD
EEEEE

pins
*....
..*..
....*
.*...
...*.
```

The example has `n = 5`, five colors, and five pins. The single-cell `B` color is valid; colors do not need equal size.

### 1.6 Validation

A level validator MUST check:

1. Header fields are present and valid.
2. `size` is an integer.
3. The colors grid has exactly `n` rows of exactly `n` color characters.
4. Exactly `n` distinct colors occur; every color occurs at least once.
5. If `regions connected4`, every color is one 4-connected component.
6. If `pins` is present: shape, count, one-per-unit, adjacency, color consistency.
7. Official levels: `n ≥ 5`.
8. Official levels: exactly one solution.
9. If `pins` is present, it is the unique solution.
10. The level has a valid, reproducible rating (official levels).

`n = 1` is trivial and not an official level. `n = 2` and `n = 3` have no solutions. `n = 4` is solvable but not official; the engine may accept it for tests. Official sizes are `5 ≤ n`. There is no hard maximum; `11+` is experimental and should warn about generation/solve time.

## 2. Save-state format: `knotdoku-save` v1

Save files are JSON and are not intended for hand editing. They are separate from level files. `version` must be `1`; unsupported versions are rejected with a clear error and are never migrated.

```json
{
  "format": "knotdoku-save",
  "version": 1,
  "levelId": "knot-example-5",
  "levelHash": "487ad11c",
  "size": 5,
  "cells": ["*....", "..*..", "....*", ".*...", "...*."],
  "selected": { "row": 0, "column": 0 },
  "mode": "place",
  "elapsedMs": 0
}
```

- `cells`: `n` strings of `n` characters:
  - `.` = unknown;
  - `*` = pin;
  - `x` = crossed out.
- `levelHash`: stable 32-bit FNV-1a checksum (8 lowercase hex digits) of the normalized color matrix, canonicalizing color IDs by first row-major occurrence; if it does not match, the save is invalid for that level and must not be loaded.
- `selected`: optional cursor position.
- `mode`: `place` or `cross`.
- `elapsedMs`: optional; not required and not a scoring mechanism.
- Undo/redo history is not persisted. Only the current board state is saved.
- Saves must be validated; invalid cell characters, wrong dimensions, mismatched level id/size/hash, or unsupported versions are rejected with a clear message. In-progress saves may contain conflicting pins; they are restored with conflict highlighting.

### 2.1 Save bundles

The UI saves and autosaves a wrapper around a level and its save:

```json
{
  "format": "knotdoku-bundle",
  "version": 1,
  "level": "<knotdoku-level text>",
  "save": { "format": "knotdoku-save", "version": 1, "...": "..." },
  "name": "Example 5×5"
}
```

`version` must be `1`. Invalid bundles, missing levels, and unsupported save or bundle versions are rejected with an error; saves are not migrated. Automatic localStorage autosaves may also include a `savedAt` timestamp, which is informational only.

## 3. Level packs (deferred)

No precomputed/bundled level pack is shipped. The app bundles only `levels/example-5.kdoku`, generates levels in-app, and saves/reloads individual `.kdoku` levels and bundles. A future manifest may list self-generated level files, ids, sizes, ratings, and checksums; that pack format is deferred.

## 4. Translating screenshot references

For each reference image:

1. Choose one letter per distinct color/pattern. The exact palette does not matter; only the partition matters.
2. Transcribe the `N` (unsolved) image into `colors`.
3. If an `S` (solved) image exists, transcribe the pin positions into `pins` with `*` and `.`.
4. Give the level an `id`, e.g. `knot-0150`.
5. Validate with the level validator and the exhaustive oracle.

Local reference screenshots under `data/` are not shipped and are not part of the app or source archive. Do not ship third-party level assets; the earlier translated third-party corpus was removed in v1.1.0, and self-made/generated levels are the current test/bundled basis.

## 5. Error handling

The loader must fail closed:

- malformed header or grid: reject with the line number and reason;
- wrong number of colors: reject;
- invalid pins: reject;
- duplicate ids in a pack: reject or require explicit disambiguation;
- oversized or unreadable files: reject gracefully;
- no parser `eval`, no dynamic code execution.

## 6. Related documents

- `SPEC.md` — game rules and official-level requirements.
- `RULES.md` — solver and rating definitions.
- `DECISIONS.md` — locked format decisions.
