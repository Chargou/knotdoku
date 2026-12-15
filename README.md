# Knotdoku

Knotdoku is a minimalist deduction puzzle: place one pin in every row, column, and colored region, with no two pins touching orthogonally or diagonally.

This repository contains a playable mobile-first UI, a D0–D8 human solver with hints/rating, the bundled example level, and a research generator (connected growth, maze/sprawl seeds, targeted repair, rating-targeted local search).

## Documentation

| Document                                                                               | Contents                                                              |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [`SPEC.md`](SPEC.md)                                                                   | Game rules, official-level requirements, UX/accessibility principles. |
| [`MILESTONES.md`](MILESTONES.md)                                                       | Sub-milestones and acceptance criteria.                               |
| [`RULES.md`](RULES.md)                                                                 | Formal solver rules, tiers, rating, maximum difficulty.               |
| [`FORMAT.md`](FORMAT.md)                                                               | Human-friendly level format and save-state format.                    |
| [`ARCHITECTURE.md`](ARCHITECTURE.md)                                                   | Core/UI split, solver modes, generator architecture, dev stack.       |
| [`TESTING.md`](TESTING.md)                                                             | Oracles, differential tests, generator tests, CI.                     |
| [`DECISIONS.md`](DECISIONS.md)                                                         | Locked decisions and open questions.                                  |
| [`RESEARCH.md`](RESEARCH.md)                                                           | Generation experiments and risks.                                     |
| [`LEVEL_STATS.md`](LEVEL_STATS.md)                                                     | Color-size/shape statistics for the current corpus.                   |
| [`analysis/HARD_LEVEL_ANALYSIS.md`](analysis/HARD_LEVEL_ANALYSIS.md)                   | Shape analysis of the saved hard levels.                              |
| [`analysis/generated-hard/ladder/README.md`](analysis/generated-hard/ladder/README.md) | D6/D7 method ranking and size ladder.                                 |
| [`HANDOVER.md`](HANDOVER.md)                                                           | Fork handover notes and current state.                                |
| [`V1.1_FIXES.md`](V1.1_FIXES.md)                                                       | Post-testing v1.1 fixes, decisions, and checklist.                    |
| [`FDROID.md`](FDROID.md)                                                               | F-Droid packaging status, metadata, and submission notes.             |
| [`USER_SPEC_1.md`](USER_SPEC_1.md)                                                     | Archived original design notes.                                       |

## Status

- Specification: drafted.
- Dev scaffold: TypeScript + Vite + Vitest + ESLint/Prettier.
- M1a core: model, level/save parsers, validation, conflict/win checks, exhaustive oracle, validator CLI — done.
- M1b/M1c UI: dark Puzzles-style shell, board with pin/cross switch and shortcut placement, stretch-to-fit layout, cursor/D-pad, Tab/Space painting, keyboard/tap/long-press/drag-paint input, hint previews, conflicts, win, game menu, size presets, settings (crossings-only auto-apply, off-by-default wrong-pin checking against stored or computed solutions, and colorblind motifs + region labels), device-aware help, load/save/share, automatic localStorage resume, and worker-based level generation — done. New game uses a single square size and reuses the current setup by default.
- Human solver: D0–D7, including 2/3/4+-line cluster tiers, blind/forced/deep contradictions, `Step` output, and hint API — done.
- Auto-apply selector: D0–D7, grouped undo for the move plus auto deductions — implemented.
- Bundled levels: `levels/example-5.kdoku` (5×5). Generated research/test fixtures live in `tests/fixtures/` and `analysis/generated-hard/`.
- M2c: D8 bounded search, rating, and maximum-difficulty classification — done.
- M3b integration: new-game presets run the generator in Web Workers with progress, cancel and continue; random requests use hedged workers, explicit seeds use a deterministic two-stream portfolio, and attempts carry deterministic work budgets. Production fallback policy, bundled packs, and exhaustive error reporting remain.
- v1.1 fixes: incremental board updates for taps and strokes, auto-apply once at drag end, a solve-wave overlay outside the re-rendered DOM, a deterministic seed mixer, and work-budgeted parallel generation — see [`V1.1_FIXES.md`](V1.1_FIXES.md).
- M3a generator prototype: connected growth, maze/sprawl/path seeds and targeted repair generate unique 5×5–15×15 levels. Rating-targeted local search (best-of-k lookahead + warm restarts + memoized oracle) reaches D6 at n=9 in ~0.27 s median and n=11 in ~1.2 s median. Single-threaded 14×14 D6 took 198 s; with 8 worker threads, 14×14 D6 is ~16 s median and 15×15 D6 took 284 s. D7 corpora exist at 11×11 (11 levels) and 12×12 (5 levels), generated by parallel pool search plus mutation. Saved research samples are in `analysis/generated-hard/`; shape analysis is in `analysis/HARD_LEVEL_ANALYSIS.md`.
- Reference images: `data/lvl_img_meow/` and `data/ui-reference/` are local, git-ignored, and not shipped assets.

