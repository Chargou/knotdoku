# Knotdoku

Knotdoku is a minimalist deduction puzzle: place one pin in every row, column, and colored region, with no two pins touching orthogonally or diagonally.

This repository contains the playable mobile-first UI, the D0–D8 human solver with hints/rating, the bundled example level, and the generator (connected growth, maze/sprawl/path seeds, targeted repair, rating-targeted local search).

## Documentation

| Document                                                                               | Contents                                                              |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [`docs/SPEC.md`](docs/SPEC.md)                                                         | Game rules, official-level requirements, UX/accessibility principles. |
| [`docs/MILESTONES.md`](docs/MILESTONES.md)                                             | Sub-milestones and acceptance criteria.                               |
| [`docs/RULES.md`](docs/RULES.md)                                                       | Formal solver rules, tiers, rating, maximum difficulty.               |
| [`docs/FORMAT.md`](docs/FORMAT.md)                                                     | Human-friendly level format and save-state format.                    |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                                         | Core/UI split, solver modes, generator architecture, dev stack.       |
| [`docs/PACK_TOOLING.md`](docs/PACK_TOOLING.md)                                         | Offline pack generation/curation workflow and calibration results.    |
| [`docs/TESTING.md`](docs/TESTING.md)                                                   | Oracles, differential tests, generator/UI tests, CI.                  |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                               | Design decisions and open questions.                                  |
| [`docs/RESEARCH.md`](docs/RESEARCH.md)                                                 | Generation experiments and risks.                                     |
| [`docs/LEVEL_STATS.md`](docs/LEVEL_STATS.md)                                           | Shape/size statistics for bundled levels.                             |
| [`analysis/HARD_LEVEL_ANALYSIS.md`](analysis/HARD_LEVEL_ANALYSIS.md)                   | Shape analysis of the saved hard levels.                              |
| [`analysis/generated-hard/ladder/README.md`](analysis/generated-hard/ladder/README.md) | D6/D7 method ranking and size ladder.                                 |
| [`docs/HANDOVER.md`](docs/HANDOVER.md)                                                 | Current state and handover notes.                                     |
| [`docs/V1.1_FIXES.md`](docs/V1.1_FIXES.md)                                             | Post-testing v1.1 fixes, decisions, and verification notes.           |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md)                                               | Curated release notes used as GitHub Release descriptions.            |
| [`docs/FDROID.md`](docs/FDROID.md)                                                     | F-Droid packaging status and build metadata notes.                    |
| [`docs/USER_SPEC_1.md`](docs/USER_SPEC_1.md)                                           | Archived original design notes.                                       |

## Status

