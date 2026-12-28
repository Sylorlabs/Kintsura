#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:---test}" in
    --test) src=tests/effects.zag; bin=out/test-effects ;;
    --bench) src=demo/effects.zag; bin=out/effects ;;
    *) echo "usage: $0 [--test | --bench]" >&2; exit 2 ;;
esac
mkdir -p out
"${ZNC:-../zag/zag-poc/znc}" "$src" --no-zagd --analyze-strict -o "$bin"
exec "$bin"
