# Changelog

All notable changes to Knotdoku are documented here. Release builds read the
section matching the pushed version tag; `release.json` controls whether that
GitHub Release is marked as a pre-release.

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
