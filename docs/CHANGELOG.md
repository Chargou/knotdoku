# Changelog

All notable changes to Knotdoku are documented here. Release builds read the
section matching the pushed version tag; `release.json` controls whether that
GitHub Release is marked as a pre-release.

## [1.2.0] - 2026-12-29

### Added

- Main menu with **The 100**, **Level Packs**, and **Generated**, a **Resume**
  card when an autosave exists, and history-aware Back navigation.
- Bundled self-generated `*.kdokupack` packs: The 100 (ordered 100-level
  progression ending in 13×13 D7 #99 and 14×14 D7 #100), Tricky 8–12 (1,000
  exact D3–D4 levels), Hard & Expert 9–14 (250 exact D6 and 83 exact D7), and
  Outliers (fresh 15×15 D6 and 16×16 D5). All 1,435 levels are verified unique
  and 4-connected, with no third-party level assets.
- Level Packs browser with filtered level grids (difficulty, size, show
  completed; completed hidden by default), persistent completion tracking,
  lazy region mini-map previews, solved-state Next/Random actions, in-app pack
  import/removal (IndexedDB with localStorage fallback), and state-only Load
  for pack levels (matching size and color layout required).
- `knotdoku-pack` v1 JSON format and resumable offline pack generation,
  calibration, curation, D8+ research preservation, and reporting tooling
  (`docs/PACK_TOOLING.md`, `analysis/PACKS_2026.md`).
- Drag-to-erase: dragging from a cell carrying the current mark erases that
  mark type along the path as a single undo step without touching other marks.

### Changed

- Generation consistency pass: weighted composite work accounting/budgets,
  four logical seed-mode streams multiplexed across available hardware workers
  with a limited-hardware failsafe, deterministic explicit-seed early finish,
  and solver/oracle hot-path and workspace optimizations.
- Pack levels hide generator-only controls; Show solution does not count as
  completing a level; autosave Resume preserves pack/generated origin context.
- Help and documentation updated for main menu, packs, pack-level state
  loading, thumbnails, solved actions, and drag paint/erase.

### Fixed

- Limited-hardware random generation still schedules all four logical streams
  on fewer physical workers.
- Pack-level saved-state loading rejects mismatched sizes/color layouts and
  never replaces pack metadata.
- Solved pack actions hide again when a board becomes unsolved; imported pack
  import/remove errors are reported clearly and removal clears completion
  records.

## [1.1.1] - 2026-12-29

### Added

- Installable offline PWA for GitHub Pages (including iOS Safari Add to Home
  Screen support) with a Download menu for desktop/Android release builds.
- Automated GitHub Release workflows with permanent platform assets, SHA-256
  checksums, and curated release notes.
- Download sheet platform detection with a “More platforms” choice and a clear
  iOS web-app note.

### Changed

- Requested level generation now continues until a level is found or the user
  cancels; removed the arbitrary overall timeout and fixed explicit-seed round
  cap.
- Custom generation sizes accept any whole number of at least 5 (11+ remains
  experimental), with validation errors shown inline in the New game form.
- Imported levels validate provided pins but remain allowed as unverified
  heuristic/experimental levels; ratings and solutions are computed off the UI
  thread.
- Keyboard navigation lets Tab move focus normally, while M and 1/2 switch
  between placing pins and crossing out.
- Desktop saves use a dialog-scoped Rust command and the Tauri app has a
  restrictive content security policy.
- Android file reads are bounded before allocation, the bridge is restricted
  to the bundled app origin, and local release builds require signing unless
  the unsigned path is explicit.

### Fixed

- Drag strokes no longer overwrite existing pins or crosses.
- Save bundles now enforce `levelHash`; conflicting in-progress boards remain
  valid.
- Explicit-seed cancel/continue re-runs the interrupted round deterministically.
- Level serialization supports all 36 case-insensitive colors and rejects
  out-of-range IDs instead of writing `?`.
- Difficulty bounds are enforced (Easy D0–D2, Tricky D3–D4, Hard D5–D6, Expert
  D7+ including D8.1/D8.2/Max).
- Wrong-pin checks and Show solution no longer block the UI thread.
- Synthetic-click suppression after pointer gestures expires instead of
  swallowing later keyboard/assistive activations.

## [1.1.0] - 2026-12-16

### Added

- Initial public release with Tauri desktop/Android packaging, D0–D8 solver,
  hints, auto-apply, worker-backed generation, save/share, colorblind mode,
  and the deterministic v1.1 generation scheduler.
