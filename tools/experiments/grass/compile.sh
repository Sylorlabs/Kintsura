#!/bin/sh
# Run in the staged directory of the historical overdraw study.
set -eu
case $(uname) in
  Darwin) host=mac; flags="-framework OpenGL" ;;
  Linux) host=linux; flags="-lGL -lm -Wl,-z,noexecstack" ;;
  *) echo "Requires macOS or Linux" >&2; exit 1 ;;
esac
mkdir -p "exp/$host"
cd "exp/$host"
cc -std=gnu11 -O3 -ffp-contract=off -I.. -DKINTSURA_AOT -DWASM_RT_USE_MMAP=0 \
   -DWASM_RT_MEMCHECK_BOUNDS_CHECK=1 -DWASM_RT_STACK_DEPTH_COUNT=1 \
   $(pkg-config --cflags sdl2 freetype2 libpng) ../*.c "../../$host/native.o" \
   $(pkg-config --libs sdl2 freetype2 libpng) $flags -o test