- **Version:** `1.2.0` (`versionCode` `1002000`), GPL-3.0-or-later (`LICENSE`).
- **Core:** model, level/save parsers, validation, conflict/win checks, exhaustive oracle, validator CLI, D0–D8 human solver, hints, rating and maximum classification — done.
- **UI:** dark Puzzles-style mobile-first shell, main menu (The 100, Level Packs, Generated), bundled/imported `*.kdokupack` packs with lazy mini-map previews, searchable level grids, completion tracking, solved Next/Random actions, pack-level saved-state loading, pin/cross switch, stretch-to-fit board, D-pad/keyboard/tap/long-press/drag-paint-and-erase input, incremental cell updates, auto-apply D0–D7 with grouped undo, hint previews and contradiction ghosts, conflicts, solve celebration overlay, game menu, new-game presets, settings, colorblind motifs + region labels, wrong-pin checking, help, save/load/share, autosave with Resume, and worker-backed generation — done.
- **v1.1 fixes:** incremental board updates for taps and strokes, auto-apply once at drag end, a solve-wave overlay outside the re-rendered DOM, a deterministic seed mixer, deterministic work budgets, hedged random generation, and a deterministic explicit-seed portfolio — see [`docs/V1.1_FIXES.md`](docs/V1.1_FIXES.md).
- **Generation:** the worker UI supports custom sizes ≥5 (11+ experimental) and four difficulty labels (Easy/Tricky/Hard/Expert), with progress, cancel, and continue. Random requests use hedged workers; explicit seeds use a fixed two-stream deterministic portfolio with lowest-index success selection; attempts carry composite work budgets. Requested generation continues until found or cancelled (no overall timeout). D6 is practical through n=13–14; D7 levels exist at 11×11–14×14 (the bundled packs include 13×13 and 14×14 D7 finales); D8.3+ has never appeared in generated samples and remains an open constructive problem. Saved research samples live in `analysis/generated-hard/`; shape analysis is in [`analysis/HARD_LEVEL_ANALYSIS.md`](analysis/HARD_LEVEL_ANALYSIS.md).
- **Bundled levels:** the original `levels/example-5.kdoku` example remains as a generated-flow sample; self-generated curated packs in `levels/packs/` are bundled by default (The 100 ordered progression, 1,000 Tricky 8–12, 333 Hard/Expert 9–14, and 2 Outliers). The earlier translated Meowdoku corpus was removed in v1.1.0 for asset licensing; core tests use self-generated fixtures in `tests/fixtures/`. See [`analysis/PACKS_2026.md`](analysis/PACKS_2026.md).
- **Platforms:** Tauri 2 wraps the same Vite app for Linux, Windows, and Android. Linux bundles build and launch; Windows MSI/NSIS builds are wired through CI/build-all and the binary launches; Android has a native bridge for Save/Load/Share and system back, was verified on an API 34 emulator, and received a physical-phone pass on v1.1.0. A GitHub Pages/PWA build is available from the `pages.yml` workflow with offline caching and a Download menu for permanent GitHub Release assets (including Safari Add to Home Screen on iOS); macOS is untested and a manual desktop Save→Load smoke test is still pending.
- **F-Droid:** packaging files and metadata are prepared (`docs/FDROID.md`, `fdroid/com.chargou.knotdoku.yml`, `fastlane/metadata/android/en-US/`), including a prepared `fdroiddata` fork for 1.1.0. Submission is shelved until roughly 2027-05-27 under F-Droid's 6-month active-development policy (unless a proven-users exception is accepted).
- **Accessibility:** colorblind motifs/labels, keyboard control, focus styling, reduced-motion handling, and ARIA labels are implemented. A formal screen-reader/contrast/touch-target audit on real devices has not been performed and is deferred until an issue is reported.
- **Tests:** 163 tests across 17 files; `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `npm run format:check` pass.
- **Web/PWA + releases:** `docs/CHANGELOG.md`, `release.json`, `.github/workflows/release.yml`, `.github/workflows/pages.yml`, and reusable `.github/workflows/build-platforms.yml` automate permanent GitHub Release assets, checksums, and GitHub Pages deployment. `npm run release:preflight -- vX.Y.Z` validates version/changelog/release metadata locally.

## Difficulty labels

Friendly labels map to solver tiers as follows:

| Label  | Tiers                                                                 |
| ------ | --------------------------------------------------------------------- |
| Easy   | D0–D2                                                                 |
| Tricky | D3–D4                                                                 |
| Hard   | D5–D6                                                                 |
| Expert | D7 and above (D7, D8.1, D8.2, Max)                                    |
| Max    | D8.3+ display label (not a separate preset; not produced in practice) |

New-game presets enforce these bounds. The lower-level `generateRated(targetTier)` API is a **lower bound** (it returns that tier or higher); the worker accepts only rated results inside the selected label's range before handing a level to the UI.

## Development

Requires Node.js 22+ recommended (Vite builds on 20.19+, but Vitest 5 requires 22.12+; developed with Node 26).

```bash
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run test       # Vitest
npm run typecheck
npm run lint
npm run format
npm run format:check
npm run validate:level -- levels/example-5.kdoku
npm run generate:level -- 8 2 10 /tmp/generated-8.kdoku connected
npm run generate:level -- 11 4 5 /tmp/generated-11.kdoku targeted
npm run generate:level -- 11 1 20 /tmp/generated-11-wavy.kdoku targeted wavy extreme
# rated: <size> <seed> <attempts> <out> rated [seedMode] [growthMode] [tier] [lookahead] [warmRestarts]
npm run generate:level -- 11 1 20 /tmp/generated-11-d6.kdoku rated maze varied 6 6 2
npm run stats:random -- 8 uniform 5000 309
npm run stats:corpus
npm run collect:hard -- 11 4 4 analysis/generated-hard 20
npm run collect:d6-11 -- 18 analysis/generated-hard/11x11-d6 120
npm run collect:diverse -- 11 6 10 analysis/generated-hard/diverse 100
npm run bench:methods -- 11 6 12  # rank D6 methods
npm run bench:generation -- --sizes=9,11 --difficulties=tricky,hard --trials=5
# consistency benchmark: median/mean/p90/p99/max, >10x-median rate, phases, work, shapes
npm run ladder:one -- 6 11 rated:connected:varied /tmp/ladder 60000
# parallel seed sweep: <target> <size> <method> <workers> <budgetMs> [outDir] [seedBase]
npm run generate:parallel -- 6 14 rated:connected:varied 8 600000 analysis/generated-hard/ladder
# mutate a known hard level: <input> <target> <count> <outDir> <maxSteps> <seed>
npm run mutate:level -- analysis/generated-hard/d7/11x11/parallel-7-n11-pool-maze-varied-s1-w1.kdoku 7 5 analysis/generated-hard/d7/11x11 3 1
bash scripts/run-size-ladder.sh   # D6/D7 size ladder until >60 s
npm run stats:shape               # per-level JSON lines
npm run stats:shape -- --summary  # aggregate Markdown table
```

Seed modes for `targeted`/`rated`: `connected`, `sprawl`, `maze`, `path`, `spiral`, `wavy`.

The playable UI, core validation/oracle, D0–D8 solver, hints, rating, bundled levels and curated packs, worker-backed generation, research generator, installable offline PWA/GitHub Pages build, and GitHub Release workflow are implemented. Remaining work is optional generator research, cancellation/failure contract tests, desktop smoke tests, and localization; see `docs/MILESTONES.md`. F-Droid submission is shelved for now.

## Web/PWA and releases

- GitHub Pages workflow (`.github/workflows/pages.yml`) builds with the repository base path, fetches the latest GitHub Release manifest into `public/downloads.json`, and deploys the installable offline PWA (service worker generated at build time by `vite.config.ts`).
- Release workflow (`.github/workflows/release.yml`) runs on `v*` tags (or manual dispatch on an existing tag), validates versions + `docs/CHANGELOG.md` + `release.json`, builds Linux/Windows/Android via the reusable `build-platforms.yml`, uploads permanent named assets + `SHA256SUMS.txt`, publishes the GitHub Release, and triggers the Pages deploy.
- `release.json` contains `{ "version": "1.2.0", "prerelease": false }`; set `prerelease` before tagging to control whether the GitHub Release is marked pre-release.
- Full platform builds are on demand (`workflow_dispatch` in `build.yml`) rather than on every push; normal push/PR CI only runs checks.
- Local checks:
  ```bash
  npm run release:preflight -- v1.2.0
  KNOTDOKU_BASE=/knotdoku/ npm run build
  ```

## Desktop and mobile (Tauri)

The same Vite app is wrapped by Tauri 2 in `src-tauri/`.

Desktop:

- Linux needs the Tauri system dependencies (`libwebkit2gtk-4.1-dev`, GTK/WebKit
  headers, build tools, etc.).
- `npm run tauri:dev` / `npm run tauri:build`. The release build produces
  `.deb`, `.rpm`, AppImage, and pacman bundles under
  `src-tauri/target/release/bundle/`; the Linux app launches under WSLg.
- Windows MSI/NSIS builds are produced by CI and `npm run build:all`; the
  Windows binary launches. macOS is untested.
- Save opens a native file dialog and writes the bundle through a small Tauri
  command; Load uses the web file input. A manual desktop Save→Load smoke test
  is still pending.

Android:

- Requires Rust, Android SDK + NDK, Java 17+ (Java 21 used for builds), and the Rust Android targets.
- Set `ANDROID_HOME`, `NDK_HOME`, and `JAVA_HOME`.
- The Android project is committed under `src-tauri/gen/android`; `npm run android:init` regenerates it if needed.
- `npm run android:dev` for a dev build.
- `npm run android:build:debug` for a debug APK.
- `npx tauri android build --debug --apk --target aarch64 x86_64 --split-per-abi`
  builds one APK per ABI.
- Debug APKs are under `src-tauri/gen/android/app/build/outputs/apk/`
  (`universal/debug/`, `arm64/debug/`, `x86_64/debug/`). Debug builds embed
  Rust symbols and are very large; set `CARGO_PROFILE_DEV_DEBUG=0` and
  `CARGO_PROFILE_DEV_STRIP=debuginfo` to build a smaller debug APK.
- Delete `src-tauri/gen/android/app/build` before repackaging after a native
  change; incremental packaging can otherwise leave a large gap in the APK.
- `npm run android:build` builds signed release APKs/AABs (signing required); `npm run android:build:unsigned` is the explicit unsigned path for F-Droid/other external signers.

### Signing a release build

Create the upload key once, outside the repository. Keep a backup of the
keystore and its password; without them you cannot update the app.

```bash
mkdir -p ~/.android-keys
keytool -genkeypair -v \
  -keystore ~/.android-keys/knotdoku-upload.jks \
  -alias knotdoku -keyalg RSA -keysize 2048 -validity 10000
