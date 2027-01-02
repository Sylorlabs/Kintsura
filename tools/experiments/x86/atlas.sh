#!/bin/sh
# The generated CPU harness includes the same bench.c, simulation and strips.
set -eu
flags='-std=gnu11 -O3 -march=x86-64 -mtune=generic -msse2 -mfpmath=sse -ffp-contract=off
       -DKINTSURA_AOT -DWASM_RT_USE_MMAP=0 -DWASM_RT_MEMCHECK_BOUNDS_CHECK=1
       -DWASM_RT_STACK_DEPTH_COUNT=1 -ffunction-sections -fdata-sections'
cc $flags $(pkg-config --cflags sdl2) -c base/kernel.c base/surfaces.c base/settings.c \
   base/aot.c base/wasm-rt-impl.c base/wasm-rt-mem-impl.c
for variant in base sse2; do
    cc $flags -I"$variant" $(pkg-config --cflags sdl2) atlas.c kernel.o surfaces.o settings.o \
       aot.o wasm-rt-impl.o wasm-rt-mem-impl.o "$variant/native.o" $(pkg-config --libs sdl2) \
       -lm -Wl,--gc-sections,-z,noexecstack -o "$variant/atlas"
done
