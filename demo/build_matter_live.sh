#!/bin/sh
# Linux x86-64 with the SDL2 runtime. No headers or offline assets needed.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
    --run|--test|--bench|'') ;;
    *) echo "usage: $0 [--run|--test|--bench] [demo/file.syl]" >&2; exit 2 ;;
esac
mkdir -p out
src="${2:-demo/matter_live.syl}"
bin="out/$(basename "$src" .syl)"
"${ZNC:-../Sylor/zag-poc/znc}" "$src" --no-zagd --analyze-strict \
    --dynamic --needed libSDL2-2.0.so.0 -o "$bin"
case "${1:-}" in
    --run) exec "$bin" ;;
    --test|--bench) SDL_VIDEODRIVER=dummy SDL_RENDER_DRIVER=software exec "$bin" "$1" ;;
esac
