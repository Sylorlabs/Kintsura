#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
ZNC="${ZNC:-../Sylor/zag-poc/znc}"
mkdir -p out
"$ZNC" demo/matter.syl --no-zagd --analyze-strict -o out/matter
out/matter
if [ "${1:-}" = "--web" ]; then
    "$ZNC" demo/matter_bake.syl --no-zagd --analyze-strict -o out/matter_bake
    out/matter_bake
    node tools/flow-web.js > out/flow-web.js
fi