```

Create the git-ignored `src-tauri/gen/android/keystore.properties`:

```properties
password=<keystore password>
keyAlias=knotdoku
storeFile=/home/<user>/.android-keys/knotdoku-upload.jks
```

The Gradle release build uses that file when it exists. Build and verify:

```bash
export ANDROID_HOME="$HOME/Android/Sdk"
export NDK_HOME="$ANDROID_HOME/ndk/28.2.13676358"
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
npx tauri android build --apk --target aarch64
apksigner verify --print-certs \
  src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

Bump `version` in `src-tauri/tauri.conf.json` (currently `1.2.0`) and keep
`bundle.android.versionCode` in sync (currently `1002000`; Tauri's derived
formula is `major * 1_000_000 + minor * 1000 + patch`).

The Android package is `com.chargou.knotdoku` (debug builds install as
`com.chargou.knotdoku.debug`), minimum SDK 24. The activity draws edge-to-edge
with transparent bars, and `MainActivity` pads the content view by the system
bar insets so the board and toolbar stay clear of gesture and 3-button
navigation. The bars use a dark theme that matches the app.

The ARM64 debug APK has been built and the x86_64 debug APK runs on an API 34
emulator: board/pin/cross input, the menus, colorblind motifs and region
letters, autosave/resume, and Android back handling all work. A small native
bridge in `MainActivity` handles Save (system document picker), Load (system
file picker) and Share (Android share sheet); clipboard save/paste remains as a
fallback. The bridge also marshals `window.knotdokuBackPressed` so back closes
an open sheet before exiting. Release signing uses
`src-tauri/gen/android/keystore.properties` (see above). A physical-phone pass
on v1.1.0 confirmed the accessibility/input improvements, solve animation, and
generation behavior.

