# F-Droid packaging

Status: **shelved (2026-12-16)**. The packaging files are prepared and ready,
but submission to the main F-Droid repository is deferred.

F-Droid's Inclusion Policy (Quality Control point 6) requires applications to
have been actively developed in public for at least 6 months, unless the app
has been proven to have some users, the author maintains other apps on F-Droid,
or it was developed only for an event. The "proven to have some users"
exception has no numeric threshold in the policy and is up to reviewer
discretion. Knotdoku's first public commit is 2026-11-27, so without an
accepted exception it becomes eligible around 2027-05-27. Revisit submission
then (and keep the repository actively maintained in the meantime).

The draft metadata is in [`fdroid/com.chargou.knotdoku.yml`](../fdroid/com.chargou.knotdoku.yml).

## Prepared in this repo

- `LICENSE` — GPL-3.0-or-later (SPDX identifier used in `Cargo.toml`,
  `package.json`, and the F-Droid metadata).
- `fastlane/metadata/android/en-US/` — short/full description, 512×512 icon,
  five 1080×1920 phone screenshots, and changelogs (`1001000.txt` for 1.1.0,
  `1001001.txt` for 1.1.1, `1002000.txt` for 1.2.0).
- `../fastlane/metadata/android/en-US/changelogs/1001000.txt` — v1.1.0 changelog
  (under F-Droid's 500-character limit); `1001001.txt` and `1002000.txt` are
  prepared for 1.1.1 and 1.2.0.
- `fdroid/com.chargou.knotdoku.yml` — upstream copy of the F-Droid build
  metadata. A local `fdroiddata` fork at `../../fdroiddata-knotdoku` already has
  the corresponding `metadata/com.chargou.knotdoku.yml` for 1.1.0 (pinned to
  release commit `366ea61`); no merge request has been opened.

## Versioning

- Release version lives in `src-tauri/tauri.conf.json` (`version`, currently
  `1.2.0`) and `bundle.android.versionCode` (currently `1002000`). Tauri's
  derived formula is `major * 1_000_000 + minor * 1000 + patch`.
- `Cargo.toml`, `Cargo.lock`, `package.json`, and `package-lock.json` carry
  `1.2.0` for consistency. The prepared F-Droid recipe/fork still pin the
  shelved `1.1.0` release (`1001000`) and should be refreshed when submitting.
- Release commits are tagged `vX.Y.Z` (the shelved F-Droid recipe currently
  pins `v1.1.0`). F-Droid's `UpdateCheckMode` uses tags matching
  `^v[0-9]+\.[0-9]+\.[0-9]+$` and reads
  both `version` and `versionCode` from `src-tauri/tauri.conf.json`, so future
  releases need only bump those two fields and tag the commit.
- The build block in `fdroid/com.chargou.knotdoku.yml` pins the full commit hash
  of the `v1.1.0` tag. Update it to the new tag's full hash when adding the
  next release.

## Build recipe notes

- Tauri 2 Android app; builds only `aarch64` (ARM64) for now. The APK lands at
  `src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk`.
- Rust toolchain pinned to `1.100.1`; NDK pinned to `28.2.13676358`;
  `platforms;android-37.0` and `build-tools;37.0.0` installed in `prebuild`.
- `npm ci` and the frontend build run in `build` (after F-Droid's source scan).
- The checked-in `gradlew` is replaced in the `build` step with a wrapper to
  F-Droid's `gradlew-fdroid`; the Gradle wrapper jar is not required. This is
  the same workaround used by other Tauri apps in `fdroiddata`.
- `tauri.properties`, `tauri.settings.gradle`, `tauri.build.gradle.kts`,
  generated Kotlin sources and `jniLibs` are git-ignored and recreated by
  `tauri android build`; the repository includes the rest of
  `src-tauri/gen/android/` (including the custom `MainActivity` bridge).
- The build passes `--apk --target aarch64 --ci -- --locked`.

## Asset/licensing note

The previously bundled translated Meowdoku levels (`levels/meow*.kdoku`) were
removed in v1.1.0 to avoid shipping third-party level assets without permission.
The app bundles `levels/example-5.kdoku` plus self-generated curated packs in
`levels/packs/`; gameplay also generates levels in-app. Self-generated fixtures are under `tests/fixtures/` and generated
research samples under `analysis/generated-hard/`. Curated self-generated level
packs ship in v1.2.0 under `levels/packs/`.

Reference screenshots under `data/` remain git-ignored and are not shipped.

## Signing and reproducibility

The existing release APK is signed with the local upload key
(SHA-256 certificate fingerprint
`7e8ac61225a97009a09cb484d86726c09859aa22fafc6c642ec9133a692fcc0a`).
If a reproducible build (`Binaries` + `AllowedAPKSigningKeys`) is added later,
the F-Droid build must be made byte-identical to the tagged release APK; until
then F-Droid signs its own build with the F-Droid repository key. Users moving
from a locally/GitHub-signed APK to the F-Droid build will need to uninstall and
reinstall because the signing keys differ.

## Submitting (when the policy window opens)

1. Refresh `fdroid/com.chargou.knotdoku.yml` and the local `fdroiddata` fork
   (`../../fdroiddata-knotdoku`) from the shelved `1.1.0` metadata to the
   release tag being submitted, including that tag's full commit hash,
   version/versionCode, and changelog path.
2. Push the chosen release tag and metadata/docs commits to GitHub.
3. Confirm the fork's `metadata/com.chargou.knotdoku.yml` matches
   `fdroid/com.chargou.knotdoku.yml` and its `commit:` hash matches the pushed
   tag. Optionally run `fdroid lint com.chargou.knotdoku` and
   `fdroid build -v -l com.chargou.knotdoku` locally.
4. Open a merge request against `fdroiddata` (label `New App` and follow the
   F-Droid submission queue process). The F-Droid build server will build from
   source and report any toolchain/environment adjustments needed.

## Local verification

The F-Droid build steps were simulated from a clean source copy without
`keystore.properties`, without generated Android files, and without
`gradle-wrapper.jar`, using a wrapper to the cached Gradle 9.9.2 binary:
`npm ci` followed by `npx tauri android build --apk --target aarch64 --ci -- --locked`
produced the expected unsigned universal APK (verified with `aapt`: package
`com.chargou.knotdoku`, versionName `1.1.0`, versionCode `1001000`, native code
`arm64-v8a`). The actual F-Droid build server run is still to be done via the
metadata merge request.
