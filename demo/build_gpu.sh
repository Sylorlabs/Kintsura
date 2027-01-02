#!/bin/sh
# Linux x86-64. Only the runtime SONAMEs are needed.
set -eu
cd "$(dirname "$0")/.."
extra=""
case "${1:-}" in
    --live|--live-test)
        src=demo/live_gpu.syl; bin=out/gpu-live
        extra="--needed libSDL2-2.0.so.0"
        if [ "$1" = --live-test ]; then export SDL_VIDEODRIVER=offscreen; fi
        ;;
    --test) src=tests/gpu.syl; bin=out/gpu-tests ;;
    --retained)
        if [ "$#" -gt 3 ] || { [ "$#" -eq 3 ] && [ "$3" != 1080p ]; }; then
            echo "usage: $0 --retained ASSETS [1080p]" >&2; exit 2
        fi
        src=tests/retained.syl; bin=out/gpu-retained ;;
    --stage) src=demo/stage.syl; bin=out/gpu-stage ;;
    --run|--bench|'') src=demo/gpu.syl; bin=out/gpu-demo ;;
    *) echo "usage: $0 [--retained ASSETS [1080p] | --live ASSETS | --live-test ASSETS | --test [msaa] | --run ASSETS | --bench ASSETS | --stage ASSETS [adaptive]]" >&2; exit 2 ;;
esac
mkdir -p out
"${ZNC:-${ARCHIMEDES:-../Sylor/zag-poc/znc}}" "$src" --no-zagd --no-foreground-cache --analyze-strict --dynamic \
    --needed libEGL.so.1 --needed libGLESv2.so.2 $extra -o "$bin"
if [ "${1:-}" != --live ]; then export EGL_PLATFORM="${EGL_PLATFORM:-surfaceless}"; fi
if [ "$#" -gt 0 ]; then exec "$bin" "$@"; fi