## Difficulty labels

Friendly labels map to solver tiers as follows:

| Label  | Tiers                                              |
| ------ | -------------------------------------------------- |
| Easy   | D0–D2                                              |
| Tricky | D3–D4                                              |
| Hard   | D5–D6                                              |
| Expert | D7                                                 |
| Max    | D8.3+ (solver-supported; not produced in practice) |

New-game presets enforce these ranges with retries. The lower-level
`generateRated(targetTier)` API is a **lower bound** (it returns that tier or
higher); the worker filters out-of-range results before handing a level to the
UI.

## Development

Requires Node.js 20+ (the scaffold was created with Node 26).

```bash
npm install
npm run dev        # Vite dev server
npm run build      # typecheck + production build
npm run test       # Vitest
npm run typecheck
npm run lint
npm run format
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

The playable UI, core validation/oracle, D0–D8 solver, hints, rating, bundled example, worker-backed generation, and research generator are implemented. Remaining work is generator research, packaging, and accessibility polish; see `MILESTONES.md`.

## Desktop and mobile (Tauri)

The same Vite app is wrapped by Tauri 2 in `src-tauri/`.

Desktop:

- Linux needs the Tauri system dependencies (`libwebkit2gtk-4.1-dev`, GTK/WebKit
  headers, build tools, etc.).
- `npm run tauri:dev` / `npm run tauri:build`. The release build produces
  `.deb`, `.rpm`, AppImage, and pacman bundles under
  `src-tauri/target/release/bundle/`.
- Save opens a native file dialog and writes the bundle through a small Tauri
  command; Load uses the web file input.

Android:

- Requires Rust, Android SDK + NDK, Java 17+, and the four Rust Android targets.
- Set `ANDROID_HOME`, `NDK_HOME`, and `JAVA_HOME`.
- `npm run android:init` once (generates `src-tauri/gen/android`).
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
- `npm run android:build` builds release APKs/AABs (signing required).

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

Bump `version` in `src-tauri/tauri.conf.json` (currently `1.1.0`) and keep
`bundle.android.versionCode` in sync (currently `1001000`; Tauri's derived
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
is still pending.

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
SPEC.md                 game specification
MILESTONES.md           milestones
RULES.md                solver rules
FORMAT.md               level/save formats
ARCHITECTURE.md         core/UI/generator architecture
TESTING.md              test strategy
DECISIONS.md            design decisions
RESEARCH.md             generation research
LEVEL_STATS.md          historical corpus shape/size statistics
analysis/generated-hard/ saved hard-level research samples (including 18 D6 11x11)
USER_SPEC_1.md          archived original spec
data/lvl_img_meow/      local reference screenshots (gitignored, not shipped)
levels/                 bundled .kdoku levels (example-5)
src/                    core (parser/validator/oracle/generator) + vanilla UI
src-tauri/              Tauri 2 desktop/Android shell, icons, and generated Android project
scripts/                dev tools (level validator)
tests/                  core and UI tests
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
