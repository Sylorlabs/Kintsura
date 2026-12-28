#!/bin/sh
# Linux x86-64. SDL2 is loaded at runtime, no development headers needed.
set -eu
cd "$(dirname "$0")/.."
ZNC="${ZNC:-../Sylor/zag-poc/znc}"
case "${1:-}" in
    --run|--test|--bench|'') ;;
    *) echo "usage: $0 [--run|--test|--bench]" >&2; exit 2 ;;
esac
mkdir -p out
layers_current() {
    for light in hot cold; do
        track=out/track-$light.rgb
        cap=out/cap-$light.rgb
        [ -f "$track" ] && [ "$(wc -c < "$track")" -eq 2016000 ] || return 1
        [ -f "$cap" ] && [ "$(wc -c < "$cap")" -eq 184512 ] || return 1
        for source in demo/material_bake.syl demo/material_bench.syl zk/material.syl zk/basalt.syl core/math.syl "$ZNC"; do
            if [ "$source" -nt "$track" ] || [ "$source" -nt "$cap" ]; then return 1; fi
        done
    done
}
if ! layers_current; then
    echo "Baking cold and hot layers"
    "$ZNC" demo/material_bake.syl --no-zagd -o out/material_bake
    out/material_bake
fi
"$ZNC" demo/material_live.syl --no-zagd --dynamic --needed libSDL2-2.0.so.0 -o out/material_live
case "${1:-}" in
    --run) exec out/material_live ;;
    --bench) SDL_VIDEODRIVER=dummy SDL_RENDER_DRIVER=software exec out/material_live --bench ;;
    --test)
        for test in material talkback_material; do
            "$ZNC" "tests/$test.syl" --no-zagd -o "out/test-$test"
            "out/test-$test"
            echo "PASS $test"
        done
        SDL_VIDEODRIVER=dummy SDL_RENDER_DRIVER=software out/material_live --scenario
        ;;
esac
