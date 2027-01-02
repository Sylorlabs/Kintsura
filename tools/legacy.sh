#!/bin/sh
# Source-tree fallback for regression scripts. Use the bootstrapped
# kintsura-legacy executable when available, otherwise build just this tool.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd -P)
export KINTSURA_ROOT="$root"
if [ -n "${KINTSURA_LEGACY:-}" ]; then exec "$KINTSURA_LEGACY" "$@"; fi
bin="$root/out/sylor-bin/kintsura-legacy"
build=no
if [ ! -x "$bin" ]; then build=yes; fi
for src in "$root"/tools/sylor/legacy*.syl "$root"/tools/sylor/web_util.syl "$root"/tools/sylor/web_png.syl \
           "$root"/tools/sylor/native_pixels.syl "$root"/tools/sylor/deflate.syl "$root"/tools/sylor/texture.syl; do
    if [ "$src" -nt "$bin" ]; then build=yes; fi
done
if [ "$build" = yes ]; then
    compiler=${ARCHIMEDES:-${ZNC:-"$root/out/toolchain-fields/archimedes"}}
    compiler=$(command -v "$compiler") || { echo 'Set ARCHIMEDES to the compiler path' >&2; exit 1; }
    case "$compiler" in /*) ;; *) compiler="$PWD/$compiler";; esac
    case "$(uname -sm)" in
        "Darwin arm64") target=macos-arm64 ;;
        "Linux aarch64") target=arm64 ;;
        "Linux x86_64") target=x86_64 ;;
        *) echo 'Unsupported host' >&2; exit 1 ;;
    esac
    mkdir -p "$root/out/sylor-bin"
    work=$(mktemp -d "$root/out/sylor-bin/.legacy.XXXXXXXX")
    trap 'rm -rf "$work"' EXIT
    (cd "$root/tools/sylor"; "$compiler" legacy.syl --target "$target" --no-zagd \
        --no-foreground-cache --analyze-strict -o "$work/legacy") >&2
    mv "$work/legacy" "$bin"
    rmdir "$work"
    trap - EXIT
fi
exec "$bin" "$@"
