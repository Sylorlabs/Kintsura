#!/bin/sh
# tools/build_lint.sh — build the pure-Sylor app lint into out/kintsura_lint.
#
#   ./tools/build_lint.sh            # then: out/kintsura_lint app.syl...
#
# No frameworks: the lint imports only std:rt, so this is a quick build.
set -eu
ZNC="${ZNC:-$HOME/Documents/zag/zag-poc/znc-macos-arm64}"
OUT="${OUT:-$(pwd)/out}"
mkdir -p "$OUT"
"$ZNC" tools/kintsura_lint.syl --target macos-arm64 -o "$OUT/kintsura_lint"
echo "== built $OUT/kintsura_lint =="
