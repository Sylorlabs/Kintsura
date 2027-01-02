# Native regression tests

Use `kintsura verify --build DIR --verify-only` for the standard correctness
checks. It runs both shells, compares replay state, tests isolation and
pause behavior and writes `report.json`. Use `kintsura test native` for
the extra fixtures and extended timings. Both commands use the [same
Sylor verifier](../tools/sylor/native_verify.syl).

## Build from source

Start at the root of a trusted checkout. Set `ARCHIMEDES` to the absolute
path of a [compiler with Wasm exports](WASM_TOOLCHAIN.md). Install the
[native dependencies](NATIVE_TOOLS.md) and Node for the independent Wasm
replay. On Linux, replace `macos-arm64` with `arm64` or `x86_64`.

```sh
export KINTSURA_ROOT="$PWD"
mkdir -p out
(
  cd tools/sylor
  "$ARCHIMEDES" bootstrap.syl --target macos-arm64 \
    --no-zagd --no-foreground-cache --analyze-strict -o ../../out/setup
)
out/setup --tests
export PATH="$PWD/out/sylor-bin:$PATH"
kintsura test native --help
kintsura native --out out/greenhouse-native
kintsura test native bench --build out/greenhouse-native --verify-only
```

`setup --tests` installs the [test program](../tools/sylor/native_test.syl)
alongside the CLI. The extra software-only tests can run without an active
desktop. Hidden GL tests still require a working graphics context. For
headless Linux testing use Xvfb and Mesa, and identify the actual driver in
the report. Commands that build fixtures accept `--compiler PATH`,
`--wasm2c PATH` and `--out DIR`. Use a separate directory per run. The
default for a generated fixture is `out/native-TEST`.

## Pick a check

Run each entry as `kintsura test native TEST` followed by the listed
arguments. Source fixtures live in [tests/native-fixtures](../tests/native-fixtures).
The model, pressure, recipe and weather cases build a website, run the
native shells and feed the recorded inputs to [Node](../tests/greenhouse_native.mjs).
That comparison checks each updated grid field, wake bit and ordered
decision. It does not exercise the browser input loop.

| Test | What a pass establishes |
| --- | --- |
| `bench --build DIR` | The standard replay and timing checks, then matched game ticks, action streams and paired production times. Use `--binary DIR/greenhouse` with a neighboring build manifest to select a specific executable. |
| `stats REPORT_DIR` | Recomputes `pooled.json` from the completed benchmark rounds. Use `--hardware native` with an unpacked hardware report to write `native-pooled.json`. |
| `model` | Sun & Shade checks a signed initial value, reordered actions, tap policies, a custom gesture law and contact transfer. Supports `--software` and `--project DIR`. |
| `pressure` | SDL dummy replays changes in finger and mouse pressure, capture loss, competing contacts and duplicate suppression. Use `--project DIR --first ID` to check a different two-button model. See [pressure limits](NATIVE_PRESSURE.md). |
| `bindings` | Pigment checks eight bindings over 882 ticks, 1,764 control states and five ordered actions. Add `--software` for preview or `--browser chromium` and/or `--browser webkit` for [browser delivery](REPLAY.md). |
| `recipes` | The selected journal imports two finishes. A custom frost law, pigment and material parameters match the site module. Supports `--software`. |
| `captions` | A separately linked observer checks native text measurement, swapped labels, Unicode overflow, guide pagination and pressure values. Runs GL and preview, or only preview with `--software`. |
| `turf` | An observer checks detailed and standard grass in one journal, including the quality switch, untouched neighbor and unchanged state. |
| `maps` | Checks sampler selection, backing-only and unused materials, embedded bytes, hashes, mip sizes and an ARM64 Linux kit. Both shells compare traces and coating pixels across three GL paths. |
| `photo` | Generates odd-sized RGB and RGBA PNGs. Checks missing and truncated files, shared photos, orientation, selected images in Linux kits, moved executables, GL captures and preview state. |
| `weather` | Compares sleeping wet and dry sheets at ticks 10, 90 and 210. Runs `--audit-rain` on core GL, GL 2.1 and packed byte textures. Drop counts, arrivals, merges, releases and wiped mass must agree. |
| `packing --build AOT_DIR` | Checks [full and planar atlases](NATIVE_PACKING.md), exact replay and grid images, slot reuse and avoided uploads. Add `--measure` to run three alternating pairs per scene. |
| `bundle --apps DIR` | Checks [relocated Apple Silicon apps](MACOS_BUNDLE.md), signatures, loaded libraries, default commands and hidden desktop, game and grid runs. Build with `kintsura bundle --build DIR --out APPS --grid` first. |
| `capture --binary EXE` | Checks tag encoding and readback, fractional timing, sample gaps, wrong IDs, torn and damaged strips. Requires ffmpeg and ffprobe. Add `--software` for SDL dummy. |
| `hardware ZIP` | Validates captured files and signatures in a [hardware report](OLD_HARDWARE.md). Use `--blocked PATH` for an expected unavailable driver or `--compare OTHER.zip` for a matching run on a second machine. |
| `legacy ZIP` | Compares [compatibility GL](LEGACY_GL.md) screenshots and trace files against core GL, including the held frost unlock. |

`packing` reuses the recorded C link command from a trusted local build
in its original location. It removes the seeded dry pigment mark in a
separate copy of the benchmark. The two observer tests also link temporary
executables. The regular host contains no test observer.

## Timing

```sh
kintsura test native bench --build out/greenhouse-native \
  --out out/timing --matrix --index-check
kintsura test native stats out/timing
```

The extended runner defaults to 90 frames after 20 warmups for ordinary
scenes. Idle and scroll run longer to exercise sleep and recycling.
`--matrix` checks five grid sizes and two sizing policies against plain,
still, moving and active input workloads. `--index-check` compares exact
pixels at 1, 25 and 100 controls, then alternates geometry order across
three 240-frame pairs. `--threads N` accepts 1–32. The serial and parallel
audit runs keep their own worker counts.

The final comparison uses 30 warmups and 120 recorded frames per scene.
`--long` changes this to three rotations of game, plain and input, each
with 1,800 warmups and 7,200 measured frames. `results.json` records each
run. `pooled.json` gives the median, nearest-rank p99 and maximum of the
actual frames. Over-budget streaks reset between runs. Input-minus-game
and input-minus-plain subtract paired ticks before sorting. No screenshot
readback is included in the scored comparisons. `--display` opens visible
windows and requests vsync. Without that flag the runs are hidden.

## Hardware and recordings

```sh
kintsura hardware --binary out/greenhouse-native/greenhouse \
  --paths native compat cpu-roots preview --out out/smoke
kintsura test native hardware out/smoke.zip
kintsura test native legacy out/smoke.zip
kintsura test native stats out/smoke --hardware native
```

Choose a new directory and archive name. The Linux kit includes its own
`./hardware` executable. Run `./hardware --link` on the target first.
The probes preserve the observed renderer, report unavailable paths and
write replay traces. Check production deadlines separately from functional
compatibility. Use `--environment vm` or `--environment translated` when
appropriate.

For the [offline frame reader](PRESENTATION.md), use `kintsura capture
RUN.json VIDEO --hz 60000/1001` or supply a PNG directory and
`--times-ms TIMESTAMPS`. `--trace NEW.csv` adds the decoded strip IDs and
sample flags. Exit 0 means the recorded IDs and boundary markers form a
complete sequence at the declared cadence. Exit 1 reports anomalies or
insufficient evidence. Invalid inputs return 2. **Physical presentation
remains unverified** without independent evidence from the display.
