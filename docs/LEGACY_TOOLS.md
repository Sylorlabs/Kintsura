# Study, materials and GPU developer commands

Run `kintsura legacy COMMAND` from a Kintsura source checkout. The tools
read the original shaders, examples and test data in that checkout. Use the
[standalone Sylor source](../tools/sylor/legacy.syl) through
`tools/legacy.sh COMMAND` if the full CLI is unavailable. Both forms run
the same executable.

On Apple Silicon or Linux ARM64 and x86-64, set `ARCHIMEDES` to the
absolute path of an Archimedes compiler with its standard library. The
launcher also recognizes `ZNC` and the local `out/toolchain-fields/archimedes`
build. It builds the tool in `out/sylor-bin` if needed. To use an existing
standalone executable, set `KINTSURA_LEGACY` to its absolute path when
calling the launcher. Direct invocations of `kintsura-legacy` take the
command as the first argument and use `KINTSURA_ROOT` or the current
directory as the source root.

```sh
export ARCHIMEDES="$PWD/out/toolchain-fields/archimedes"
tools/legacy.sh --help
tools/legacy.sh materials brush --advanced
tools/legacy.sh check-exports
tests/run_tools.sh
tests/run_materials.sh
```

The export checks and flow comparison use Node 20 or later to run the
actual browser modules. These tests work without a GPU or external model
download.

## Materials and rendering

* `materials [NAME] [--json]` lists annotated presets from
  [zk/presets.syl](../zk/presets.syl). Use `--example` with a name to
  emit an editable function. For `brush`, `rake` and `pour`, add
  `--advanced` to include each control and its default. Redirect the
  result into a new file inside `demo/` so the relative imports resolve.
* `materials --live --json` lists editable flow scenes.
  `materials gel --live` emits a complete [Matter](MATTER.md) program.
* `check-presets` compiles generated examples with the original
  [material assertions](../tests/legacy_presets.syl.txt). `check-live`
  compiles and runs every live recipe. `check-study` exercises the
  [documented cutaway](MESH.md) on synthetic meshes and checks every
  output pixel, including the foreground overlap. Missing and truncated
  inputs must fail.
* `check-optics` rebuilds a clean baseline and three deliberately altered
  copies of the glass and distance functions in temporary directories.
  Each defect must fail the expected assertions. `tests/run_materials.sh`
  includes these four checks, the material fixtures and native/web flow
  comparisons.

## Study exports

Provide a licensed model directory containing `base.bin`, `left.bin`,
`right.bin`, `cortex.bin`, `cranium.bin`, `hind.bin`, `cast.bin` and
`credits.txt`. Keep the credits with any publication. Choose a new or
empty destination for each export.

```sh
kintsura legacy export-surface "$ASSETS" out/study
kintsura legacy export-web "$ASSETS" out/kit
node tests/web_surface.mjs "$ASSETS"
node tests/web_export.mjs "$ASSETS"
```

* [Surface](WEB_SURFACE.md) inlines the vertex and fragment sources.
  Add `--module-only` to omit the HTML viewer.
* [Web materials](WEB_MATERIALS.md) uses the existing baked assets.
  The optional `--bake` refreshes six `.kint` files and `flow.mjs` **in
  the source checkout** before export. This step compiles the Sylor
  material baker and runs the existing JavaScript solver emitter with Node.
* `mesh-locality SOURCE OUTPUT` rewrites only the packed `.bin` files
  into a separate directory. It groups opaque triangles by Morton order
  while checking winding, vertex attributes and unused vertices. Avoid
  reordering transparent geometry and order-sensitive depth ties.
* `check-exports [NEW_DIRECTORY]` creates seven synthetic meshes, tests
  index widths at 65,535, 65,536 and 65,537 vertices and runs both Node
  tests. An optional new directory keeps the inputs for later checks.
  The four panels used by the stage can validate the render path. Use
  the full study meshes for measurements of scene performance.

## PNG fixtures, shaders and lint

```sh
# Keep generated fixtures separate from the checked-in compression samples.
tools/legacy.sh png-fixtures out/decoder/tests/fixtures
for f in out/decoder/tests/fixtures/*.rgba; do
    cmp "$f" "kit/tests/fixtures/${f##*/}" || exit 1
done
mkdir -p out/decoder/demo/assets
cp kit/demo/assets/kory-logo.png out/decoder/demo/assets/
"$ARCHIMEDES" kit/tests/t_png.syl --target macos-arm64 --no-zagd \
  --no-foreground-cache --analyze-strict -o out/decoder/test
(cd out/decoder && ./test)
```

Use `--target arm64` or `--target x86_64` on Linux. Omitting the fixture
directory regenerates `kit/tests/fixtures` directly. The encoder writes
11 valid PNGs with RGBA expectations and 5 error cases. Different DEFLATE
encoders can produce different PNG bytes with identical decoded pixels.

* `tools/build_gpu.sh` updates the embedded Metal strings with
  `embed-shader`. If `glslc` is available, the script also compiles the
  Vulkan compute shader and runs `embed-spv FILE.spv OUTPUT.syl`.
* `tools/build_lint.sh` builds the canonical Z001–Z008 app lint in
  `out/kintsura_lint`. `kintsura legacy lint FILE.syl ...` is the independent
  reference for Z001–Z004. `tests/run_lint.sh` compares both against
  marked fixtures and real sources. `tests/run_tools.sh` also verifies
  icon ink bounds.

## Linux timing checks

The original GPU demos use Linux x86-64 clock and EGL entry points.
The stage requires 4× MSAA. The full surface test also needs SDL2.

```sh
tests/run_surface.sh "$ASSETS"
kintsura legacy check-stage --require-fps 60
kintsura legacy check-effects "$ASSETS" --require-fps 30
```

* `check-stage [--logs DIR]` reads `stage.png` and `stage.log` from
  `out/` by default. It checks visible tissue, bone and margins, then
  reports FPS, median and p95 for 60 fixed-width frames. The optional
  target is a positive frame rate.
* `check-effects ASSETS` runs the CPU and instanced GPU correctness
  checks, the fur press, both 1,000-instance workloads and two retained
  study workloads. It requires 16 exact reference frames. The optional
  p95 target accepts 30, 60, 90 or 120 fps. For cross-built binaries,
  add `--build DIR` containing `test-effects`, `batch-tests`, `effects`,
  `batch-bench` and `gpu-retained`.
* `check-effects --logs DIR` instead validates saved stdout from the
  effects benchmark (`effects.log`), batch benchmark (`batch.log`) and
  1080p retained demo (`study.log`). Both log readers also run on macOS.
  Saved logs only establish what the recorded run reported. Use the
  actual target hardware and full models to claim a frame budget.
