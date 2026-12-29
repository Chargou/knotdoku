#!/usr/bin/env bash
# Build Knotdoku for Linux desktop, Windows, and Android (ARM64) from WSL.
#
# Requirements:
#   - Linux Tauri dependencies (WebKitGTK/GTK dev packages)
#   - Android SDK + NDK, Java 21, Rust Android targets
#   - The Windows clone plus VS Build Tools, Node, and Rust on the Windows side
#   - src-tauri/gen/android/keystore.properties for the signed Android release
#
# Override the Windows clone with KNOTDOKU_WINDOWS_DIR=/mnt/c/...
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Machine-specific paths live in scripts/build-all.local (git-ignored).
if [[ -f "$ROOT/scripts/build-all.local" ]]; then
  # shellcheck disable=SC1091
  source "$ROOT/scripts/build-all.local"
fi
WIN_DIR="${KNOTDOKU_WINDOWS_DIR:-}"
ART="$ROOT/artifacts"
VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [[ -z "${JAVA_HOME:-}" ]]; then
  JAVA_BIN="$(command -v java || true)"
  if [[ -n "$JAVA_BIN" ]]; then
    JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$JAVA_BIN")")")"
  fi
fi
export JAVA_HOME
if [[ -z "${NDK_HOME:-}" ]]; then
  NDK_HOME="$(ls -d "$ANDROID_HOME"/ndk/* 2>/dev/null | sort -V | tail -1 || true)"
fi
export NDK_HOME
if [[ -f "$HOME/.cargo/env" ]]; then
  # shellcheck disable=SC1091
  source "$HOME/.cargo/env"
fi

mkdir -p "$ART"
echo "Knotdoku $VERSION"
echo "Artifacts: $ART"

if [[ -z "$WIN_DIR" ]]; then
  echo "Windows clone not configured." >&2
  echo "Set KNOTDOKU_WINDOWS_DIR or create scripts/build-all.local with:" >&2
  echo "  KNOTDOKU_WINDOWS_DIR=/mnt/c/Users/<you>/.../knotdoku" >&2
  exit 1
fi

if pgrep -x knotdoku >/dev/null 2>&1; then
  echo "Close the running Linux Knotdoku app first (the bundler cannot replace it)." >&2
  exit 1
fi

echo
echo "=== 1/3 Linux desktop ==="
npm run tauri:build
cp src-tauri/target/release/bundle/appimage/*.AppImage \
  "$ART/Knotdoku-${VERSION}-linux-x86_64.AppImage"
cp src-tauri/target/release/bundle/deb/*.deb \
  "$ART/Knotdoku-${VERSION}-linux-amd64.deb"
if compgen -G "src-tauri/target/release/bundle/rpm/*.rpm" >/dev/null; then
  cp src-tauri/target/release/bundle/rpm/*.rpm \
    "$ART/Knotdoku-${VERSION}-linux-x86_64.rpm"
fi

echo
echo "=== 2/3 Windows ==="
if [[ ! -d "$WIN_DIR" ]]; then
  echo "Windows clone not found: $WIN_DIR" >&2
  echo "Set KNOTDOKU_WINDOWS_DIR=/mnt/c/... to point at it." >&2
  exit 1
fi
if [[ -d "$WIN_DIR/.git" ]] && [[ -z "$(git -C "$ROOT" status --porcelain)" ]] && [[ -n "$(git -C "$WIN_DIR" status --porcelain 2>/dev/null || true)" ]]; then
  echo "Windows clone has local changes while the Linux tree is clean: $WIN_DIR" >&2
  echo "Commit/stash them (or make changes in the Linux tree) before rerunning." >&2
  exit 1
fi
echo "Syncing sources to $WIN_DIR"
rsync -a --delete \
  --exclude '.git' \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude 'coverage' \
  --exclude 'src-tauri/target' \
  --exclude 'src-tauri/gen' \
  --exclude '.idea' \
  --exclude 'data' \
  --exclude 'analysis' \
  --exclude 'artifacts' \
  "$ROOT/" "$WIN_DIR/"

WIN_SCRIPT="$(wslpath -w "$WIN_DIR/scripts/build-windows.ps1")"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$WIN_SCRIPT"
cp "$WIN_DIR"/src-tauri/target/release/bundle/nsis/*.exe \
  "$ART/Knotdoku-${VERSION}-windows-x64-setup.exe"
cp "$WIN_DIR"/src-tauri/target/release/bundle/msi/*.msi \
  "$ART/Knotdoku-${VERSION}-windows-x64.msi"

echo
echo "=== 3/3 Android (ARM64) ==="
if [[ ! -f src-tauri/gen/android/keystore.properties ]]; then
  echo "Missing src-tauri/gen/android/keystore.properties (release signing)." >&2
  echo "Create it as described in README.md, then rerun." >&2
  exit 1
fi
# A stale incremental package can contain a large empty gap; start clean.
rm -rf src-tauri/gen/android/app/build
npx tauri android build --apk --target aarch64
cp src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk \
  "$ART/Knotdoku-${VERSION}-arm64.apk"

echo
echo "=== Done ==="
ls -lh "$ART"
