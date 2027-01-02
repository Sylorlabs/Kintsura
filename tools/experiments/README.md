# Grass experiments and offline checks

Use [the native verification suite](../../docs/NATIVE_TOOLS.md#check-correctness-before-timing) to measure a current build. For 100-button simulation comparisons, the [wind study](wind/README.md) rebuilds Meadow from the checkout, replays independent paint and pointer histories and compares every lane on every tick. It also supports optional single-worker AOT, Chromium and WebKit runs. Simulation timings exclude drawing and presentation.

## Build the study tools

From the repository root on Apple Silicon, use the same module edition as the first-party tools. The three programs share their compiler, project assembly and report readers with the kit.

```sh
set -e
export ARCHIMEDES="$PWD/out/toolchain-fields/archimedes"
study="$PWD/out/study"
mkdir -p "$study"
(
  cd tools/experiments
  set -- --target macos-arm64 --no-zagd --no-foreground-cache --analyze-strict
  "$ARCHIMEDES" check_cpu.syl "$@" -o "$study/check-cpu"
  "$ARCHIMEDES" wind/build.syl "$@" -o "$study/wind-builder"
  "$ARCHIMEDES" fields/check.syl "$@" -o "$study/check-fields"
)
out/study/check-fields out/study
```

[Check-fields](fields/check.syl) extracts ten Sylor fixtures from the [compiler patch](../archimedes-fields.patch). It executes them on the host and uses [Node](fields/wasm.mjs) to run four Wasm entry points and repeat the exported library calls. Its optional `--linux-guests` check needs Docker and local Debian bookworm-slim images for arm64 and amd64. The output parent must already exist.

## Verify archived CPU timings

The [offline checker](check_cpu.syl) reads the original evidence directories. It never launches a study binary. These paths are local to the evidence checkout. Each command accepts another directory with the same run layout.

```sh
out/study/check-cpu dual out/dual-core/verified/run
out/study/check-cpu union out/cpu-union/r4/run
```

| Study | Replay ticks | Timed ticks | Renderer checks |
| --- | ---: | ---: | --- |
| [Dual core](dual_core/README.md) | 4,584 | 12,960 | Edges, culling and shared X11 output match the CPU baseline |
| [R4 CPU union](cpu_union/README.md) | 6,112 | 12,960 | Light matches GL, Mesa and combined retain their recorded one-level differences |

Both studies used 100 owners, 100 updates and 56,400 visible blades per tick. The checker pins the Wasm module, ordered state digests, game and workload history, and [recorded image and model stream hashes](cpu-streams.txt). Each replay must match the expected driver, worker count, framebuffer format, tick order, action count and final state. The R4 checker also validates every bin of the pixel-error histogram. The original measurements streamed pixels and model bytes through the comparator. Only their digests and comparison reports were saved.

Use `--check-only` to verify just the replays. Otherwise the checker also matches three 720-tick rotations per CPU case and worker count to ticks 13–732 of the replay. Timed runs logged the final material digest and per-tick workload. Full readback was disabled. The checker prints JSON only after every requested comparison passes. It recalculates production medians, nearest-rank p99, worst frames, misses above 1/60 s, click frames, CPU usage and peak RSS. Display delivery remains unverified.

## Study archive

The [grass overdraw](../../docs/GRASS_RESEARCH.md), [CPU spans](../../docs/CPU_SPANS.md) and [coating](coating/README.md) studies retain their source fragments, patches, probes, measurements and limitations. Their historical staging scripts targeted specific copies of the AOT host or renderer. Those scripts and three dependent launchers were retired together. The original experiments tree and study instructions are in the local, ignored `out/history/experiments.tar`. Inspect that archive separately from the working tree. The original raw measurements and [author trial exports](trials/README.md) remain in their respective output folders.

For current material generation, use the Sylor texture tools in [tools/sylor](../sylor/) built with `--textures`. The old baking scripts and historical author-export packager are in the archive.
