#!/bin/sh
# Linux x86-64, requires the EGL, OpenGL ES 3 and SDL2 runtimes.
set -eu
cd "$(dirname "$0")/.."
mkdir -p out
export ZNC="${ARCHIMEDES:-${ZNC:-$PWD/out/toolchain-fields/archimedes}}"
"$ZNC" tests/cadence.syl --no-zagd --no-foreground-cache --analyze-strict -o out/test-cadence
out/test-cadence
demo/build_gpu.sh --test msaa
if [ "$#" -gt 0 ]; then
    demo/build_gpu.sh --live-test "$1"
    demo/build_gpu.sh --stage "$1" >out/stage.log
    cat out/stage.log
    tools/legacy.sh check-stage
fi
