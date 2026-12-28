#!/bin/sh
# Native headless CPU compositor tests and benchmark.
set -eu
cd "$(dirname "$0")/.."
ZNC="${ZNC:-../Sylor/zag-poc/znc}"
case "${1:---bench}" in
    --test|--bench) ;;
    *) echo "usage: $0 [--test|--bench]" >&2; exit 2 ;;
esac
mkdir -p out
"$ZNC" tests/material_stack.syl --no-zagd -o out/test-material-stack
out/test-material-stack
echo "PASS material_stack"
if [ "${1:---bench}" = "--bench" ]; then
    "$ZNC" demo/material_stack.syl --no-zagd -o out/material-stack
    exec out/material-stack
fi
