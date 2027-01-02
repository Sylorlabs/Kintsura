#!/bin/sh
# tests/run_tools.sh — the tooling gate: the lint fixtures and the icon ink bounds.
set -u
export ZNC="${ARCHIMEDES:-${ZNC:-$PWD/out/toolchain-fields/archimedes}}"
case "$(uname -sm)" in
    "Darwin arm64") target=macos-arm64 ;;
    "Linux aarch64") target=arm64 ;;
    "Linux x86_64") target=x86_64 ;;
    *) echo "Unsupported build host" >&2; exit 1 ;;
esac
OUT="${OUT:-$(pwd)/out}"
mkdir -p "$OUT"
FAIL=0
./tests/run_lint.sh || FAIL=1
if "$ZNC" tests/w7_icons_ink.syl --target "$target" --no-zagd --no-foreground-cache -o "$OUT/w7_icons_ink" > "$OUT/w7_icons_ink.build.log" 2>&1 && "$OUT/w7_icons_ink"; then :; else echo "w7_icons_ink: FAILED"; FAIL=1; fi
[ "$FAIL" -eq 0 ] && echo "TOOLS GATE: PASS" || { echo "TOOLS GATE: FAIL"; exit 1; }
