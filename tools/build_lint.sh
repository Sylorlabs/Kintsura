#!/bin/sh
# tools/build_lint.sh — build the pure-Sylor app lint into out/kintsura_lint.
#
#   ./tools/build_lint.sh            # then: out/kintsura_lint app.syl...
#
# No frameworks: the lint imports only std:rt, so this is a quick build.
set -eu
ZNC="${ARCHIMEDES:-${ZNC:-$PWD/out/toolchain-fields/archimedes}}"
OUT="${OUT:-$(pwd)/out}"
mkdir -p "$OUT"
case "$(uname -sm)" in
    "Darwin arm64") target=macos-arm64 ;;
    "Linux aarch64") target=arm64 ;;
    "Linux x86_64") target=x86_64 ;;
    *) echo "Unsupported build host" >&2; exit 1 ;;
esac
"$ZNC" tools/kintsura_lint.syl --no-zagd --no-foreground-cache --target "$target" -o "$OUT/kintsura_lint"
echo "== built $OUT/kintsura_lint =="
