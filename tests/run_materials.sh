#!/bin/sh
# Build every fixture from scratch. No window system or GPU required.
set -eu
cd "$(dirname "$0")/.."
ZNC=$(command -v "${ARCHIMEDES:-${ZNC:-$PWD/out/toolchain-fields/archimedes}}") || {
    echo "Set ZNC to the path to the Sylor compiler." >&2
    exit 1
}
case "$ZNC" in /*) ;; *) ZNC="$PWD/$ZNC" ;; esac
export ZNC
work=$(mktemp -d "${TMPDIR:-/tmp}/kintsura-materials.XXXXXXXX")
trap 'rm -rf "$work"' EXIT

mkdir -p out
for src in tests/w3_math.syl tests/w3_glass.syl tests/material.syl tests/nature.syl \
           tests/mesh.syl tests/wet.syl tests/magma.syl tests/fur.syl \
           tests/flow.syl tests/medium.syl tests/matter.syl demo/luna_copper.syl demo/luna_ink.syl demo/luna_glaze.syl demo/luna_resin.syl demo/luna_lacquer.syl \
           demo/luna_jade.syl demo/luna_paste.syl demo/luna_pearl.syl \
           tests/controls.syl demo/pour_control.syl tests/clay.syl tests/syrup.syl tests/talkback_material.syl tests/material_stack.syl demo/glass_stack.syl
do
    echo "== $src =="
    bin="$work/$(basename "$src" .syl)"
    "$ZNC" "$src" --no-zagd --no-foreground-cache --analyze-strict -o "$bin"
    "$bin" || { code=$?; echo "$src failed ($code)" >&2; exit "$code"; }
done
tools/legacy.sh check-study
tools/legacy.sh check-presets
tools/legacy.sh check-live
node tests/flow_web.js
tools/legacy.sh check-optics
echo "Material checks passed"
