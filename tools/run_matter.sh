#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
ZNC="${ZNC:-../zag/zag-poc/znc}"
mkdir -p out
"$ZNC" demo/matter.zag --no-zagd --analyze-strict -o out/matter
out/matter
if [ "${1:-}" = "--web" ]; then
    "$ZNC" demo/matter_bake.zag --no-zagd --analyze-strict -o out/matter_bake
    out/matter_bake
    node tools/flow-web.js > out/flow-web.js
fi
