#!/usr/bin/env bash
# Runs the size ladder until a method cannot produce the requested tier in 60s.
# Usage: bash scripts/run-size-ladder.sh [outDir]
set -u

OUT=${1:-analysis/generated-hard/ladder}
LOG=${OUT}/ladder-log.txt
mkdir -p "$OUT"
: > "$LOG"

run() {
  local target=$1
  local spec=$2
  shift 2
  local n code
  for n in "$@"; do
    echo "=== target=$target n=$n spec=$spec" | tee -a "$LOG"
    timeout 70s npx tsx scripts/ladder-one.ts "$target" "$n" "$spec" "$OUT" 60000 2>&1 | tee -a "$LOG"
    code=${PIPESTATUS[0]}
    echo "exit=$code" | tee -a "$LOG"
    if [ "$code" -ne 0 ]; then
      echo "STOP $spec at n=$n" | tee -a "$LOG"
      break
    fi
  done
}

run 6 rated:connected:varied 9 10 11 12 13 14 15 16
run 6 rated:connected:varied:old 9 10 11 12 13 14 15
run 6 rated:maze:extreme 9 10 11 12 13 14 15
run 7 pool:maze:varied 11 12 13 14 15
run 7 pool:path:varied 11 12 13 14 15

echo "LADDER DONE" | tee -a "$LOG"
