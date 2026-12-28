#!/bin/sh
# Build every fixture from scratch. No window system or GPU required.
set -eu
cd "$(dirname "$0")/.."
ZNC=$(command -v "${ZNC:-$PWD/../zag/zag-poc/znc}") || {
    echo "Set ZNC to the path to the Zag compiler." >&2
    exit 1
}
case "$ZNC" in /*) ;; *) ZNC="$PWD/$ZNC" ;; esac
export ZNC
work=$(mktemp -d "${TMPDIR:-/tmp}/zagkit-materials.XXXXXXXX")
trap 'rm -rf "$work"' EXIT

mkdir -p out
for src in tests/w3_math.zag tests/w3_glass.zag tests/material.zag tests/nature.zag \
           tests/mesh.zag tests/wet.zag tests/magma.zag tests/fur.zag \
           tests/flow.zag tests/medium.zag tests/matter.zag demo/luna_copper.zag demo/luna_ink.zag demo/luna_glaze.zag demo/luna_resin.zag demo/luna_lacquer.zag \
           demo/luna_jade.zag demo/luna_paste.zag demo/luna_pearl.zag \
           tests/controls.zag demo/pour_control.zag tests/clay.zag tests/syrup.zag tests/talkback_material.zag tests/material_stack.zag demo/glass_stack.zag
do
    echo "== $src =="
    bin="$work/$(basename "$src" .zag)"
    "$ZNC" "$src" --no-zagd --analyze-strict -o "$bin"
    "$bin" || { code=$?; echo "$src failed ($code)" >&2; exit "$code"; }
done
python3 tests/check_study.py
python3 tests/check_presets.py
python3 tests/check_live.py
node tests/flow_web.js
python3 tests/check_optics_mutations.py
echo "Material checks passed"
