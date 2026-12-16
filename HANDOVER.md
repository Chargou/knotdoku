# Handover

**Date:** 2026-12-15
**Branch:** `main` (local; no push performed)

## Current state

- M1a core is implemented: model, level/save parsers, validation, conflict/win checks, exhaustive uniqueness oracle, validator CLI.
- M1c is done: device-aware help, settings, manual save/load, automatic localStorage resume, colorblind motifs + region labels, wrong-pin checking, and crossings-only auto-apply.
- M2a/M2b/M2c are done: human solver D0–D8, hints, rating, maximum classification.
- M1b real UI is implemented: dark mobile-first shell modeled on the Puzzles app, board with pin/cross switch and D-pad, keyboard/tap/long-press/drag-paint input, hint previews with contradiction ghosts, conflicts, win state, game menu, new-game presets, settings, help, load/save/share, and worker-based level generation.
- v1.1 fixes are implemented (see `V1.1_FIXES.md`): incremental cell updates and stroke auto batching, solve-wave overlay outside the re-rendered DOM, deterministic seed mixer + work budgets, hedged random generation, and a deterministic explicit-seed portfolio. Explicit seed mappings changed once with the mixer fix.
- Version is `1.1.0` (`versionCode` `1001000`). Project license is `GPL-3.0-or-later` with a root `LICENSE`.
- F-Droid packaging prep is in `FDROID.md`, `fdroid/com.chargou.knotdoku.yml`, and `fastlane/metadata/android/en-US/`. Official F-Droid submission is shelved until roughly 2027-05-27 under the 6-month active-development rule (unless a proven-users exception is accepted). The translated Meowdoku levels were removed and core tests now use generated fixtures in `tests/fixtures/`.
- M3a/M3b are in progress: D6 targeting is reliable, D7 corpora exist at 11×11/12×12, parallel seed search is available, and the UI generates in a worker with progress/cancel, and a cancelled generation can be continued from the new-game sheet (the seed sweep resumes at the next attempt). Production packs and contract tests remain.
- Maximum D8.3+ has never appeared in generated samples; it remains an open constructive problem. D7 is the practical generated ceiling.
- `scripts/level_editor.py` is a Tkinter level editor for translating reference screenshots.
- `scripts/render_level.py` renders a level or a folder of levels to PNG previews.
- Unit/UI tests: 123 passing (v1.1.0).
- `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `npm run format:check` pass.

## Tauri / Android

- Tauri 2 shell in `src-tauri/`; desktop window 520×900.
- Android package `com.chargou.knotdoku` (debug suffix `.debug`), minSdk 24.
- Custom app icon (board plus angled drawing pin) generated for desktop, Android, and iOS.
- Generated Android project: `src-tauri/gen/android/`.
- Toolchain used: Rust stable 1.100, Android SDK 37.0, Build-Tools 37.0.0, NDK 28.2.13676358, Java 21.
- `npm run android:init` once, then `npm run android:dev` or `npm run android:build:debug`.
- Verified on an API 34 x86_64 emulator (720p and 1080p AVDs): board input, menus, settings,
  colorblind motifs/letters, and autosave/resume across a force-stop. ARM64 and x86_64 debug
  APKs build; with `CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_DEV_STRIP=debuginfo`
  they are about 29 MB (the default debug build is roughly 140 MB).
- `MainActivity` pads the WebView content view by system-bar insets because Android WebView
  only exposes `env(safe-area-inset-top)`, not the navigation bar.
- Touch input: tap applies the selected tool, long-press applies the other one, and dragging
  paints with the selected tool. A whole drag is one undo step. The D-pad still moves the
  cursor; swiping no longer moves it.
- Native bridge in `MainActivity`: Save uses `ACTION_CREATE_DOCUMENT`, Load uses
  `ACTION_OPEN_DOCUMENT`, and Share uses an `ACTION_SEND` chooser. JS calls
  `window.KnotdokuNative` and receives `knotdokuNativeSaveResult` / `knotdokuNativeOpenResult`
  callbacks. Clipboard save/paste remains as a fallback. Verified end-to-end on the API 34
  emulator (saved a bundle to Downloads and loaded it back; share sheet opens).
- System back is intercepted: it closes an open sheet, and exits only from the board
  (`window.knotdokuBackPressed`). Verified on the emulator.
- Release signing is wired through the git-ignored `src-tauri/gen/android/keystore.properties`;
  the upload key itself is not in the repository. Bump `version` and
  `bundle.android.versionCode` in `tauri.conf.json` per release (1.1.0 → 1001000).
- Desktop Linux: with the WebKitGTK dev packages installed, `npm run tauri:build`
  produces deb/rpm/AppImage/pacman bundles and the release binary launches under
  WSLg. Desktop Save uses `tauri-plugin-dialog` plus a `write_text_file` command;
  Load uses the web file input. Automated UI interaction under WSLg was not
  possible, so a manual desktop Save smoke test is still pending.
- Windows/macOS desktop bundles are untested.
- `npm run build:all` (`scripts/build-all.sh` + `scripts/build-windows.ps1`) builds
  Linux, Windows, and Android and copies versioned artifacts into `artifacts/`.
- WSL emulator warning: a windowed/oversized emulator froze this host once. Use a headless
  run under a memory cap (`systemd-run --user --scope -p MemoryMax=3G -p MemoryHigh=2G
emulator ... -no-window -cores 2 -memory 1536`) with Gradle stopped, as documented in
  the sibling `knotasks` project.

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

Bundled levels live in `levels/` (`example-5.kdoku`); generated test fixtures live in `tests/fixtures/`; saved generated/research samples live in `analysis/generated-hard/`. The translated Meowdoku corpus was removed in v1.1.0 for F-Droid/asset licensing. Reference screenshots live in `data/ui-reference/` and `data/lvl_img_meow/` and are git-ignored.

## Reference images

`data/lvl_img_meow/` and `data/ui-reference/` are git-ignored as third-party reference material. They should not be shipped.

## Likely next steps

- Push v1.1.0 and tag. F-Droid submission is shelved for now (see `FDROID.md`); keep the repo active and revisit around 2027-05-27.
- M3b: production/optional generated level packs and cancellation/failure contract tests.
- M4: desktop packaging on a machine with Tauri system deps, release signing; accessibility smoke test is deferred until an issue is reported.
- Optional: exact-tier replay and game ID/link sharing.

## Useful docs

- `SPEC.md` — rules and product requirements.
- `RULES.md` — solver rules and maximum-difficulty definition.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — current progress and next slices.
- `TESTING.md` — oracle/test strategy.
- `ARCHITECTURE.md` — core/UI/generator boundaries.
