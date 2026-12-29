# Handover

**Date:** 2026-12-29
**Branch:** `main` (local; v1.2.0 release prep, packs/main menu, PWA/GitHub Pages, and release automation)

## Current state

- **Version:** `1.2.0` (`versionCode` `1002000`); GitHub Release `v1.2.0` is prepared as a stable release according to `release.json` (`prerelease: false`). `v1.1.1` was published as a pre-release; `v1.1.0` remains the previous stable release. GitHub Pages PWA is deployed at https://chargou.github.io/knotdoku/; iPhone standalone verification is still pending.
- **License:** GPL-3.0-or-later (`LICENSE`, Cargo/npm metadata, Fastlane/F-Droid metadata).
- **Core:** model, level/save parsers, validation, conflict/win checks, exhaustive oracle, validator CLI — done. Save bundles enforce levelHash; in-progress conflicting boards are allowed. Imported levels validate provided pins and run rating/solution analysis off the UI thread.
- **Human solver:** D0–D8, hints with contradiction ghosts, rating and maximum classification — done.
- **UI:** dark mobile-first shell, main menu (The 100 / Level Packs / Generated), bundling and in-app import of `*.kdokupack` packs, lazy mini-map level previews, filtered level grids with hidden-by-default completed levels and completion tracking, solved Next/Random actions for pack levels, pack-level saved-state loading, board with pin/cross switch, D-pad, keyboard/tap/long-press/drag-paint-and-erase input, incremental cell updates, auto-apply D0–D7 with grouped undo, conflicts, solve celebration overlay, game menu, new-game presets, settings (crossings-only auto-apply, off-by-default wrong-pin checking, colorblind motifs + region labels), device-aware help, save/load/share, autosave with Resume, and worker-backed generation — done.
- **v1.1 fixes:** incremental rendering for taps/strokes, auto-apply once at drag end, solve-wave overlay outside the re-rendered DOM, deterministic seed mixer + work budgets, hedged random workers, and deterministic explicit-seed portfolio. Explicit seed mappings changed once with the mixer fix. Details and verification notes are in `V1.1_FIXES.md`.
- **Generation/UI:** custom sizes ≥5 are selectable with Easy/Tricky/Hard/Expert labels (Expert = D7 and above, including D8.1/D8.2/Max); 11+ is experimental. Progress, cancel, and continue resume the worker streams (explicit seeds re-run the in-flight round deterministically). Requested generation continues until found or cancelled (no overall timeout). D6 is practical through n=13–14, D7 corpora exist at 11×11/12×12, and D8.3+ has never appeared in generated samples (open constructive problem). Saved research samples live in `analysis/generated-hard/`.
- **Post-review fixes:** difficulty-range filter (Expert = D7+), save levelHash validation, deterministic explicit-seed cancel/continue, full 36-color serializer, off-thread rating/solution analysis, keyboard Tab navigation with M/1/2 mode switching, async wrong-pin checks, dialog-scoped desktop save + CSP, Android bounded file reads/bridge guards, removal of automatic generation timeouts/round caps, uncapped custom sizes (minimum 5) with inline validation errors, and visible experimental-size warnings.
- **Generation consistency pass:** solver actually accounted in deterministic work budgets (weighted analysis/propagation/D8/cluster work plus `workBreakdown`), 4-logical-stream random portfolio (rotated across fewer physical workers when hardware concurrency is lower) with difficulty-specific seed-mode strategies, deterministic lowest-index explicit streaming, solver hot-path optimizations (analysis allocation, applyStep cloning, cluster mask enumeration, D1.3 intersection, oracle bitmask traversal, removable-cell articulation cache, repair coverage scoring), and a consistency/shape benchmark (`npm run bench:generation`).
- **Web/PWA + release pipeline:** GitHub Pages workflow builds the offline PWA with generated `sw.js` precache and `manifest.webmanifest`; release workflow publishes permanent named assets + `SHA256SUMS.txt` to GitHub Releases using curated `CHANGELOG.md` notes and `release.json` prerelease flag; Download menu detects client platform with a More platforms list; build-all/platform builds are on demand, not automatic on every push. GitHub Pages and the v1.1.1 pre-release workflow ran successfully on 2026-12-29; v1.2.0 release metadata is prepared for tag `v1.2.0`.
- **Bundled levels:** `levels/example-5.kdoku` (5×5) remains for the generated-flow sample, and curated `levels/packs/` bundles ship by default: The 100 (ordered progression ending in 13×13 D7 and 14×14 D7), Tricky 8–12 (1,000), Hard & Expert 9–14 (250 D6 + 83 D7), and Outliers (15×15 D6 and 16×16 D5). Imported `*.kdokupack` packs live in IndexedDB with localStorage fallback. The translated Meowdoku corpus was removed in v1.1.0 for asset licensing; core tests use self-generated fixtures under `tests/fixtures/`. Local reference screenshot folders under `data/` (`lvl_img_meow/`, `ui-reference/`) remain local and git-ignored.
- **Tests:** 163 passing across 17 files. `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `npm run format:check` pass.
- **Scripts:** `scripts/level_editor.py` is a Tkinter editor for translating reference screenshots; `scripts/render_level.py` renders levels to PNG previews; generator/analysis CLIs are listed in `../README.md`.

## F-Droid packaging

- Prepared in `FDROID.md`, `fdroid/com.chargou.knotdoku.yml`, and `fastlane/metadata/android/en-US/` (short/full description, 512×512 icon, five 1080×1920 screenshots, `changelogs/1001000.txt`, `changelogs/1001001.txt`, and `changelogs/1002000.txt`).
- A local `fdroiddata` fork at `../../fdroiddata-knotdoku` has `metadata/com.chargou.knotdoku.yml` for 1.1.0 (pinned to release commit `366ea61`). No merge request has been opened.
- Submission is **shelved** (decision 2026-12-16): F-Droid requires at least 6 months of active public development (or a proven-users/other-app/event exception). First public commit is 2026-11-27, so eligibility is around 2027-05-27 without an exception. Keep the repo active until then.
- The F-Droid build recipe was simulated locally from a clean copy without keystore/generated Android files/Gradle wrapper jar and produced the expected unsigned ARM64 1.1.0 APK.

## Tauri / Android / Desktop

- Tauri 2 shell in `src-tauri/`; desktop window 520×900.
- Android package `com.chargou.knotdoku` (debug suffix `.debug`), minSdk 24.
- Custom app icon (board plus angled drawing pin) generated for desktop, Android, and iOS.
- Android project is committed at `src-tauri/gen/android/`; generated files are git-ignored and recreated by `tauri android build`.
- Toolchain used: Rust 1.100.1 (edition 2024, MSRV 1.92), Android SDK 37.0, Build-Tools 37.0.0, NDK 28.2.13676358, Java 21.
- Verified on an API 34 x86_64 emulator (720p and 1080p AVDs): board input, menus, settings, colorblind motifs/letters, autosave/resume across a force-stop, native Save/Load/Share, and system back.
- Physical-phone pass on v1.1.0: incremental rendering and drag/auto behavior felt better; solve animation worked; wrong-pin/progress timer updates refresh every second; generation max latency dropped substantially with median slightly longer (accepted).
- `MainActivity` pads the WebView content view by system-bar insets because Android WebView only exposes `env(safe-area-inset-top)`, not the navigation bar.
- Touch input: tap applies the selected tool, long-press applies the other one, and dragging paints with the selected tool; auto applies once at stroke end and the whole stroke + auto is one undo step. The D-pad moves the cursor.
- Native bridge in `MainActivity`: Save uses `ACTION_CREATE_DOCUMENT`, Load uses `ACTION_OPEN_DOCUMENT`, Share uses an `ACTION_SEND` chooser. JS calls `window.KnotdokuNative` and receives `knotdokuNativeSaveResult` / `knotdokuNativeOpenResult` callbacks. Clipboard save/paste remains as a fallback.
- System back is intercepted: it closes an open sheet, and exits only from the board (`window.knotdokuBackPressed`).
- Release signing uses the git-ignored `src-tauri/gen/android/keystore.properties` and an upload key kept outside the repository. A signed `artifacts/Knotdoku-1.1.0-arm64.apk` was built locally with the upload key; `artifacts/` is git-ignored.
- Desktop Linux: with WebKitGTK development packages installed, `npm run tauri:build` produces deb/rpm/AppImage/pacman bundles and the release binary launches under WSLg. Desktop Save uses a Rust command that opens the native save dialog and writes only the chosen path; Load uses the web file input.
- Windows MSI/NSIS builds are produced by `npm run build:all`/CI and the Windows binary launches; a manual desktop Save→Load smoke test and macOS support remain unverified.
- `npm run build:all` (`scripts/build-all.sh` + `scripts/build-windows.ps1`) builds Linux, Windows, and Android and copies versioned artifacts into `artifacts/`.
- WSL emulator warning: a windowed/oversized emulator froze the host once. Use a headless run under a memory cap (`systemd-run --user --scope -p MemoryMax=3G -p MemoryHigh=2G emulator ... -no-window -cores 2 -memory 1536`) with Gradle stopped.

## Documentation notes

- Project documentation lives in `docs/` (plus the root `../README.md` entry point); folder-local READMEs remain in `analysis/`, `data/`, `levels/`, and `tests/fixtures/`. All Markdown docs were reviewed and cleaned for v1.1.1 and updated for v1.2.0 (2026-12-29).
- Historical research notes in `LEVEL_STATS.md`, `RESEARCH.md`, and `analysis/HARD_LEVEL_ANALYSIS.md` refer to the removed translated corpus where measurements were made against it; they are marked historical. Current bundled content is `levels/example-5.kdoku` plus curated `levels/packs/` bundles (see `analysis/PACKS_2026.md`).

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

Bundled levels live in `levels/` (`example-5.kdoku`); generated test fixtures live in `tests/fixtures/`; saved generated/research samples live in `analysis/generated-hard/`. The translated Meowdoku corpus was removed in v1.1.0 for asset licensing. Local reference screenshots live in `data/ui-reference/` and `data/lvl_img_meow/` and are git-ignored; they are not shipped.

## Deferred / open work

- **F-Droid:** revisit around 2027-05-27 (or if a proven-users exception becomes justifiable); the prepared fork/metadata still target 1.1.0 and need refreshing to the current release/tag before submission.
- **Generated level packs:** deferred until a curated set of self-generated levels is collected; the earlier translated corpus is gone.
- **M3b tests:** cancellation/failure contract tests and broader error-reporting coverage.
- **Generator research:** sub-second n=11 D6 on phone, D7 at larger sizes, D8.3+ construction, work-budget/hedge calibration on phone, optional high-tier solver analysis reuse.
- **Desktop/platform:** manual Save→Load smoke test on Linux/Windows; macOS builds; update mechanism deferred to F-Droid (no self-updater planned).
- **PWA/iOS:** workflow deployed successfully; verify standalone Save/Share/storage behavior and Add to Home Screen behavior on an iPhone. F-Droid fork metadata remains prepared for 1.1.0 until its next update.
- **Accessibility:** real-device screen-reader/contrast/touch-target audit is deferred until an issue is reported; no proof of full accessibility compliance is claimed.

## Useful docs

- `../README.md` — project overview, development setup, and release/dev commands.
- `SPEC.md` — rules and product requirements.
- `RULES.md` — solver rules and maximum-difficulty definition.
- `FORMAT.md` — level/save formats.
- `MILESTONES.md` — progress and remaining slices.
- `TESTING.md` — oracle/test strategy and current coverage.
- `ARCHITECTURE.md` — core/UI/generator boundaries.
- `FDROID.md` — F-Droid packaging notes and shelving rationale.
