#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:---test}" in
    --test) src=tests/effects.syl; bin=out/test-effects ;;
    --bench) src=demo/effects.syl; bin=out/effects ;;
    *) echo "usage: $0 [--test | --bench]" >&2; exit 2 ;;
esac
mkdir -p out
"${ZNC:-${ARCHIMEDES:-../Sylor/zag-poc/znc}}" "$src" --no-zagd --no-foreground-cache --analyze-strict -o "$bin"
exec "$bin"