### Building all targets

From WSL, with the Windows clone and both toolchains configured:

```bash
npm run build:all
```

This builds the Linux desktop bundles, syncs the source into the Windows clone
and builds its MSI/NSIS installers, then rebuilds the signed ARM64 Android APK.
Everything is copied to `artifacts/` with versioned names.

- Point at the Windows clone once with a git-ignored `scripts/build-all.local`
  containing `KNOTDOKU_WINDOWS_DIR=/mnt/c/...`, or set that variable in the
  environment.
- The Windows build needs VS Build Tools (C++ workload), Node, and Rust on the
  Windows side.
- The Android build needs `src-tauri/gen/android/keystore.properties`.
- `scripts/build-all.sh` and `scripts/build-windows.ps1` hold the logic.

### GitHub Actions

`.github/workflows/build.yml` builds Linux, Windows, and Android on pushes, pull
requests, and manual runs, then uploads the installers and APK as artifacts.

- Android builds a debug APK by default.
- On a `v*` tag or a manual run, if the repository secrets
  `ANDROID_KEY_BASE64`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` are set,
  it builds the signed release APK instead.
  Create the base64 value with `base64 -w0 ~/.android-keys/knotdoku-upload.jks`
  and store it as `ANDROID_KEY_BASE64`.
- Artifact names: `knotdoku-linux`, `knotdoku-windows`, `knotdoku-android`.

## Level editor

A small Tkinter editor is available for translating reference images into `.kdoku` files:

```bash
python3 scripts/level_editor.py
```

It needs no third-party Python packages. It supports color painting, pin placement, optional pins export, undo/redo, basic validation, and opening reference images in the system image viewer. Keyboard: arrows move the cursor, Space paints, holding Space while moving paints a stroke, Enter toggles a pin, Tab / Shift+Tab cycle the active color, `V` runs basic validation, and `U` runs the uniqueness oracle (via the project's Node toolchain).

## Level previews

Render one level or a whole folder to PNG (standard library only):

```bash
python3 scripts/render_level.py levels/example-5.kdoku /tmp/example.png
python3 scripts/render_level.py levels/ /tmp/level-previews/
```

For a folder, every direct `.kdoku` file is rendered to `<name>.png`. The renderer draws region colors, region borders, and solution pins.

## Repository layout

```text
docs/                   specifications, rules, architecture, research, handover, and release docs
LICENSE                 GPL-3.0-or-later
public/                 PWA manifest, icons, and fallback download manifest
fastlane/               F-Droid store metadata and screenshots
fdroid/                 upstream copy of the F-Droid build metadata
analysis/generated-hard/ saved hard-level research samples (including 18 D6 11x11)
data/lvl_img_meow/      local reference screenshots (gitignored, not shipped)
levels/                 bundled .kdoku levels (example-5)
src/                    core (parser/validator/oracle/generator) + vanilla UI
src-tauri/              Tauri 2 desktop/Android shell, icons, and Android project
scripts/                dev tools (level validator, generators, analyzers)
tests/                  core/UI tests and generated fixtures
```

## Working principles

- Pure core; thin UI.
- Unique solutions for official levels.
- Honest difficulty ratings; maximum = requires D8.3+.
- No guessing below maximum difficulty.
- Offline-first; no accounts, leaderboards, or social features.
- Accessibility is part of the design, not a late skin.

## License

Knotdoku is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version. See [`LICENSE`](LICENSE) (SPDX: `GPL-3.0-or-later`).

The generated level files and test fixtures in this repository are covered by
the same license. Local reference screenshots under `data/` are git-ignored
and are not part of the application or its source archive.
