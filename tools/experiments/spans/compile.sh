#!/bin/sh
# Run from the freshly prepared directory. The Apple build keeps both objects.
set -eu
case $(uname) in
  Darwin) obj=native.mac.o; libs="-framework OpenGL" ;;
  Linux) obj=native.o; libs="-lGL -lm -Wl,-z,noexecstack" ;;
  *) echo "Requires macOS or Linux" >&2; exit 1 ;;
esac
cc -std=gnu11 -O3 -ffp-contract=off -DKINTSURA_AOT -DWASM_RT_USE_MMAP=0 \
   -DWASM_RT_MEMCHECK_BOUNDS_CHECK=1 -DWASM_RT_STACK_DEPTH_COUNT=1 \
   $(pkg-config --cflags sdl2 freetype2 libpng) *.c "$obj" \
   $(pkg-config --libs sdl2 freetype2 libpng) $libs -o study
