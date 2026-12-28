#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:---bench}" in
    --test) src=tests/batch.zag; bin=out/batch-tests ;;
    --bench) src=demo/batch.zag; bin=out/batch-bench ;;
    *) echo "usage: $0 [--test | --bench]" >&2; exit 2 ;;
esac
mkdir -p out
"${ZNC:-../zag/zag-poc/znc}" "$src" --no-zagd --analyze-strict --dynamic \
    --needed libEGL.so.1 --needed libGLESv2.so.2 -o "$bin"
export EGL_PLATFORM="${EGL_PLATFORM:-surfaceless}"
exec "$bin"
