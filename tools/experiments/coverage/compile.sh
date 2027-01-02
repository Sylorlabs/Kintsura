#!/bin/sh
set -eu
cc -std=gnu11 -O3 -ffp-contract=off -DKINTSURA_AOT -DWASM_RT_USE_MMAP=0 \
   -DWASM_RT_MEMCHECK_BOUNDS_CHECK=1 -DWASM_RT_STACK_DEPTH_COUNT=1 \
   $(pkg-config --cflags sdl2 freetype2 libpng) *.c native.o \
   $(pkg-config --libs sdl2 freetype2 libpng) -lGL -lm -Wl,-z,noexecstack -o study
